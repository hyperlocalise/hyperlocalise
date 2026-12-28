package harmoniafeed

import (
	"context"
	"fmt"
	"sync"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// fixture is an organization with a native project, one key and its French translation.
type fixture struct {
	*testenv.Scope
	fileID        string
	keyID         string
	translationID string
}

func newFixture(t *testing.T) fixture {
	t.Helper()
	// The feed tests keep cursors; another package's retention test must not prune past them.
	testenv.HoldSyncCursors(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	f := fixture{Scope: scope}
	ctx := t.Context()
	require.NoError(t, f.Pool.QueryRow(ctx, `INSERT INTO repository_source_files (organization_id, project_id, source_path, branch_name)
		VALUES ($1, $2, 'en.json', 'main') RETURNING id::text`, f.OrganizationID, f.ProjectID).Scan(&f.fileID))
	require.NoError(t, f.Pool.QueryRow(ctx, `INSERT INTO project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
		VALUES ($1, $2, $3, 'greeting', 'Hello', 'hello') RETURNING id::text`, f.OrganizationID, f.ProjectID, f.fileID).Scan(&f.keyID))
	require.NoError(t, f.Pool.QueryRow(ctx, `INSERT INTO project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, origin)
		VALUES ($1, $2, $3, 'fr', 'Bonjour', 'draft', 'manual', 'human') RETURNING id::text`, f.OrganizationID, f.ProjectID, f.keyID).Scan(&f.translationID))
	return f
}

func (f fixture) cursor(t *testing.T) string {
	t.Helper()
	var cursor string
	require.NoError(t, f.Pool.QueryRow(t.Context(), `SELECT pg_current_snapshot()::text`).Scan(&cursor))
	return cursor
}

func (f fixture) setText(t *testing.T, text string) {
	t.Helper()
	_, err := f.Pool.Exec(t.Context(), `UPDATE project_translations SET text = $2 WHERE id = $1`, f.translationID, text)
	require.NoError(t, err)
}

func (f fixture) feed(t *testing.T, cfg Config) *Feed {
	t.Helper()
	cfg.Pool = f.Pool
	feed := New(cfg)
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		defer close(done)
		_ = feed.Run(ctx)
	}()
	t.Cleanup(func() {
		cancel()
		<-done
	})
	return feed
}

func (f fixture) subscribe(t *testing.T, feed *Feed, cursor string) *Subscription {
	t.Helper()
	sub, err := feed.Subscribe(t.Context(), Filter{OrganizationID: f.OrganizationID, ProjectID: f.ProjectID}, cursor)
	require.NoError(t, err)
	return sub
}

// next waits up to within for a batch with changes, skipping empty cursor refreshes.
func next(t *testing.T, sub *Subscription, within time.Duration) Batch {
	t.Helper()
	deadline := time.After(within)
	for {
		select {
		case batch, ok := <-sub.C():
			require.True(t, ok, "subscription ended: %v", sub.Err())
			if len(batch.Changes) > 0 {
				return batch
			}
		case <-deadline:
			t.Fatalf("no batch within %s", within)
		}
	}
}

// joined waits for the join batch, which may be empty.
func joined(t *testing.T, sub *Subscription) Batch {
	t.Helper()
	select {
	case batch, ok := <-sub.C():
		require.True(t, ok, "subscription ended: %v", sub.Err())
		return batch
	case <-time.After(5 * time.Second):
		t.Fatal("no join batch")
		return Batch{}
	}
}

func versions(changes []Change) []int64 {
	out := make([]int64, len(changes))
	for i, c := range changes {
		out[i] = c.Version
	}
	return out
}

func TestChangeWrittenThroughOneNodeReachesTheOther(t *testing.T) {
	f := newFixture(t)
	// Polls are an hour apart, so only a Valkey wake-up can deliver in time.
	writer := f.feed(t, Config{Valkey: f.Valkey, PollInterval: time.Hour})
	reader := f.feed(t, Config{Valkey: f.Valkey, PollInterval: time.Hour})
	sub := f.subscribe(t, reader, f.cursor(t))
	require.Empty(t, joined(t, sub).Changes)

	f.setText(t, "Salut")
	writer.Notify(t.Context(), f.ProjectID)

	batch := next(t, sub, 3*time.Second)
	require.Len(t, batch.Changes, 1)
	change := batch.Changes[0]
	require.Equal(t, KindTranslation, change.Kind)
	require.Equal(t, f.translationID, change.EntityID)
	require.Equal(t, f.keyID, change.KeyID)
	require.Equal(t, "main", change.Branch)
	require.Equal(t, int64(2), change.Version)
	require.NotEmpty(t, batch.Cursor)
}

func TestPollDeliversWithoutValkey(t *testing.T) {
	f := newFixture(t)
	feed := f.feed(t, Config{})
	sub := f.subscribe(t, feed, f.cursor(t))
	joined(t, sub)

	f.setText(t, "Salut")
	start := time.Now()
	batch := next(t, sub, DefaultPollInterval+500*time.Millisecond)
	require.Len(t, batch.Changes, 1)
	require.Less(t, time.Since(start), DefaultPollInterval+500*time.Millisecond)
}

func TestSubscribeCatchesUpFromItsCursorThenFollows(t *testing.T) {
	f := newFixture(t)
	cursor := f.cursor(t)
	f.setText(t, "Salut")
	f.setText(t, "Coucou")

	feed := f.feed(t, Config{PollInterval: 50 * time.Millisecond})
	sub := f.subscribe(t, feed, cursor)
	catchUp := joined(t, sub)
	require.Equal(t, []int64{2, 3}, versions(catchUp.Changes))

	f.setText(t, "Bonsoir")
	require.Equal(t, []int64{4}, versions(next(t, sub, 3*time.Second).Changes))

	// A second subscriber from the first one's catch-up cursor sees only what came after it.
	late := f.subscribe(t, feed, catchUp.Cursor)
	require.Equal(t, []int64{4}, versions(joined(t, late).Changes))
}

func TestChangeCarriesAttributionAndMutation(t *testing.T) {
	f := newFixture(t)
	feed := f.feed(t, Config{PollInterval: 50 * time.Millisecond})
	sub := f.subscribe(t, feed, f.cursor(t))
	joined(t, sub)

	ctx := t.Context()
	require.NoError(t, pgx.BeginFunc(ctx, f.Pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SET LOCAL sync.operation_id = 'mutation-1'`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE project_translations SET text = 'Salut' WHERE id = $1`, f.translationID); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO project_translation_revisions (organization_id, project_id, translation_id,
				translation_key_id, target_locale, text, status, provenance, origin, actor_kind, actor_user_id)
			SELECT organization_id, project_id, id, translation_key_id, target_locale, text, status, provenance, origin, 'user', $2
			FROM project_translations WHERE id = $1`, f.translationID, f.UserID)
		return err
	}))
	// A write with no revision has no attribution.
	f.setText(t, "Coucou")

	var changes []Change
	for len(changes) < 2 {
		changes = append(changes, next(t, sub, 3*time.Second).Changes...)
	}
	require.Equal(t, "mutation-1", changes[0].OperationID)
	require.Equal(t, &Actor{Kind: "user", UserID: f.UserID}, changes[0].Actor)
	require.Nil(t, changes[1].Actor)
}

func TestTaggedWritesNameTheirActorForEveryKind(t *testing.T) {
	f := newFixture(t)
	feed := f.feed(t, Config{PollInterval: 50 * time.Millisecond})
	sub := f.subscribe(t, feed, f.cursor(t))
	joined(t, sub)

	ctx := t.Context()
	require.NoError(t, pgx.BeginFunc(ctx, f.Pool, func(tx pgx.Tx) error {
		if err := synctag.Tag(ctx, tx, synctag.UserOrSystem(f.UserID).WithOperation("op-key")); err != nil {
			return err
		}
		// A key change and a translation tombstone write no revision; the tag names them.
		if _, err := tx.Exec(ctx, `UPDATE project_translation_keys SET source_text = 'Hi' WHERE id = $1`, f.keyID); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `DELETE FROM project_translations WHERE id = $1`, f.translationID)
		return err
	}))
	require.NoError(t, pgx.BeginFunc(ctx, f.Pool, func(tx pgx.Tx) error {
		if err := synctag.Tag(ctx, tx, synctag.Tags{ActorKind: synctag.Agent, ActorUserID: f.UserID}); err != nil {
			return err
		}
		// The tag wins over a revision that says otherwise.
		_, err := tx.Exec(ctx, `INSERT INTO project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, origin)
			VALUES ($1, $2, $3, 'de', 'Hallo', 'draft', 'agent', 'machine')`, f.OrganizationID, f.ProjectID, f.keyID)
		return err
	}))

	var changes []Change
	for len(changes) < 3 {
		changes = append(changes, next(t, sub, 3*time.Second).Changes...)
	}
	user := &Actor{Kind: "user", UserID: f.UserID}
	require.Equal(t, KindTranslationKey, changes[0].Kind)
	require.Equal(t, user, changes[0].Actor)
	require.Equal(t, "op-key", changes[0].OperationID)
	require.Equal(t, KindTranslation, changes[1].Kind)
	require.True(t, changes[1].Deleted)
	require.Equal(t, user, changes[1].Actor)
	require.Equal(t, &Actor{Kind: "agent", UserID: f.UserID}, changes[2].Actor)
	require.Empty(t, changes[2].OperationID)
}

func TestProjectDeleteSendsResetMarker(t *testing.T) {
	f := newFixture(t)
	feed := f.feed(t, Config{PollInterval: 50 * time.Millisecond})
	sub := f.subscribe(t, feed, f.cursor(t))
	joined(t, sub)

	_, err := f.Pool.Exec(t.Context(), `DELETE FROM projects WHERE id = $1`, f.ProjectID)
	require.NoError(t, err)

	batch := next(t, sub, 3*time.Second)
	require.Len(t, batch.Changes, 1)
	require.Equal(t, KindReset, batch.Changes[0].Kind)
	require.True(t, batch.Changes[0].Deleted)
	require.Equal(t, f.ProjectID, batch.Changes[0].ProjectID)
}

// A bulk write names the files and languages it changed, live and to a client that comes back later.
func TestBulkWriteSendsWhatItChanged(t *testing.T) {
	f := newFixture(t)
	before := f.cursor(t)
	feed := f.feed(t, Config{PollInterval: 50 * time.Millisecond})
	sub := f.subscribe(t, feed, before)
	joined(t, sub)

	require.NoError(t, pgx.BeginFunc(t.Context(), f.Pool, func(tx pgx.Tx) error {
		if err := synctag.Tag(t.Context(), tx, synctag.Tags{ActorKind: synctag.System, Bulk: true}); err != nil {
			return err
		}
		_, err := tx.Exec(t.Context(), `UPDATE project_translations SET text = 'Salut' WHERE id = $1`, f.translationID)
		return err
	}))
	for _, sub := range []*Subscription{sub, f.subscribe(t, feed, before)} {
		batch := next(t, sub, 3*time.Second)
		require.Len(t, batch.Changes, 1)
		require.Equal(t, KindReset, batch.Changes[0].Kind)
		require.Equal(t, []string{f.fileID}, batch.Changes[0].ResetFileIDs)
		require.Equal(t, []string{"fr"}, batch.Changes[0].ResetLocales)
	}
	// Markers of other writers say neither.
	_, err := f.Pool.Exec(t.Context(), `INSERT INTO sync_changes (organization_id, project_id, entity_kind) VALUES ($1, $2, 'reset')`,
		f.OrganizationID, f.ProjectID)
	require.NoError(t, err)
	batch := next(t, sub, 3*time.Second)
	require.Nil(t, batch.Changes[0].ResetFileIDs)
	require.Nil(t, batch.Changes[0].ResetLocales)
}

func TestSubscribeRejectsInvalidCursor(t *testing.T) {
	f := newFixture(t)
	feed := New(Config{Pool: f.Pool})
	for _, cursor := range []string{"", "not-a-snapshot", "10:5:"} {
		_, err := feed.Subscribe(t.Context(), Filter{OrganizationID: f.OrganizationID, ProjectID: f.ProjectID}, cursor)
		require.ErrorIs(t, err, ErrInvalidCursor, cursor)
	}
}

func TestSubscriptionEndsWhenFeedStops(t *testing.T) {
	f := newFixture(t)
	feed := New(Config{Pool: f.Pool, PollInterval: 50 * time.Millisecond})
	ctx, cancel := context.WithCancel(t.Context())
	done := make(chan struct{})
	go func() {
		defer close(done)
		_ = feed.Run(ctx)
	}()
	sub := f.subscribe(t, feed, f.cursor(t))
	joined(t, sub)
	cancel()
	<-done
	_, ok := <-sub.C()
	require.False(t, ok)
	require.ErrorIs(t, sub.Err(), ErrClosed)
}

func TestRoute(t *testing.T) {
	sub := &Subscription{filter: Filter{OrganizationID: "org-a", ProjectID: "p1", Topics: []string{"glossary:1"}}}
	changes := []Change{
		{Seq: 1, OrganizationID: "org-a", ProjectID: "p1"},
		{Seq: 2, OrganizationID: "org-a", ProjectID: "p2"},
		{Seq: 3, OrganizationID: "org-a", Kind: KindReset},
		{Seq: 4, OrganizationID: "org-b", Kind: KindReset},
		{Seq: 5, OrganizationID: "org-a", Topic: "glossary:1"},
		{Seq: 6, OrganizationID: "org-a", Topic: "glossary:2"},
		{Seq: 7, OrganizationID: "org-b", Topic: "glossary:1"},
		{Seq: 8, OrganizationID: "org-a", Topic: "glossary:2", Kind: KindReset},
	}
	var routed []int64
	for _, c := range route(changes, sub) {
		routed = append(routed, c.Seq)
	}
	require.Equal(t, []int64{1, 3, 5}, routed)
}

func TestScopesNamesEachOnce(t *testing.T) {
	projects, organizations, topics := scopes([]*Subscription{
		{filter: Filter{OrganizationID: "org-a", ProjectID: "p1"}},
		{filter: Filter{OrganizationID: "org-a", ProjectID: "p1", Topics: []string{"glossary:1"}}},
		{filter: Filter{OrganizationID: "org-a", Topics: []string{"glossary:1", "glossary:2"}}},
	})
	require.Equal(t, []string{"p1"}, projects)
	require.Equal(t, []string{"org-a"}, organizations)
	require.Equal(t, []string{"glossary:1", "glossary:2"}, topics)

	_, _, topics = scopes([]*Subscription{{filter: Filter{OrganizationID: "org-a", ProjectID: "p1"}}})
	require.NotNil(t, topics, "Postgres would read nil as null")
}

func TestSubscribeNeedsSomethingToFollow(t *testing.T) {
	_, err := New(Config{}).Subscribe(t.Context(), Filter{OrganizationID: "org-a"}, "10:10:")
	require.ErrorContains(t, err, "project or topics")
}

// A change outside any project reaches those who follow its topic, and nobody else.
func TestTopicChangesReachTheirFollowers(t *testing.T) {
	f := newFixture(t)
	feed := f.feed(t, Config{PollInterval: 20 * time.Millisecond})
	cursor := f.cursor(t)
	follower, err := feed.Subscribe(t.Context(), Filter{
		OrganizationID: f.OrganizationID, ProjectID: f.ProjectID, Topics: []string{"glossary:1"},
	}, cursor)
	require.NoError(t, err)
	other := f.subscribe(t, feed, cursor)
	joined(t, follower)
	joined(t, other)

	_, err = f.Pool.Exec(t.Context(), `INSERT INTO sync_changes (organization_id, topic, entity_kind, reset_family)
		VALUES ($1, 'glossary:1', 'reset', 'glossary')`, f.OrganizationID)
	require.NoError(t, err)
	f.setText(t, "Salut")

	var topics []string
	for len(topics) < 2 {
		for _, c := range next(t, follower, 5*time.Second).Changes {
			topics = append(topics, c.Topic+"/"+string(c.ResetFamily))
		}
	}
	require.Equal(t, []string{"glossary:1/glossary", "/editor"}, topics)
	batch := next(t, other, 5*time.Second)
	require.Len(t, batch.Changes, 1)
	require.Equal(t, KindTranslation, batch.Changes[0].Kind)
}

// Transactions that overlap commit in another order than they started. Each poll reads its cursor and
// its changes in one statement, so none may be missed or come twice, for a follower or a late joiner.
func TestOverlappingTransactionsArriveOnce(t *testing.T) {
	f := newFixture(t)
	feed := f.feed(t, Config{PollInterval: time.Millisecond, Buffer: 10000})
	start := f.cursor(t)
	follower := f.subscribe(t, feed, start)
	joined(t, follower)

	const writers, writes = 8, 40
	var running sync.WaitGroup
	for writer := range writers {
		running.Go(func() {
			for write := range writes {
				topic := fmt.Sprintf("%d-%d", writer, write)
				assert.NoError(t, pgx.BeginFunc(t.Context(), f.Pool, func(tx pgx.Tx) error {
					for _, part := range []string{"a", "b"} {
						if _, err := tx.Exec(t.Context(), `INSERT INTO sync_changes (organization_id, project_id, entity_kind, operation_id)
							VALUES ($1, $2, 'reset', $3)`, f.OrganizationID, f.ProjectID, topic+part); err != nil {
							return err
						}
						time.Sleep(time.Duration((writer*7+write)%5) * time.Millisecond)
					}
					return nil
				}))
			}
		})
	}
	time.Sleep(50 * time.Millisecond)
	late := f.subscribe(t, feed, start)
	running.Wait()

	for _, sub := range []*Subscription{follower, late} {
		seen := map[string]int{}
		for len(seen) < 2*writers*writes {
			batch := next(t, sub, 5*time.Second)
			transactions := map[uint64]int{}
			for _, c := range batch.Changes {
				seen[c.OperationID]++
				transactions[c.Txid]++
			}
			for _, rows := range transactions {
				require.Equal(t, 2, rows, "a transaction arrives whole")
			}
		}
		for operation, times := range seen {
			require.Equal(t, 1, times, operation)
		}
	}
}
