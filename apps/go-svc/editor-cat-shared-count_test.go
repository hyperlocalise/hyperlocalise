package main

import (
	"context"
	"errors"
	"testing"
	"testing/synctest"

	"github.com/hyperlocalise/hyperlocalise/internal/background"
	"github.com/stretchr/testify/require"
)

func TestSharedCountNeverStartedBeforeTheRequest(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		counts := editorCatSharedCounts{work: background.NewGroup()}
		reads := 0
		release := make(chan struct{})
		read := func(context.Context) (int, error) {
			reads++
			count := reads
			<-release
			return count, nil
		}
		first := counts.start(t.Context(), "list", read)
		synctest.Wait()
		// These ask while the first count runs, so they share the one after it.
		second := counts.start(t.Context(), "list", read)
		third := counts.start(t.Context(), "list", read)
		other := counts.start(t.Context(), "another list", func(context.Context) (int, error) { return 100, nil })

		got, err := other()
		require.NoError(t, err)
		require.Equal(t, 100, got)
		close(release)
		for i, wait := range []func() (int, error){first, second, third} {
			got, err := wait()
			require.NoError(t, err)
			require.Equal(t, []int{1, 2, 2}[i], got)
		}
		synctest.Wait()
		require.Equal(t, 2, reads)
		require.Empty(t, counts.runs)
	})
}

func TestSharedCountOutlivesTheRequestThatStartedIt(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		counts := editorCatSharedCounts{work: background.NewGroup()}
		release := make(chan struct{})
		read := func(ctx context.Context) (int, error) {
			<-release
			return 7, ctx.Err()
		}
		ctx, cancel := context.WithCancel(t.Context())
		first := counts.start(ctx, "list", read)
		synctest.Wait()
		// The second count is read with the first request's function.
		second := counts.start(t.Context(), "list", read)
		cancel()
		_, err := first()
		require.ErrorIs(t, err, context.Canceled)
		close(release)
		got, err := second()
		require.NoError(t, err)
		require.Equal(t, 7, got)
	})
}

func TestSharedCountReportsAFailureOnce(t *testing.T) {
	var counts editorCatSharedCounts
	failure := errors.New("no connection")
	_, err := counts.start(t.Context(), "list", func(context.Context) (int, error) { return 0, failure })()
	require.ErrorIs(t, err, failure)
	require.Eventually(t, func() bool {
		counts.mu.Lock()
		defer counts.mu.Unlock()
		return len(counts.runs) == 0
	}, editorCatSharedCountTimeout, 1)
	got, err := counts.start(t.Context(), "list", func(context.Context) (int, error) { return 3, nil })()
	require.NoError(t, err)
	require.Equal(t, 3, got)
}

func TestSharedCountSurvivesAPanic(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		counts := editorCatSharedCounts{work: background.NewGroup()}
		reads := 0
		release := make(chan struct{})
		read := func(context.Context) (int, error) {
			reads++
			if reads == 1 {
				<-release
				panic("count failed")
			}
			return reads, nil
		}
		first := counts.start(t.Context(), "list", read)
		synctest.Wait()
		// This one waits for the count after the one that panics.
		second := counts.start(t.Context(), "list", read)
		close(release)

		_, err := first()
		require.ErrorIs(t, err, errEditorCatSharedCountStopped)
		got, err := second()
		require.NoError(t, err)
		require.Equal(t, 2, got)
		synctest.Wait()
		require.Empty(t, counts.runs)
		got, err = counts.start(t.Context(), "list", read)()
		require.NoError(t, err)
		require.Equal(t, 3, got)
	})
}
