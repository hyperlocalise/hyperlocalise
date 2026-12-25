package harmoniaservice

import (
	"cmp"
	"context"
	"fmt"
	"log/slog"
	"slices"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
)

const (
	statusPollInterval = time.Second
	statusPollTimeout  = 5 * time.Second
	// statusBuffer is how many batches a subscriber may fall behind before it is dropped.
	statusBuffer = 16
)

// StatusWatcher tells project status scopes what changed. Statuses are not in sync_changes: many
// services write them, and none of them logs it. The watcher instead compares what is going on in
// the projects that someone follows with what was going on a moment ago, in one query for all of
// them. It asks nothing while nobody follows a project.
type StatusWatcher struct {
	// key names what a scope follows: its project here, a list in ListWatcher.
	key      func(*harmoniav1.Scope) string
	read     func(ctx context.Context, projects []string) (statusReading, error)
	interval time.Duration
	timeout  time.Duration // of a read, 0 for one that has its own limits
	wake     chan struct{}

	mu       sync.Mutex
	projects map[string]*watchedProject
	closed   bool

	failures int // only Run uses it
}

func NewStatusWatcher(db contenteditor.DB) *StatusWatcher {
	return newStatusWatcher(func(ctx context.Context, projects []string) (statusReading, error) {
		return readActiveStatuses(ctx, db, projects)
	}, statusPollInterval)
}

func newStatusWatcher(read func(context.Context, []string) (statusReading, error), interval time.Duration) *StatusWatcher {
	return &StatusWatcher{
		key: (*harmoniav1.Scope).GetProjectId, read: read, interval: interval, timeout: statusPollTimeout, wake: make(chan struct{}, 1), projects: map[string]*watchedProject{},
	}
}

type statusKey struct {
	kind harmoniafeed.EntityKind
	id   string
}

// statusReading is what is going on in some projects, at one database snapshot.
type statusReading struct {
	cursor string
	// marks holds, by project, all that clients see of each status. A status that ended has none.
	marks map[string]map[statusKey]string
	// failed holds the projects that could not be read, when others could.
	failed map[string]error
	took   time.Duration // only listReader uses it
}

type watchedProject struct {
	subs   map[*statusSubscription]struct{}
	marks  map[statusKey]string
	cursor string
	ready  chan struct{} // closed after the first reading
}

func (p *watchedProject) isReady() bool {
	select {
	case <-p.ready:
		return true
	default:
		return false
	}
}

type statusSubscription struct {
	watcher   *StatusWatcher
	projectID string
	batches   chan harmoniafeed.Batch
	ended     chan struct{}
	err       error
}

func (s *statusSubscription) C() <-chan harmoniafeed.Batch { return s.batches }

func (s *statusSubscription) Err() error {
	s.watcher.mu.Lock()
	defer s.watcher.mu.Unlock()
	return s.err
}

func (s *statusSubscription) Close() {
	s.watcher.mu.Lock()
	defer s.watcher.mu.Unlock()
	s.watcher.endLocked(s, context.Canceled)
}

// Watch follows a project's statuses. It returns once the watcher knows what is going on, so
// everything that changes after it returns is delivered: read the snapshot after it.
func (w *StatusWatcher) Watch(ctx context.Context, scope *harmoniav1.Scope) (harmoniagateway.FeedSubscription, error) {
	s := &statusSubscription{
		watcher: w, projectID: w.key(scope),
		batches: make(chan harmoniafeed.Batch, statusBuffer), ended: make(chan struct{}),
	}
	w.mu.Lock()
	if w.closed {
		w.mu.Unlock()
		return nil, harmoniafeed.ErrClosed
	}
	project := w.projects[s.projectID]
	if project == nil {
		project = &watchedProject{subs: map[*statusSubscription]struct{}{}, ready: make(chan struct{})}
		w.projects[s.projectID] = project
	}
	project.subs[s] = struct{}{}
	w.mu.Unlock()

	if !project.isReady() {
		select {
		case w.wake <- struct{}{}:
		default:
		}
	}
	select {
	case <-project.ready:
	case <-s.ended:
		return nil, s.Err()
	case <-ctx.Done():
		s.Close()
		return nil, ctx.Err()
	}
	w.mu.Lock()
	w.sendLocked(s, harmoniafeed.Batch{Cursor: project.cursor})
	w.mu.Unlock()
	context.AfterFunc(ctx, s.Close)
	return s, nil
}

// current is the last reading of what a key names. It has one from when Watch returns until the
// last subscription to it ends.
func (w *StatusWatcher) current(key string) (marks map[statusKey]string, cursor string, ok bool) {
	w.mu.Lock()
	defer w.mu.Unlock()
	project := w.projects[key]
	if project == nil || !project.isReady() {
		return nil, "", false
	}
	return project.marks, project.cursor, true
}

// Run polls until ctx is done, then ends every subscription with ErrClosed.
func (w *StatusWatcher) Run(ctx context.Context) {
	defer w.close()
	ticker := time.NewTicker(w.interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		case <-w.wake:
		}
		w.poll(ctx)
	}
}

func (w *StatusWatcher) poll(ctx context.Context) {
	w.mu.Lock()
	watched := make(map[string]*watchedProject, len(w.projects))
	ids := make([]string, 0, len(w.projects))
	for id, project := range w.projects {
		watched[id] = project
		ids = append(ids, id)
	}
	w.mu.Unlock()
	if len(ids) == 0 {
		return
	}

	readCtx, cancel := ctx, context.CancelFunc(func() {})
	if w.timeout > 0 {
		readCtx, cancel = context.WithTimeout(ctx, w.timeout)
	}
	reading, err := w.read(readCtx, ids)
	cancel()
	if ctx.Err() != nil {
		return
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if err != nil {
		if w.failures++; w.failures == 1 {
			slog.WarnContext(ctx, "harmonia_status_poll_failed",
				append([]any{"error", err, "projects", len(ids)}, servicelog.ErrorAttrs(err)...)...)
		}
		// Those who follow already stay: the next good read finds what they missed. Those who are
		// still joining go back to polling, and try again later.
		for _, project := range watched {
			w.refuseJoiningLocked(project, err)
		}
		return
	}
	if w.failures > 0 {
		slog.InfoContext(ctx, "harmonia_status_poll_recovered", "failed_polls", w.failures)
		w.failures = 0
	}
	for id, project := range watched {
		if w.projects[id] != project {
			continue // everyone left, or left and came back, during the read
		}
		if err := reading.failed[id]; err != nil {
			w.refuseJoiningLocked(project, err)
			continue
		}
		marks := reading.marks[id]
		wasReady := project.isReady()
		changes := changedStatuses(id, project.marks, marks)
		project.marks, project.cursor = marks, reading.cursor
		if !wasReady {
			close(project.ready)
			continue
		}
		if len(changes) == 0 {
			continue
		}
		for s := range project.subs {
			w.sendLocked(s, harmoniafeed.Batch{Cursor: reading.cursor, Changes: changes})
		}
	}
}

// refuseJoiningLocked ends the subscriptions that still wait for the project's first reading.
func (w *StatusWatcher) refuseJoiningLocked(project *watchedProject, err error) {
	if project.isReady() {
		return
	}
	for s := range project.subs {
		w.endLocked(s, err)
	}
}

// changedStatuses names what started, moved on or ended between two readings.
func changedStatuses(projectID string, before, after map[statusKey]string) []harmoniafeed.Change {
	var changes []harmoniafeed.Change
	add := func(key statusKey) {
		changes = append(changes, harmoniafeed.Change{ProjectID: projectID, Kind: key.kind, EntityID: key.id})
	}
	for key, mark := range after {
		if old, known := before[key]; !known || old != mark {
			add(key)
		}
	}
	for key := range before {
		if _, active := after[key]; !active {
			add(key)
		}
	}
	slices.SortFunc(changes, func(a, b harmoniafeed.Change) int {
		return cmp.Or(cmp.Compare(a.Kind, b.Kind), cmp.Compare(a.EntityID, b.EntityID))
	})
	return changes
}

func (w *StatusWatcher) sendLocked(s *statusSubscription, batch harmoniafeed.Batch) {
	select {
	case <-s.ended:
		return
	default:
	}
	select {
	case s.batches <- batch:
	default:
		w.endLocked(s, harmoniafeed.ErrSlowSubscriber)
	}
}

func (w *StatusWatcher) endLocked(s *statusSubscription, err error) {
	select {
	case <-s.ended:
		return
	default:
	}
	s.err = err
	close(s.ended)
	close(s.batches)
	if project := w.projects[s.projectID]; project != nil {
		delete(project.subs, s)
		if len(project.subs) == 0 {
			delete(w.projects, s.projectID)
		}
	}
}

func (w *StatusWatcher) close() {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.closed = true
	for _, project := range w.projects {
		for s := range project.subs {
			w.endLocked(s, harmoniafeed.ErrClosed)
		}
	}
}

// activeStatusesSQL reads what is going on in the projects $1. A row's mark is all that clients
// see of it, so a heartbeat, which only moves updated_at, is no change. The one row without an id
// carries the cursor when nothing is going on.
const activeStatusesSQL = `
with active as (
    select j.project_id, 'job' as kind, j.id,
        concat_ws('|', j.status::text, j.workflow_run_id, (
            select e.id::text from job_events e where e.job_id = j.id
            order by e.created_at desc, e.id desc limit 1)) as mark
    from jobs j where j.project_id = any($1::text[]) and j.status in ('queued', 'running')
    union all
    select r.project_id, 'qa_run', r.id::text, r.status
    from translation_qa_runs r where r.project_id = any($1::text[]) and r.status in ('queued', 'running')
    union all
    select v.project_id, 'source_import', v.id::text, v.ingest_state::text
    from repository_source_file_versions v
    where v.project_id = any($1::text[]) and v.ingest_state in ('pending', 'ingesting')
)
select pg_current_snapshot()::text, coalesce(a.project_id, ''), coalesce(a.kind, ''), coalesce(a.id, ''), coalesce(a.mark, '')
from (select 1) one left join active a on true`

func readActiveStatuses(ctx context.Context, db contenteditor.DB, projects []string) (statusReading, error) {
	reading := statusReading{marks: map[string]map[statusKey]string{}}
	rows, err := db.Query(ctx, activeStatusesSQL, projects)
	if err != nil {
		return reading, fmt.Errorf("read active statuses: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var project, mark string
		var key statusKey
		if err := rows.Scan(&reading.cursor, &project, &key.kind, &key.id, &mark); err != nil {
			return reading, fmt.Errorf("read active statuses: %w", err)
		}
		if key.id == "" {
			continue
		}
		if reading.marks[project] == nil {
			reading.marks[project] = map[statusKey]string{}
		}
		reading.marks[project][key] = mark
	}
	if err := rows.Err(); err != nil {
		return reading, fmt.Errorf("read active statuses: %w", err)
	}
	return reading, nil
}
