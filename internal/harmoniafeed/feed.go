// Package harmoniafeed is the Harmonia feed reader (HL-1102): it tails sync_changes and hands each
// subscriber its scope's committed changes, in order, whichever node or writer made them.
//
// Each service node runs one Feed. The feed polls the log with a snapshot cursor
// (pg_current_snapshot()), following the reader contract in the web app's migration
// apps/hyperlocalise-web/drizzle/0241_sync_changes_triggers.sql: a poll returns the rows of every
// transaction the current snapshot sees and the cursor's does not, in seq order, so each committed
// transaction arrives whole in one batch and a row's versions arrive in order.
//
// A node polls once per wake-up for all of its subscribers, not once per subscriber. Writers call
// Notify after they commit; Notify publishes the project on a Valkey channel, and every node with
// a subscriber on that project polls at once. A poll every PollInterval (250 ms) covers a lost
// message, Valkey being down, and the writers that do not notify, such as the web app and the public
// API. A poll that finds nothing is one short query, so a lost wake-up costs little latency, and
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
	"slices"
	"sync"
	"sync/atomic"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/languagelog"
	"github.com/hyperlocalise/hyperlocalise/internal/querylog"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/syncwake"
	gosvcvalkey "github.com/hyperlocalise/hyperlocalise/internal/valkey"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	valkeygo "github.com/valkey-io/valkey-go"
)

const (
	// DefaultPollInterval bounds delivery latency for writers that send no wake-up, and when one is
	// lost or Valkey is down.
	DefaultPollInterval = 250 * time.Millisecond
	// DefaultCursorRefresh is how often an idle subscriber gets an empty batch that moves its
	// cursor forward, so a quiet client's stored cursor does not age out of log retention.
	DefaultCursorRefresh = time.Minute
	// DefaultPollTimeout ends a poll the database does not answer, so one stuck query cannot stop
	// the feed. The next poll starts from the same cursor.
	DefaultPollTimeout = 5 * time.Second
	// DefaultBuffer is how many batches a subscriber may fall behind before it is dropped.
	DefaultBuffer = 64
	// WakeChannel is the Valkey channel writers publish a project id or topic on after they commit.
	WakeChannel = syncwake.Channel

	// joinBudget is how long a poll keeps admitting new subscribers before it goes back to the ones
	// that already follow the log. A burst of reconnects is spread over several polls.
	joinBudget = 500 * time.Millisecond
	// joinReaders is how many backlogs are read at once. It leaves most of the node's few database
	// connections to snapshots, saves and access checks.
	joinReaders = 4
	// maxJoinTimeouts is how often reading one subscriber's backlog may time out before its client
	// is told to take a new snapshot, which is cheaper.
	maxJoinTimeouts = 2

	valkeyRetryDelay = time.Second
	// notifyTimeout bounds how long a save waits to wake the other nodes.
	notifyTimeout = 500 * time.Millisecond
	// slowPoll is when a poll that worked is still worth a log line.
	slowPoll = time.Second
	// failureLogInterval spaces out the log lines of a poll that keeps failing.
	failureLogInterval = 30 * time.Second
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
	KindQuery              EntityKind = querylog.Query
	KindQueryReply         EntityKind = querylog.Reply
	KindGlossaryConcept    EntityKind = languagelog.Concept
	KindDictionary         EntityKind = languagelog.Words
	// KindReset is a marker: re-snapshot the scope after applying the batch. The scope is the
	// project (and Branch when set), or the whole organization when ProjectID is empty. Deleted
	// means the scope itself was deleted.
	KindReset EntityKind = "reset"
)

// Family groups the entity kinds one bulk write resets together, so that importing queries, for
// example, does not make open editors load their files again.
type Family string

const (
	// FamilyEditor is translations, keys, comments and segment locks.
	FamilyEditor Family = "editor"
	// FamilyQueries is queries and their replies.
	FamilyQueries Family = querylog.Family
	// FamilyLanguage is glossary concepts, dictionaries, and which of them a project uses.
	FamilyLanguage Family = languagelog.Family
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
	// ProjectID is empty on an organization reset marker, and on a change with a Topic.
	ProjectID string
	// Topic names what a change outside any project belongs to, for example "glossary:<id>".
	Topic string
	// Branch is empty when unknown: segment locks, and translation tombstones whose key is gone.
	Branch   string
	Kind     EntityKind
	EntityID string
	KeyID    string
	Locale   string
	Version  int64
	Deleted  bool
	// ResetFamily is what a reset marker covers. A marker that is Deleted, or has no family, covers
	// everything in its scope.
	ResetFamily Family
	// ResetFileIDs and ResetLocales are the files and languages a reset marker covers, or nil for any.
	ResetFileIDs []string
	ResetLocales []string
	OperationID  string
	// Age is how long before this read the change's transaction started.
	Age time.Duration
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
	PollTimeout   time.Duration
	CursorRefresh time.Duration
	Buffer        int
	Logger        *slog.Logger
	Metrics       Metrics
}

// Feed is one node's feed reader. Start it with Run.
type Feed struct {
	pool          *pgxpool.Pool
	valkey        *gosvcvalkey.Client
	pollInterval  time.Duration
	pollTimeout   time.Duration
	cursorRefresh time.Duration
	buffer        int
	log           *slog.Logger
	metrics       Metrics
	wake          chan struct{}

	lastPoll atomic.Int64 // when a poll last worked, in Unix nanoseconds
	lastLoop atomic.Int64 // when a poll last ended, whether it worked or not
	failures pollFailures
	// readBacklog reads what a joining subscriber missed, up to snapshot. Tests replace it.
	readBacklog func(ctx context.Context, s *Subscription, snapshot string) ([]Change, error)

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
		pollTimeout:   cfg.PollTimeout,
		cursorRefresh: cfg.CursorRefresh,
		buffer:        cfg.Buffer,
		log:           cfg.Logger,
		metrics:       cfg.Metrics,
		wake:          make(chan struct{}, 1),
		active:        map[*Subscription]struct{}{},
	}
	if f.pollInterval <= 0 {
		f.pollInterval = DefaultPollInterval
	}
	if f.pollTimeout <= 0 {
		f.pollTimeout = DefaultPollTimeout
	}
	if f.metrics == nil {
		f.metrics = NopMetrics{}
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
	f.readBacklog = f.queryBacklog
	now := time.Now().UnixNano()
	f.lastPoll.Store(now)
	f.lastLoop.Store(now)
	return f
}

// PollAge is how long ago the feed last read the log successfully. It grows while the database
// is unreachable.
func (f *Feed) PollAge() time.Duration { return time.Since(time.Unix(0, f.lastPoll.Load())) }

// LoopAge is how long ago the feed last finished a poll, even a failed one. Every poll has a
// timeout, so a large LoopAge means the loop itself is stuck and only a restart helps.
func (f *Feed) LoopAge() time.Duration { return time.Since(time.Unix(0, f.lastLoop.Load())) }

// Filter is what a subscriber follows, besides its organization's reset markers.
type Filter struct {
	OrganizationID string
	// ProjectID, when set, follows the project's changes.
	ProjectID string
	// Topics follows changes outside any project; see Change.Topic.
	Topics []string
}

// follows reports whether a write to a project or topic may concern the subscriber.
func (f Filter) follows(name string) bool {
	return name != "" && (name == f.ProjectID || slices.Contains(f.Topics, name))
}

func (f Filter) matches(c Change) bool {
	switch {
	case c.Topic != "":
		return c.OrganizationID == f.OrganizationID && slices.Contains(f.Topics, c.Topic)
	case c.ProjectID != "":
		return c.ProjectID == f.ProjectID
	default:
		return c.OrganizationID == f.OrganizationID
	}
}

// Subscription receives the changes its filter matches.
type Subscription struct {
	feed         *Feed
	filter       Filter
	cursor       string // the joining cursor, until the first batch
	batches      chan Batch
	lastSent     time.Time
	joinTimeouts int // only the feed loop uses it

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

// Subscribe starts delivering the filter's changes after cursor, a pg_snapshot the client read
// together with its snapshot in one REPEATABLE READ transaction. The first batch catches up from
// cursor; it may be empty. The subscription ends when ctx is done.
func (f *Feed) Subscribe(ctx context.Context, filter Filter, cursor string) (*Subscription, error) {
	if filter.OrganizationID == "" || (filter.ProjectID == "" && len(filter.Topics) == 0) {
		return nil, fmt.Errorf("harmoniafeed: an organization, and a project or topics, are required")
	}
	if err := checkCursor(ctx, f.pool, cursor); err != nil {
		return nil, err
	}
	s := &Subscription{
		feed:    f,
		filter:  filter,
		cursor:  cursor,
		batches: make(chan Batch, f.buffer),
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

// Notify wakes every node with a subscriber on the project or topic. Call it after a write to it
// commits. It never fails the write: without Valkey, or when publishing fails, other
// nodes pick the change up on their next poll.
func (f *Feed) Notify(ctx context.Context, name string) {
	if f.isFollowed(name) {
		f.signal()
	}
	if f.valkey == nil {
		return
	}
	client := f.valkey.Inner()
	if client == nil {
		return // not connected yet; the other nodes poll
	}
	// The write is committed: publish even if its caller has gone, but do not hold the caller up.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), notifyTimeout)
	defer cancel()
	if err := client.Do(ctx, client.B().Publish().Channel(WakeChannel).Message(name).Build()).Error(); err != nil {
		f.log.WarnContext(ctx, "harmonia_feed_notify_failed", "project_id", name, "error", err)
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
		f.pollOnce(ctx)
	}
}

// pollFailures is the run of failed polls in progress. Only the feed loop uses it.
type pollFailures struct {
	count      int
	since      time.Time
	lastLogged time.Time
}

func (f *Feed) pollOnce(ctx context.Context) {
	started := time.Now()
	pollCtx, cancel := context.WithTimeout(ctx, f.pollTimeout)
	defer cancel()
	stats, err := f.poll(pollCtx)
	if err == nil {
		// After the delivery above, so that a slow join never holds back the others.
		stats.joined = f.admit(ctx, stats.waiting)
	}
	if ctx.Err() != nil {
		return
	}
	ended := time.Now()
	f.lastLoop.Store(ended.UnixNano())
	took := ended.Sub(started)
	if err != nil {
		if f.failures.count == 0 {
			f.failures.since = started
		}
		f.failures.count++
		if ended.Sub(f.failures.lastLogged) >= failureLogInterval {
			f.failures.lastLogged = ended
			f.log.WarnContext(ctx, "harmonia_feed_poll_failed", append([]any{
				"error", err, "failed_polls", f.failures.count, "duration_ms", took.Milliseconds(),
				"failing_for_ms", ended.Sub(f.failures.since).Milliseconds(), "subscriptions", stats.subscriptions,
			}, servicelog.ErrorAttrs(err)...)...)
		}
		return
	}
	f.lastPoll.Store(ended.UnixNano())
	if f.failures.count > 0 {
		f.log.InfoContext(ctx, "harmonia_feed_recovered", "failed_polls", f.failures.count,
			"failing_for_ms", ended.Sub(f.failures.since).Milliseconds())
		f.failures = pollFailures{}
	}
	if stats.changes > 0 {
		f.metrics.Histogram("harmonia.feed.delta_lag", stats.oldest.Seconds())
	}
	if took >= slowPoll {
		f.log.WarnContext(ctx, "harmonia_feed_poll_slow", "duration_ms", took.Milliseconds(),
			"changes", stats.changes, "subscriptions", stats.subscriptions, "joined", stats.joined)
	}
}

// listen turns Valkey wake-ups for what this node follows into polls, reconnecting until ctx ends.
func (f *Feed) listen(ctx context.Context) {
	for ctx.Err() == nil {
		client := f.valkey.Inner()
		if client == nil {
			// The Valkey client logs its own attempts to connect.
			select {
			case <-ctx.Done():
			case <-time.After(valkeyRetryDelay):
			}
			continue
		}
		err := client.Receive(ctx, client.B().Subscribe().Channel(WakeChannel).Build(), func(msg valkeygo.PubSubMessage) {
			if f.isFollowed(msg.Message) {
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

func (f *Feed) isFollowed(name string) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	for s := range f.active {
		if s.filter.follows(name) {
			return true
		}
	}
	for _, s := range f.joining {
		if s.filter.follows(name) {
			return true
		}
	}
	return false
}

type querier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// poll reads what active subscribers have not seen since the node's cursor, and moves them and the
// cursor to the snapshot it read.
func (f *Feed) poll(ctx context.Context) (pollStats, error) {
	f.mu.Lock()
	waiting := len(f.joining)
	active := make([]*Subscription, 0, len(f.active))
	for s := range f.active {
		active = append(active, s)
	}
	cursor := f.cursor
	f.mu.Unlock()
	stats := pollStats{subscriptions: len(active), waiting: waiting}
	if waiting == 0 && len(active) == 0 {
		return stats, nil
	}

	snapshot, changes, err := f.read(ctx, cursor, active)
	if err != nil {
		return stats, err
	}
	stats.changes = len(changes)
	for _, c := range changes {
		stats.oldest = max(stats.oldest, c.Age)
	}

	now := time.Now()
	f.mu.Lock()
	defer f.mu.Unlock()
	f.cursor = snapshot
	for _, s := range active {
		if _, ok := f.active[s]; ok {
			f.deliverLocked(s, Batch{Changes: route(changes, s), Cursor: snapshot}, now)
		}
	}
	return stats, nil
}

// pollStats describes one poll, for logs and metrics.
type pollStats struct {
	subscriptions int // that were already following
	waiting       int // to join, when the poll started
	joined        int
	changes       int           // new since the last poll; a joining subscriber's backlog is not counted
	oldest        time.Duration // the age of the oldest new change
}

// read returns the database's snapshot now, and what changed between cursor and it.
func (f *Feed) read(ctx context.Context, cursor string, active []*Subscription) (string, []Change, error) {
	if cursor == "" || len(active) == 0 {
		var snapshot string
		err := f.pool.QueryRow(ctx, `SELECT pg_current_snapshot()::text`).Scan(&snapshot)
		return snapshot, nil, err
	}
	projects, organizations, topics := scopes(active)
	rows, err := f.pool.Query(ctx, pollSQL, projects, organizations, cursor, topics)
	if err != nil {
		return "", nil, err
	}
	defer rows.Close()
	var snapshot string
	var changes []Change
	for rows.Next() {
		if rows.RawValues()[1] == nil { // no change, only the snapshot
			nothing := make([]any, len(rows.FieldDescriptions()))
			nothing[0] = &snapshot
			if err := rows.Scan(nothing...); err != nil {
				return "", nil, err
			}
			continue
		}
		c, err := scanChange(rows, &snapshot)
		if err != nil {
			return "", nil, err
		}
		changes = append(changes, c)
	}
	return snapshot, changes, rows.Err()
}

// admit brings waiting subscribers to the node's cursor, joinReaders at a time, until joinBudget is
// spent. Each one it finishes is active at once, whatever happens to the next. It returns how many
// joined.
//
// Only the first waiting subscribers may join: a later one can have a cursor past the node's, and
// would get the changes in between twice.
func (f *Feed) admit(ctx context.Context, waiting int) int {
	started := time.Now()
	var taken, joined atomic.Int64
	var stopped atomic.Bool
	join := func() {
		for ctx.Err() == nil && !stopped.Load() && taken.Add(1) <= int64(waiting) {
			if time.Since(started) >= joinBudget {
				stopped.Store(true)
				f.signal() // the rest join in the next poll, which starts right away
				return
			}
			f.mu.Lock()
			s := f.joining[0]
			f.joining = f.joining[1:]
			snapshot, ended := f.cursor, s.err != nil
			f.mu.Unlock()
			if ended {
				continue // closed while joining
			}
			ok, err := f.admitOne(ctx, s, snapshot)
			if err != nil {
				f.log.WarnContext(ctx, "harmonia_feed_join_failed", append([]any{
					"organization_id", s.filter.OrganizationID, "project_id", s.filter.ProjectID, "error", err, "timeouts", s.joinTimeouts,
				}, servicelog.ErrorAttrs(err)...)...)
				stopped.Store(true) // the database is in trouble, or this one is slow: serve the others first
				return
			}
			if ok {
				joined.Add(1)
			}
		}
	}
	var readers sync.WaitGroup
	for range min(waiting, joinReaders) {
		readers.Go(join)
	}
	readers.Wait()
	return int(joined.Load())
}

// admitOne reports whether the subscriber joined. Without an error it is not waiting any more.
func (f *Feed) admitOne(ctx context.Context, s *Subscription, snapshot string) (bool, error) {
	readCtx, cancel := context.WithTimeout(ctx, f.pollTimeout)
	defer cancel()
	changes, err := f.readBacklog(readCtx, s, snapshot)
	if err != nil && ctx.Err() == nil && errors.Is(readCtx.Err(), context.DeadlineExceeded) {
		if s.joinTimeouts++; s.joinTimeouts >= maxJoinTimeouts {
			err = fmt.Errorf("%w: its backlog takes too long to read", ErrCursorExpired)
		}
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	if s.err != nil {
		return false, nil // closed while joining
	}
	switch {
	case errors.Is(err, ErrCursorExpired):
		f.endLocked(s, err)
		return false, nil
	case err != nil:
		f.joining = append(f.joining, s) // last, so that it cannot keep the others waiting
		return false, err
	}
	f.active[s] = struct{}{}
	s.cursor = ""
	f.deliverLocked(s, Batch{Changes: changes, Cursor: snapshot}, time.Time{})
	return true, nil
}

// queryBacklog checks retention after it reads: a cursor that is still good then has lost nothing.
// The two statements go in one round trip, and each sees the database as it is when it starts.
func (f *Feed) queryBacklog(ctx context.Context, s *Subscription, snapshot string) ([]Change, error) {
	projects, organizations, topics := scopes([]*Subscription{s})
	var changes []Change
	var expired bool
	batch := &pgx.Batch{}
	batch.Queue(backlogSQL, projects, organizations, s.cursor, topics, snapshot).Query(func(rows pgx.Rows) error {
		for rows.Next() {
			c, err := scanChange(rows)
			if err != nil {
				return err
			}
			changes = append(changes, c)
		}
		return rows.Err()
	})
	batch.Queue(expiredSQL, s.cursor).QueryRow(func(row pgx.Row) error { return row.Scan(&expired) })
	if err := f.pool.SendBatch(ctx, batch).Close(); err != nil {
		return nil, err
	}
	if expired {
		return nil, ErrCursorExpired
	}
	return changes, nil
}

// scopes lists what the subscriptions follow. The lists are never nil: Postgres reads a null
// array as "unknown", not as empty.
func scopes(subscriptions []*Subscription) (projects, organizations, topics []string) {
	projects, organizations, topics = []string{}, []string{}, []string{}
	seen := map[string]bool{}
	add := func(list *[]string, kind, name string) {
		if name != "" && !seen[kind+name] {
			seen[kind+name] = true
			*list = append(*list, name)
		}
	}
	for _, s := range subscriptions {
		add(&projects, "p:", s.filter.ProjectID)
		add(&organizations, "o:", s.filter.OrganizationID)
		for _, topic := range s.filter.Topics {
			add(&topics, "t:", topic)
		}
	}
	return projects, organizations, topics
}

// changesSQL reads the changes of the transactions that the cursor $3 does not see, for the projects
// $1, the organizations $2 and the topics $4. Attribution comes from the writer's sync tags, or else
// from the translation revision the same transaction wrote for the same row.
//
// What a reset marker covers is read through to_jsonb, which gives null for a column that is not
// there: this service may be deployed before the migration that adds them (0370).
const changesSQL = `
SELECT c.seq, c.txid::text::bigint AS txid, c.organization_id::text, coalesce(c.project_id, ''),
	coalesce(c.branch_name, ''), c.entity_kind, coalesce(c.entity_id::text, ''),
	coalesce(c.translation_key_id::text, ''), coalesce(c.target_locale, ''), coalesce(c.version, 0),
	c.deleted, coalesce(c.topic, ''), c.reset_family, coalesce(c.operation_id, ''),
	greatest(extract(epoch FROM clock_timestamp() - c.created_at), 0)::float8,
	CASE WHEN c.actor_kind IS NOT NULL THEN c.actor_kind ELSE r.actor_kind END,
	CASE WHEN c.actor_kind IS NOT NULL THEN c.actor_user_id::text ELSE r.actor_user_id::text END,
	CASE WHEN c.entity_kind = 'reset' THEN to_jsonb(c)->'reset_file_ids' END,
	CASE WHEN c.entity_kind = 'reset' THEN to_jsonb(c)->'reset_locales' END
FROM sync_changes c
LEFT JOIN LATERAL (
	SELECT r.actor_kind, r.actor_user_id
	FROM project_translation_revisions r
	WHERE c.actor_kind IS NULL AND c.entity_kind = 'translation' AND NOT c.deleted
		AND r.translation_id = c.entity_id AND r.txid = c.txid
	ORDER BY r.created_at DESC, r.id DESC
	LIMIT 1
) r ON true
WHERE (c.project_id = ANY($1::text[]) OR (c.project_id IS NULL AND c.organization_id = ANY($2::uuid[])
		AND (c.topic IS NULL OR c.topic = ANY($4::text[]))))
	AND c.txid >= pg_snapshot_xmin($3::pg_snapshot)
	AND NOT pg_visible_in_snapshot(c.txid, $3::pg_snapshot)`

// backlogSQL reads up to the snapshot $5, which can be older than the statement's own.
const backlogSQL = changesSQL + `
	AND pg_visible_in_snapshot(c.txid, $5::pg_snapshot)
ORDER BY c.seq`

// pollSQL reads up to now, and what now is, in one statement. A statement sees one snapshot, the one
// pg_current_snapshot() names, so every row it finds is in that snapshot and no later row is missed.
// Without a change it returns one row that has only the snapshot.
const pollSQL = `
SELECT (SELECT pg_current_snapshot()::text), changes.*
FROM (SELECT) one LEFT JOIN (` + changesSQL + `) changes ON true
ORDER BY changes.seq`

// scanChange scans the columns of changesSQL, after the ones that before takes.
func scanChange(rows pgx.Rows, before ...any) (Change, error) {
	var c Change
	var kind string
	var actorKind, actorUserID *string
	var ageSeconds float64
	if err := rows.Scan(append(before, &c.Seq, &c.Txid, &c.OrganizationID, &c.ProjectID, &c.Branch, &kind, &c.EntityID,
		&c.KeyID, &c.Locale, &c.Version, &c.Deleted, &c.Topic, &c.ResetFamily, &c.OperationID, &ageSeconds, &actorKind, &actorUserID,
		&c.ResetFileIDs, &c.ResetLocales)...); err != nil {
		return Change{}, err
	}
	c.Kind = EntityKind(kind)
	c.Age = time.Duration(ageSeconds * float64(time.Second))
	if actorKind != nil {
		c.Actor = &Actor{Kind: *actorKind}
		if actorUserID != nil {
			c.Actor.UserID = *actorUserID
		}
	}
	return c, nil
}

// route picks a subscriber's changes.
func route(changes []Change, s *Subscription) []Change {
	var out []Change
	for _, c := range changes {
		if s.filter.matches(c) {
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
