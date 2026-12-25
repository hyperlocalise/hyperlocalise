package harmoniaservice

import (
	"cmp"
	"context"
	"errors"
	"log/slog"
	"maps"
	"strings"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/background"
	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
)

// listTiming is how often lists are read, and for how long. The lists of one kind share a query.
type listTiming struct {
	// poll is longer than a status's: nobody waits for a list, and its marks read more rows.
	poll time.Duration
	// group is how long lists that are read together may take. The one that makes them take longer is
	// looked for, until search is over, and is read alone from then on: for as long as alone, and
	// no more often than every retry.
	group, search, alone, retry time.Duration
}

var defaultListTiming = listTiming{
	poll: 2 * time.Second, group: 2 * time.Second, search: 30 * time.Second, alone: 10 * time.Second, retry: 30 * time.Second,
}

const (
	// maxGroupReads and maxAloneReads are how many of the node's few database connections lists may
	// hold. Slow lists have their own, so that they do not hold up the others.
	maxGroupReads = 2
	maxAloneReads = 1
	// slowListKept is how long a slow list is remembered after everyone left it.
	slowListKept = 10 * time.Minute
)

// ListWatcher tells which lists changed. Dozens of places in three codebases write projects,
// files, jobs and guidelines, and none of them logs it, so the watcher compares marks as
// StatusWatcher does. Each kind of list has a watcher and a query of its own, and a list that
// is slow to read is read apart from the others: neither can hold up the rest.
type ListWatcher struct{ kinds map[string]*StatusWatcher }

func NewListWatcher(db contenteditor.DB) *ListWatcher {
	return newListWatcher(func(ctx context.Context, kind string, lists []string) (statusReading, error) {
		return readListMarks(ctx, db, kind, lists)
	}, defaultListTiming)
}

func newListWatcher(read func(ctx context.Context, kind string, lists []string) (statusReading, error), timing listTiming) *ListWatcher {
	w := &ListWatcher{kinds: map[string]*StatusWatcher{}}
	groups, alone := make(chan struct{}, maxGroupReads), make(chan struct{}, maxAloneReads)
	for kind := range listMarksSQL {
		reader := &listReader{
			timing: timing, groups: groups, alone: alone, slow: map[string]*slowList{},
			read: func(ctx context.Context, lists []string) (statusReading, error) { return read(ctx, kind, lists) },
		}
		watcher := newStatusWatcher(reader.readAll, timing.poll)
		watcher.key, watcher.timeout = listKey, 0 // the reader has its own limits
		w.kinds[kind] = watcher
	}
	return w
}

// kind is the watcher of a list, by its key.
func (w *ListWatcher) kind(key string) *StatusWatcher {
	id, _, _ := strings.Cut(key, "/")
	return w.kinds[id]
}

func (w *ListWatcher) Watch(ctx context.Context, scope *harmoniav1.Scope) (harmoniagateway.FeedSubscription, error) {
	watcher := w.kind(listKey(scope))
	if watcher == nil {
		return nil, harmoniagateway.ErrNotFound
	}
	return watcher.Watch(ctx, scope)
}

func (w *ListWatcher) current(key string) (marks map[statusKey]string, cursor string, ok bool) {
	watcher := w.kind(key)
	if watcher == nil {
		return nil, "", false
	}
	return watcher.current(key)
}

// Run polls until ctx is done, then ends every subscription with ErrClosed.
func (w *ListWatcher) Run(ctx context.Context) {
	var running sync.WaitGroup
	for _, watcher := range w.kinds {
		running.Go(func() {
			defer background.Recover(ctx, "harmonia_list_watch")
			watcher.Run(ctx)
		})
	}
	running.Wait()
}

// listReader reads the marks of the lists of one kind.
type listReader struct {
	read          func(ctx context.Context, lists []string) (statusReading, error)
	timing        listTiming
	groups, alone chan struct{} // one place for each read that may run, shared by every kind
	// groupSize is how many lists fit in one read, or 0 when all of them do. Only readAll uses it,
	// and one poll runs at a time.
	groupSize int

	mu   sync.Mutex
	slow map[string]*slowList
}

// slowList is a list that is read alone, and what the last read of it found.
type slowList struct {
	marks     map[statusKey]string
	cursor    string
	err       error // why there are no marks yet
	next      time.Time
	isReading bool
	followed  time.Time
}

// readAll reads lists together, all but the slow ones. For those it answers with what is known,
// and has them read in the background when it is time.
func (r *listReader) readAll(ctx context.Context, lists []string) (statusReading, error) {
	out := statusReading{marks: make(map[string]map[statusKey]string, len(lists)), failed: map[string]error{}}
	now := time.Now()
	var quick []string
	r.mu.Lock()
	for _, list := range lists {
		s := r.slow[list]
		if s == nil {
			quick = append(quick, list)
			continue
		}
		s.followed = now
		if !s.isReading && !now.Before(s.next) {
			s.isReading = true
			go r.readAlone(ctx, list, s)
		}
		if s.err != nil {
			out.failed[list] = s.err
			continue
		}
		out.marks[list], out.cursor = s.marks, s.cursor
	}
	maps.DeleteFunc(r.slow, func(_ string, s *slowList) bool {
		return !s.isReading && now.Sub(s.followed) > slowListKept
	})
	r.mu.Unlock()
	if len(quick) == 0 {
		return out, nil
	}
	return out, r.readGroups(ctx, quick, &out, now.Add(r.timing.search))
}

// readGroups adds the lists' marks to out. It reads as many lists together as fitted in the limit
// before. A group that takes too long is tried again at half the size, down to the lists that are slow
// by themselves. When that search takes too long as well, the next poll goes on from the size it
// came to, without the slow lists that were found.
func (r *listReader) readGroups(ctx context.Context, lists []string, out *statusReading, until time.Time) error {
	count := len(lists)
	started := cmp.Or(r.groupSize, count)
	size, fitted := started, 0
	var longest time.Duration
	hasTimeout := false
	for len(lists) > 0 {
		n := min(size, len(lists))
		reading, isTimeout, err := r.timed(ctx, r.groups, r.timing.group, lists[:n])
		switch {
		case err == nil:
			maps.Copy(out.marks, reading.marks)
			out.cursor = reading.cursor
			fitted, longest = max(fitted, n), max(longest, reading.took)
			lists = lists[n:]
			continue
		case !isTimeout:
			return err
		}
		hasTimeout = true
		if n > 1 {
			size = n / 2
		} else {
			kind, owner, _ := strings.Cut(lists[0], "/")
			slog.WarnContext(ctx, "harmonia_list_slow", "list", kind, "owner_id", owner)
			out.failed[lists[0]] = err
			r.mu.Lock()
			r.slow[lists[0]] = &slowList{err: err, followed: time.Now()}
			r.mu.Unlock()
			lists = lists[1:]
			// The groups may have been too slow because of this list, and not because of their size.
			size = cmp.Or(fitted, started)
		}
		r.groupSize = size
		if len(lists) > 0 && time.Now().After(until) {
			return err
		}
	}
	// Twice as many should take less than half the limit, so growing does not lead to a timeout.
	if !hasTimeout && r.groupSize > 0 && r.groupSize < count && longest < r.timing.group/4 {
		r.groupSize *= 2
	}
	return nil
}

// readAlone reads a slow list. One that has become quick again goes back to the others.
func (r *listReader) readAlone(ctx context.Context, list string, s *slowList) {
	// Also after a panic, or the list would never be read again.
	defer func() {
		r.mu.Lock()
		defer r.mu.Unlock()
		s.isReading, s.next = false, time.Now().Add(r.timing.retry)
	}()
	defer background.Recover(ctx, "harmonia_slow_list_read")
	reading, _, err := r.timed(ctx, r.alone, r.timing.alone, []string{list})
	r.mu.Lock()
	defer r.mu.Unlock()
	if err != nil {
		return // what is known of it stays
	}
	s.marks, s.cursor, s.err = reading.marks[list], reading.cursor, nil
	if reading.took < r.timing.group/2 {
		delete(r.slow, list)
	}
}

// timed reads lists once there is a place, and reports whether that took longer than limit.
func (r *listReader) timed(ctx context.Context, places chan struct{}, limit time.Duration, lists []string) (statusReading, bool, error) {
	select {
	case places <- struct{}{}:
		defer func() { <-places }()
	case <-ctx.Done():
		return statusReading{}, false, ctx.Err()
	}
	readCtx, cancel := context.WithTimeout(ctx, limit)
	defer cancel()
	started := time.Now()
	reading, err := r.read(readCtx, lists)
	reading.took = time.Since(started)
	return reading, ctx.Err() == nil && errors.Is(readCtx.Err(), context.DeadlineExceeded), err
}
