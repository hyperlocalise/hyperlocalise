package harmoniaservice

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
)

// fakeStatuses is what is going on in every project that is asked for.
type fakeStatuses struct {
	mu    sync.Mutex
	marks map[statusKey]string
	err   error
	reads int
}

func (f *fakeStatuses) set(marks map[statusKey]string, err error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.marks, f.err = marks, err
}

func (f *fakeStatuses) count() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.reads
}

func (f *fakeStatuses) read(_ context.Context, projects []string) (statusReading, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.reads++
	reading := statusReading{cursor: "10:10:", marks: map[string]map[statusKey]string{}}
	for _, project := range projects {
		reading.marks[project] = f.marks
	}
	return reading, f.err
}

func watchStatuses(t *testing.T, statuses *fakeStatuses) (*StatusWatcher, context.CancelFunc) {
	t.Helper()
	w := newStatusWatcher(statuses.read, 5*time.Millisecond)
	ctx, cancel := context.WithCancel(t.Context())
	go w.Run(ctx)
	return w, cancel
}

func nextStatuses(t *testing.T, sub harmoniagateway.FeedSubscription) harmoniafeed.Batch {
	t.Helper()
	select {
	case batch, open := <-sub.C():
		require.True(t, open, "the subscription ended: %v", sub.Err())
		return batch
	case <-time.After(2 * time.Second):
		t.Fatal("no batch")
		return harmoniafeed.Batch{}
	}
}

func TestStatusWatcherNamesWhatChanged(t *testing.T) {
	job, scan := statusKey{kindJob, "job_1"}, statusKey{kindQARun, "scan"}
	statuses := &fakeStatuses{marks: map[statusKey]string{job: "running|1"}}
	w, stop := watchStatuses(t, statuses)
	scope := &harmoniav1.Scope{ProjectId: "p1"}
	sub, err := w.Watch(t.Context(), scope)
	require.NoError(t, err)
	first := nextStatuses(t, sub)
	require.Equal(t, "10:10:", first.Cursor)
	require.Empty(t, first.Changes, "the snapshot holds what is going on already")

	ids := func() (ids []string) {
		for _, c := range nextStatuses(t, sub).Changes {
			ids = append(ids, string(c.Kind)+" "+c.EntityID)
		}
		return ids
	}
	statuses.set(map[statusKey]string{job: "running|2", scan: "queued"}, nil)
	require.Equal(t, []string{"job job_1", "qa_run scan"}, ids())
	statuses.set(map[statusKey]string{scan: "queued"}, nil)
	require.Equal(t, []string{"job job_1"}, ids(), "a job that ended")

	// What changes while the database is away is found once it is back.
	statuses.set(nil, errors.New("down"))
	seen := statuses.count()
	require.Eventually(t, func() bool { return statuses.count() > seen+1 }, 2*time.Second, time.Millisecond)
	statuses.set(map[statusKey]string{}, nil)
	require.Equal(t, []string{"qa_run scan"}, ids())

	stop()
	require.Eventually(t, func() bool { return sub.Err() != nil }, 2*time.Second, time.Millisecond)
	require.ErrorIs(t, sub.Err(), harmoniafeed.ErrClosed)
	_, err = w.Watch(t.Context(), scope)
	require.ErrorIs(t, err, harmoniafeed.ErrClosed)
}

func TestStatusWatcherReadsNothingWhenNobodyFollows(t *testing.T) {
	statuses := &fakeStatuses{}
	w, stop := watchStatuses(t, statuses)
	defer stop()
	time.Sleep(30 * time.Millisecond)
	require.Zero(t, statuses.count())

	ctx, leave := context.WithCancel(t.Context())
	_, err := w.Watch(ctx, &harmoniav1.Scope{ProjectId: "p1"})
	require.NoError(t, err)
	leave()
	require.Eventually(t, func() bool {
		w.mu.Lock()
		defer w.mu.Unlock()
		return len(w.projects) == 0
	}, 2*time.Second, time.Millisecond)
}

func TestStatusWatcherRefusesWhenItCannotRead(t *testing.T) {
	down := errors.New("down")
	w, stop := watchStatuses(t, &fakeStatuses{err: down})
	defer stop()
	_, err := w.Watch(t.Context(), &harmoniav1.Scope{ProjectId: "p1"})
	require.ErrorIs(t, err, down)
}

func TestStatusWatcherDropsASlowSubscriber(t *testing.T) {
	w := newStatusWatcher(nil, time.Second)
	sub := &statusSubscription{
		watcher: w, batches: make(chan harmoniafeed.Batch, 1), ended: make(chan struct{}),
	}
	w.mu.Lock()
	w.sendLocked(sub, harmoniafeed.Batch{})
	w.sendLocked(sub, harmoniafeed.Batch{})
	w.sendLocked(sub, harmoniafeed.Batch{})
	w.mu.Unlock()
	require.ErrorIs(t, sub.Err(), harmoniafeed.ErrSlowSubscriber)
}
