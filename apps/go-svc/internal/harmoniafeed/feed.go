// Package harmoniafeed is the Harmonia feed reader (HL-1102): it tails sync_changes and hands each
// subscriber its project's committed changes, in order, whichever node or writer made them.
//
// Each service node runs one Feed. The feed polls the log with a snapshot cursor
// (pg_current_snapshot()), following the reader contract in the web app's migration
// apps/hyperlocalise-web/drizzle/0241_sync_changes_triggers.sql: a poll returns the rows of every
// transaction the current snapshot sees and the cursor's does not, in seq order, so each committed
// transaction arrives whole in one batch and a row's versions arrive in order.
//
// A node polls once per wake-up for all of its subscribers, not once per subscriber. Writers call
// Notify after they commit; Notify publishes the project on a Valkey channel, and every node with
// a subscriber on that project polls at once. A poll every PollInterval (1 s) covers a lost
// message, a writer that does not notify, and Valkey being down: a lost wake-up costs latency,
// never a change.
//
// The feed is a client-sync channel only. It reads the log and never writes, and nothing may
// start a workflow, send a notification or change state because a change came through it.
package harmoniafeed

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"

	gosvcvalkey "github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/valkey"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	valkeygo "github.com/valkey-io/valkey-go"
)

const (
	// DefaultPollInterval bounds delivery latency when a wake-up is lost or Valkey is down.
	DefaultPollInterval = time.Second
	// DefaultCursorRefresh is how often an idle subscriber gets an empty batch that moves its
	// cursor forward, so a quiet client's stored cursor does not age out of log retention.
	DefaultCursorRefresh = time.Minute
	// DefaultBuffer is how many batches a subscriber may fall behind before it is dropped.
	DefaultBuffer = 64
	// WakeChannel is the Valkey channel writers publish a project id on after they commit.
	WakeChannel = "harmonia:feed"

	valkeyRetryDelay = time.Second
)

var (
	// ErrInvalidCursor reports a cursor that is not a Postgres snapshot.
	ErrInvalidCursor = errors.New("harmoniafeed: invalid cursor")
	// ErrCursorExpired reports a cursor older than the log's retention: changes after it may be
	// gone, so its client must re-snapshot.
	ErrCursorExpired = errors.New("harmoniafeed: cursor expired")
	// ErrSlowSubscriber ends a subscription that fell DefaultBuffer batches behind. Its client
	// resubscribes from the last cursor it stored.
	ErrSlowSubscriber = errors.New("harmoniafeed: subscriber fell behind")
	// ErrClosed ends subscriptions when the feed stops.
	ErrClosed = errors.New("harmoniafeed: feed stopped")
)

// EntityKind is sync_changes.entity_kind.
type EntityKind string

const (
	KindTranslation        EntityKind = "translation"
	KindTranslationKey     EntityKind = "translation_key"
	KindTranslationComment EntityKind = "translation_comment"
	KindSegmentLock        EntityKind = "segment_lock"
	// KindReset is a marker: re-snapshot the scope after applying the batch. The scope is the
	// project (and Branch when set), or the whole organization when ProjectID is empty. Deleted
	// means the scope itself was deleted.
	KindReset EntityKind = "reset"
)

// Actor says who made a change: from the writer's sync tags (sync_changes.actor_kind), or else
// from the translation revision written in the same transaction.
type Actor struct {
	// Kind is user, agent or system.
	Kind   string
	UserID string
}

// Change is one row of sync_changes.
type Change struct {
	Seq            int64
	Txid           uint64
	OrganizationID string
	// ProjectID is empty only on an organization reset marker.
	ProjectID string
	// Branch is empty when unknown: segment locks, and translation tombstones whose key is gone.
	Branch      string
	Kind        EntityKind
	EntityID    string
	KeyID       string
	Locale      string
	Version     int64
	Deleted     bool
	OperationID string
	// Actor is nil when the writer did not tag its transaction and wrote no translation revision.
	// docs/contributing/synced-table-writers.mdx lists the writers and how each is tagged.
	Actor *Actor
}

// Batch is the changes of one or more whole committed transactions, in commit-consistent order.
type Batch struct {
	Changes []Change
	// Cursor is the position after this batch, a pg_snapshot in text form.
	Cursor string
}

// Config configures a Feed.
type Config struct {
	Pool *pgxpool.Pool
	// Valkey carries wake-ups between nodes. Nil runs on polling alone.
	Valkey        *gosvcvalkey.Client
	PollInterval  time.Duration
	CursorRefresh time.Duration
	Buffer        int
	Logger        *slog.Logger
}

// Feed is one node's feed reader. Start it with Run.
type Feed struct {
	pool          *pgxpool.Pool
	valkey        *gosvcvalkey.Client
	pollInterval  time.Duration
	cursorRefresh time.Duration
	buffer        int
	log           *slog.Logger
	wake          chan struct{}

	mu      sync.Mutex
	closed  bool
	cursor  string // the node's position; every active subscription is at it
	active  map[*Subscription]struct{}
	joining []*Subscription
}

// New returns a Feed. It does nothing until Run.
func New(cfg Config) *Feed {
	f := &Feed{
		pool:          cfg.Pool,
		valkey:        cfg.Valkey,
		pollInterval:  cfg.PollInterval,
		cursorRefresh: cfg.CursorRefresh,
		buffer:        cfg.Buffer,
		log:           cfg.Logger,
		wake:          make(chan struct{}, 1),
		active:        map[*Subscription]struct{}{},
	}
	if f.pollInterval <= 0 {
		f.pollInterval = DefaultPollInterval
	}
	if f.cursorRefresh <= 0 {
		f.cursorRefresh = DefaultCursorRefresh
	}
	if f.buffer <= 0 {
		f.buffer = DefaultBuffer
	}
	if f.log == nil {
		f.log = slog.Default()
	}
	return f
}

// Subscription receives one project's changes and its organization's reset markers.
type Subscription struct {
	feed           *Feed
	organizationID string
	projectID      string
	cursor         string // the joining cursor, until the first batch
	batches        chan Batch
	lastSent       time.Time

	once sync.Once
	err  error
}

// C delivers batches. It is closed when the subscription ends; Err then says why.
func (s *Subscription) C() <-chan Batch { return s.batches }

// Err is nil until C is closed.
func (s *Subscription) Err() error {
	s.feed.mu.Lock()
	defer s.feed.mu.Unlock()
	return s.err
}

// Close ends the subscription.
func (s *Subscription) Close() {
	s.feed.mu.Lock()
	defer s.feed.mu.Unlock()
	s.feed.endLocked(s, context.Canceled)
}

// Subscribe starts delivering the project's changes after cursor, a pg_snapshot the client read
// together with its snapshot in one REPEATABLE READ transaction. The first batch catches up from
// cursor; it may be empty. The subscription ends when ctx is done.
func (f *Feed) Subscribe(ctx context.Context, organizationID, projectID, cursor string) (*Subscription, error) {
	if organizationID == "" || projectID == "" {
		return nil, fmt.Errorf("harmoniafeed: organization and project are required")
	}
	if err := checkCursor(ctx, f.pool, cursor); err != nil {
		return nil, err
	}
	s := &Subscription{
		feed:           f,
		organizationID: organizationID,
		projectID:      projectID,
		cursor:         cursor,
		batches:        make(chan Batch, f.buffer),
	}
	f.mu.Lock()
	if f.closed {
		f.mu.Unlock()
		return nil, ErrClosed
	}
	f.joining = append(f.joining, s)
	f.mu.Unlock()
	f.signal()
	context.AfterFunc(ctx, s.Close)
	return s, nil
}

// checkCursor rejects a cursor that is not a snapshot or is older than retention. The poll that
// admits the subscriber checks retention again.
func checkCursor(ctx context.Context, db querier, cursor string) error {
	if cursor == "" {
		return ErrInvalidCursor
	}
	var expired bool
	err := db.QueryRow(ctx, expiredSQL, cursor).Scan(&expired)
	if err != nil {
		var pgErr interface{ SQLState() string }
		if errors.As(err, &pgErr) && pgErr.SQLState() == "22P02" { // invalid_text_representation
			return ErrInvalidCursor
		}
		return fmt.Errorf("harmoniafeed: check cursor: %w", err)
	}
	if expired {
		return ErrCursorExpired
	}
	return nil
}

// A cursor whose xmin is at or below the pruned horizon may have lost changes to retention.
const expiredSQL = `SELECT coalesce((SELECT r.pruned_through_txid >= pg_snapshot_xmin($1::pg_snapshot)
	FROM sync_changes_retention r), false)`

// Notify wakes every node with a subscriber on the project. Call it after a write to the
// project commits. It never fails the write: without Valkey, or when publishing fails, other
// nodes pick the change up on their next poll.
func (f *Feed) Notify(ctx context.Context, projectID string) {
	if f.hasProject(projectID) {
		f.signal()
	}
	if f.valkey == nil {
		return
	}
	client := f.valkey.Inner()
	if err := client.Do(ctx, client.B().Publish().Channel(WakeChannel).Message(projectID).Build()).Error(); err != nil {
		f.log.WarnContext(ctx, "harmonia_feed_notify_failed", "project_id", projectID, "error", err)
	}
}

// Run polls until ctx is done, then ends every subscription with ErrClosed.
func (f *Feed) Run(ctx context.Context) error {
	defer f.close()
	if f.valkey != nil {
		go f.listen(ctx)
	}
	ticker := time.NewTicker(f.pollInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-ticker.C:
		case <-f.wake:
		}
		if err := f.poll(ctx); err != nil && ctx.Err() == nil {
			f.log.WarnContext(ctx, "harmonia_feed_poll_failed", "error", err)
		}
	}
}

// listen turns Valkey wake-ups for this node's projects into polls, reconnecting until ctx ends.
func (f *Feed) listen(ctx context.Context) {
	client := f.valkey.Inner()
	for ctx.Err() == nil {
		err := client.Receive(ctx, client.B().Subscribe().Channel(WakeChannel).Build(), func(msg valkeygo.PubSubMessage) {
			if f.hasProject(msg.Message) {
				f.signal()
			}
		})
		if ctx.Err() != nil {
			return
		}
		f.log.WarnContext(ctx, "harmonia_feed_wake_subscribe_failed", "error", err)
		select {
		case <-ctx.Done():
			return
		case <-time.After(valkeyRetryDelay):
		}
	}
}

func (f *Feed) signal() {
	select {
	case f.wake <- struct{}{}:
	default:
	}
}

func (f *Feed) hasProject(projectID string) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	for s := range f.active {
		if s.projectID == projectID {
			return true
		}
	}
	for _, s := range f.joining {
		if s.projectID == projectID {
			return true
		}
	}
	return false
}

type querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// poll reads, in one snapshot, what active subscribers have not seen since the node's cursor
// and what each joining subscriber has not seen since its own cursor. Afterwards every
// subscriber is at that snapshot.
func (f *Feed) poll(ctx context.Context) error {
	f.mu.Lock()
	joining := f.joining
	f.joining = nil
	active := make([]*Subscription, 0, len(f.active))
	for s := range f.active {
		active = append(active, s)
	}
	cursor := f.cursor
	f.mu.Unlock()
	if len(joining) == 0 && len(active) == 0 {
		return nil
	}

	snapshot, changes, joined, err := f.read(ctx, cursor, active, joining)
	if err != nil {
		f.mu.Lock()
		if !f.closed {
			f.joining = append(joining, f.joining...)
		}
		f.mu.Unlock()
		return err
	}

	now := time.Now()
	f.mu.Lock()
	defer f.mu.Unlock()
	f.cursor = snapshot
	if cursor != "" {
		for _, s := range active {
			if _, ok := f.active[s]; ok {
				f.deliverLocked(s, Batch{Changes: route(changes, s), Cursor: snapshot}, now)
			}
		}
	}
	for _, s := range joining {
		if s.err != nil {
			continue // closed while joining
		}
		result := joined[s]
		if result.err != nil {
			f.endLocked(s, result.err)
			continue
		}
		f.active[s] = struct{}{}
		s.cursor = ""
		f.deliverLocked(s, Batch{Changes: result.changes, Cursor: snapshot}, time.Time{})
	}
	return nil
}

type joinResult struct {
	changes []Change
	err     error
}

func (f *Feed) read(ctx context.Context, cursor string, active, joining []*Subscription) (string, []Change, map[*Subscription]joinResult, error) {
	tx, err := f.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return "", nil, nil, err
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()

	var snapshot string
	if err := tx.QueryRow(ctx, `SELECT pg_current_snapshot()::text`).Scan(&snapshot); err != nil {
		return "", nil, nil, err
	}
	var changes []Change
	if cursor != "" && len(active) > 0 {
		projects, organizations := scopes(active)
		if changes, err = readChanges(ctx, tx, projects, organizations, cursor, snapshot); err != nil {
			return "", nil, nil, err
		}
	}
	joined := make(map[*Subscription]joinResult, len(joining))
	for _, s := range joining {
		var expired bool
		if err := tx.QueryRow(ctx, expiredSQL, s.cursor).Scan(&expired); err != nil {
			return "", nil, nil, err
		}
		if expired {
			joined[s] = joinResult{err: ErrCursorExpired}
			continue
		}
		rows, err := readChanges(ctx, tx, []string{s.projectID}, []string{s.organizationID}, s.cursor, snapshot)
		if err != nil {
			return "", nil, nil, err
		}
		joined[s] = joinResult{changes: rows}
	}
	return snapshot, changes, joined, tx.Commit(ctx)
}

func scopes(subscriptions []*Subscription) (projects, organizations []string) {
	seenProject, seenOrganization := map[string]bool{}, map[string]bool{}
	for _, s := range subscriptions {
		if !seenProject[s.projectID] {
			seenProject[s.projectID] = true
			projects = append(projects, s.projectID)
		}
		if !seenOrganization[s.organizationID] {
			seenOrganization[s.organizationID] = true
			organizations = append(organizations, s.organizationID)
		}
	}
	return projects, organizations
}

// readChanges returns the changes of the transactions visible in snapshot and not in cursor.
// Attribution comes from the writer's sync tags, or else from the translation revision the same
// transaction wrote for the same row.
const readChangesSQL = `
SELECT c.seq, c.txid::text::bigint, c.organization_id::text, coalesce(c.project_id, ''),
	coalesce(c.branch_name, ''), c.entity_kind, coalesce(c.entity_id::text, ''),
	coalesce(c.translation_key_id::text, ''), coalesce(c.target_locale, ''), coalesce(c.version, 0),
	c.deleted, coalesce(c.operation_id, ''),
	CASE WHEN c.actor_kind IS NOT NULL THEN c.actor_kind ELSE r.actor_kind END,
	CASE WHEN c.actor_kind IS NOT NULL THEN c.actor_user_id::text ELSE r.actor_user_id::text END
FROM sync_changes c
LEFT JOIN LATERAL (
	SELECT r.actor_kind, r.actor_user_id
	FROM project_translation_revisions r
	WHERE c.actor_kind IS NULL AND c.entity_kind = 'translation' AND NOT c.deleted
		AND r.translation_id = c.entity_id AND r.txid = c.txid
	ORDER BY r.created_at DESC, r.id DESC
	LIMIT 1
) r ON true
WHERE (c.project_id = ANY($1::text[]) OR (c.project_id IS NULL AND c.organization_id = ANY($2::uuid[])))
	AND c.txid >= pg_snapshot_xmin($3::pg_snapshot)
	AND pg_visible_in_snapshot(c.txid, $4::pg_snapshot)
	AND NOT pg_visible_in_snapshot(c.txid, $3::pg_snapshot)
ORDER BY c.seq`

func readChanges(ctx context.Context, db querier, projects, organizations []string, cursor, snapshot string) ([]Change, error) {
	rows, err := db.Query(ctx, readChangesSQL, projects, organizations, cursor, snapshot)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Change
	for rows.Next() {
		var c Change
		var kind string
		var actorKind, actorUserID *string
		if err := rows.Scan(&c.Seq, &c.Txid, &c.OrganizationID, &c.ProjectID, &c.Branch, &kind, &c.EntityID,
			&c.KeyID, &c.Locale, &c.Version, &c.Deleted, &c.OperationID, &actorKind, &actorUserID); err != nil {
			return nil, err
		}
		c.Kind = EntityKind(kind)
		if actorKind != nil {
			c.Actor = &Actor{Kind: *actorKind}
			if actorUserID != nil {
				c.Actor.UserID = *actorUserID
			}
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// route picks a subscriber's changes: its project's, and its organization's reset markers.
func route(changes []Change, s *Subscription) []Change {
	var out []Change
	for _, c := range changes {
		if c.ProjectID == s.projectID || (c.ProjectID == "" && c.OrganizationID == s.organizationID) {
			out = append(out, c)
		}
	}
	return out
}

// deliverLocked sends a batch without blocking the node. An empty batch is sent only when the
// subscriber has had nothing for CursorRefresh, or when it is the join batch (zero now).
func (f *Feed) deliverLocked(s *Subscription, batch Batch, now time.Time) {
	if len(batch.Changes) == 0 && !now.IsZero() && now.Sub(s.lastSent) < f.cursorRefresh {
		return
	}
	select {
	case s.batches <- batch:
		s.lastSent = time.Now()
	default:
		f.endLocked(s, ErrSlowSubscriber)
	}
}

func (f *Feed) endLocked(s *Subscription, err error) {
	s.once.Do(func() {
		s.err = err
		delete(f.active, s)
		close(s.batches)
	})
}

func (f *Feed) close() {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.closed = true
	for s := range f.active {
		f.endLocked(s, ErrClosed)
	}
	for _, s := range f.joining {
		f.endLocked(s, ErrClosed)
	}
	f.joining = nil
}
