package main

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/stretchr/testify/require"
)

func TestSharedRead(t *testing.T) {
	reads := newSharedReads()
	var stored, runs atomic.Int64
	started, release := make(chan struct{}, 100), make(chan struct{})
	ask := func(ctx context.Context) (int64, error) {
		return sharedRead(ctx, reads, "count", []any{"project"}, func(context.Context) (int64, error) {
			value := stored.Load()
			runs.Add(1)
			started <- struct{}{}
			<-release
			return value, nil
		})
	}
	var first int64
	var clients sync.WaitGroup
	clients.Go(func() { first, _ = ask(t.Context()) })
	<-started

	// These ask after a write that the running read missed, so they share the next one.
	stored.Store(1)
	later := make([]int64, 20)
	for client := range later {
		clients.Go(func() { later[client], _ = ask(t.Context()) })
	}
	// One that leaves does not stop the others.
	leaving, leave := context.WithCancel(t.Context())
	leave()
	_, err := ask(leaving)
	require.ErrorIs(t, err, context.Canceled)
	time.Sleep(50 * time.Millisecond)
	close(release)
	clients.Wait()
	require.Equal(t, int64(0), first)
	for _, value := range later {
		require.Equal(t, int64(1), value)
	}
	require.Equal(t, int64(2), runs.Load())
	require.Eventually(t, func() bool {
		reads.mu.Lock()
		defer reads.mu.Unlock()
		return len(reads.waiting) == 0
	}, time.Second, time.Millisecond)
}

func TestSharedReadKeepsOtherQueriesApart(t *testing.T) {
	reads := newSharedReads()
	for _, locales := range [][]string{{"fr", "de"}, {"fr de"}, nil} {
		got, err := sharedRead(t.Context(), reads, "count", []any{locales}, func(context.Context) (int, error) { return len(locales), nil })
		require.NoError(t, err)
		require.Equal(t, len(locales), got)
	}
	_, err := sharedRead(t.Context(), reads, "count", nil, func(context.Context) (int, error) { return 0, errors.New("connection lost") })
	require.EqualError(t, err, "connection lost")
}

func TestSharedReadSurvivesAPanic(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		reads := newSharedReads()
		var runs atomic.Int64
		release := make(chan struct{})
		ask := func() (int64, error) {
			return sharedRead(t.Context(), reads, "count", nil, func(context.Context) (int64, error) {
				run := runs.Add(1)
				if run == 1 {
					<-release
					panic("read failed")
				}
				return run, nil
			})
		}
		var firstErr, secondErr error
		var second int64
		var clients sync.WaitGroup
		clients.Go(func() { _, firstErr = ask() })
		synctest.Wait()
		// This one waits for the read after the one that panics.
		clients.Go(func() { second, secondErr = ask() })
		synctest.Wait()
		close(release)
		clients.Wait()

		require.ErrorIs(t, firstErr, errSharedReadStopped)
		require.NoError(t, secondErr)
		require.Equal(t, int64(2), second)
		synctest.Wait()
		require.Empty(t, reads.waiting)
		third, err := ask()
		require.NoError(t, err)
		require.Equal(t, int64(3), third)
	})
}
