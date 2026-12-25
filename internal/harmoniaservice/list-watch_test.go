package harmoniaservice

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
)

// fakeLists is a database whose reads take as long as the slowest list in them, and each for every list.
type fakeLists struct {
	mu    sync.Mutex
	marks map[string]string
	takes map[string]time.Duration
	each  time.Duration
	err   error
	reads [][]string
	// timeouts counts the reads that were given up.
	timeouts int
}

func (f *fakeLists) change(run func()) {
	f.mu.Lock()
	defer f.mu.Unlock()
	run()
}

func (f *fakeLists) read(ctx context.Context, _ string, lists []string) (statusReading, error) {
	f.mu.Lock()
	f.reads = append(f.reads, slices.Clone(lists))
	reading, err, takes := statusReading{cursor: "10:10:", marks: map[string]map[statusKey]string{}}, f.err, time.Duration(0)
	for _, list := range lists {
		reading.marks[list] = map[statusKey]string{{kindList, list}: f.marks[list]}
		takes = max(takes, f.takes[list])
	}
	takes += time.Duration(len(lists)) * f.each
	f.mu.Unlock()
	select {
	case <-time.After(takes):
		return reading, err
	case <-ctx.Done():
		f.change(func() { f.timeouts++ })
		return statusReading{}, fmt.Errorf("read: %w", ctx.Err())
	}
}

func projectFiles(id string) *harmoniav1.Scope {
	return &harmoniav1.Scope{OrganizationId: "org", ProjectId: id, Kind: harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_FILES}
}

func watchLists(t *testing.T, lists *fakeLists) *ListWatcher {
	t.Helper()
	ctx, stop := context.WithCancel(t.Context())
	w := newListWatcher(lists.read, defaultListTiming)
	done := make(chan struct{})
	go func() {
		defer close(done)
		w.Run(ctx)
	}()
	t.Cleanup(func() {
		stop()
		<-done
	})
	return w
}

func followList(t *testing.T, w *ListWatcher, scope *harmoniav1.Scope) harmoniagateway.FeedSubscription {
	t.Helper()
	sub, err := w.Watch(t.Context(), scope)
	require.NoError(t, err)
	require.Empty(t, (<-sub.C()).Changes)
	return sub
}

// changedWithin reports whether a subscriber hears of a change in time. A read that is due at the
// very end still counts.
func changedWithin(sub harmoniagateway.FeedSubscription, limit time.Duration) bool {
	select {
	case batch, open := <-sub.C():
		return open && len(batch.Changes) > 0
	case <-time.After(limit + time.Millisecond):
		return false
	}
}

func TestASlowListDoesNotHoldUpTheOthers(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		lists := &fakeLists{marks: map[string]string{}, takes: map[string]time.Duration{}}
		w := watchLists(t, lists)
		subs := map[string]harmoniagateway.FeedSubscription{}
		for i := range 8 {
			id := fmt.Sprintf("p%d", i)
			subs[id] = followList(t, w, projectFiles(id))
		}
		lists.change(func() { lists.takes["files/p3"] = 5 * time.Second })
		time.Sleep(20 * time.Second) // finds it

		lists.change(func() {
			lists.reads = nil
			for id := range subs {
				lists.marks["files/"+id] = "new"
			}
		})
		for id, sub := range subs {
			if id != "p3" {
				require.True(t, changedWithin(sub, defaultListTiming.poll), id)
			}
		}
		require.True(t, changedWithin(subs["p3"], defaultListTiming.retry+defaultListTiming.alone), "the slow one, later")
		lists.change(func() {
			alone := 0
			for _, read := range lists.reads {
				if slices.Contains(read, "files/p3") {
					require.Len(t, read, 1)
					alone++
				}
			}
			require.LessOrEqual(t, alone, 2, "a slow list is read less often")
			delete(lists.takes, "files/p3")
		})

		// Quick again, it goes back to the others.
		time.Sleep(2 * defaultListTiming.retry)
		lists.change(func() { lists.marks["files/p3"] = "newer" })
		require.True(t, changedWithin(subs["p3"], defaultListTiming.poll))
	})
}

func TestSomeoneWhoOpensASlowList(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		lists := &fakeLists{marks: map[string]string{}, takes: map[string]time.Duration{"files/p1": 5 * time.Second}}
		w := watchLists(t, lists)
		_, err := w.Watch(t.Context(), projectFiles("p1"))
		require.ErrorIs(t, err, context.DeadlineExceeded, "the page polls until it can follow the list")
		time.Sleep(time.Minute)
		// The next one makes the watcher read it alone, and those after that are answered at once.
		_, err = w.Watch(t.Context(), projectFiles("p1"))
		require.Error(t, err)
		time.Sleep(defaultListTiming.alone)
		followList(t, w, projectFiles("p1"))
	})
}

func TestKindsOfListsDoNotWaitForEachOther(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		lists := &fakeLists{marks: map[string]string{}, takes: map[string]time.Duration{}}
		w := watchLists(t, lists)
		tasks := followList(t, w, &harmoniav1.Scope{OrganizationId: "org", Kind: harmoniav1.ScopeKind_SCOPE_KIND_WORKSPACE_TASKS})
		files := followList(t, w, projectFiles("p1"))
		lists.change(func() { lists.takes["tasks/org"] = time.Hour })
		time.Sleep(defaultListTiming.poll + time.Millisecond) // the tasks are being read
		lists.change(func() { lists.marks["files/p1"] = "new" })
		require.True(t, changedWithin(files, defaultListTiming.poll))
		require.NoError(t, tasks.Err(), "whoever follows it stays")
	})
}

// A database that is away is no reason to read every list by itself.
func TestListsAreNotSplitWhenTheDatabaseIsAway(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		lists := &fakeLists{marks: map[string]string{}, takes: map[string]time.Duration{}}
		w := watchLists(t, lists)
		one, two := followList(t, w, projectFiles("p1")), followList(t, w, projectFiles("p2"))
		down := errors.New("down")
		lists.change(func() { lists.err, lists.reads = down, nil })
		time.Sleep(10 * time.Second)
		_, err := w.Watch(t.Context(), projectFiles("p3"))
		require.ErrorIs(t, err, down)
		lists.change(func() {
			for _, read := range lists.reads {
				require.GreaterOrEqual(t, len(read), 2)
			}
			lists.err = nil
			lists.marks["files/p1"], lists.marks["files/p2"] = "new", "new"
		})
		require.True(t, changedWithin(one, defaultListTiming.poll))
		require.True(t, changedWithin(two, 0))
	})
}

// A group that is slow for its size, and not for one list, must not time out again in every poll.
func TestALargeGroupKeepsTheSizeThatFits(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		const count = 100
		lists := &fakeLists{marks: map[string]string{}, takes: map[string]time.Duration{}}
		w := watchLists(t, lists)
		var last harmoniagateway.FeedSubscription
		for i := range count {
			last = followList(t, w, projectFiles(fmt.Sprintf("p%d", i)))
		}
		// All of them take 3 s, half of them 1.5 s.
		lists.change(func() { lists.each = 30 * time.Millisecond })
		time.Sleep(20 * time.Second) // finds the size
		lists.change(func() {
			require.Positive(t, lists.timeouts)
			lists.reads, lists.timeouts = nil, 0
		})
		time.Sleep(time.Minute)
		lists.change(func() {
			require.Zero(t, lists.timeouts, "the next polls start with the size that fitted")
			require.NotEmpty(t, lists.reads)
			for _, read := range lists.reads {
				require.Greater(t, len(read), 1, "no list is slow by itself")
			}
			lists.marks[fmt.Sprintf("files/p%d", count-1)] = "new"
		})
		require.True(t, changedWithin(last, 2*(defaultListTiming.poll+3*time.Second)), "every list is still read")

		lists.change(func() { lists.each = time.Millisecond })
		time.Sleep(time.Minute)
		lists.change(func() {
			require.Len(t, lists.reads[len(lists.reads)-1], count, "quick again, they are read together")
			require.Zero(t, lists.timeouts)
		})
	})
}
