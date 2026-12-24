package background

import (
	"context"
	"testing"
	"testing/synctest"
	"time"

	"github.com/stretchr/testify/require"
)

func TestTaskOutlivesItsRequestAndEndsAtItsTimeout(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		group := NewGroup()
		type key struct{}
		request, endRequest := context.WithCancel(context.WithValue(t.Context(), key{}, "value"))
		started := time.Now()
		var ran time.Duration
		var cause error
		var value any
		group.Go(request, Task{Name: "test", Timeout: time.Minute}, func(ctx context.Context) {
			<-ctx.Done()
			ran, cause, value = time.Since(started), context.Cause(ctx), ctx.Value(key{})
		})
		endRequest()

		require.True(t, group.Wait(t.Context()))
		require.Equal(t, time.Minute, ran)
		require.ErrorIs(t, cause, context.DeadlineExceeded)
		require.Equal(t, "value", value)
	})
}

func TestInterruptEndsTasksWithItsCause(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		group := NewGroup()
		causes := make(chan error, 2)
		run := func(ctx context.Context) {
			<-ctx.Done()
			causes <- context.Cause(ctx)
		}
		group.Go(t.Context(), Task{Name: "before", Timeout: time.Hour}, run)
		group.Interrupt()
		group.Go(t.Context(), Task{Name: "after", Timeout: time.Hour}, run)

		require.True(t, group.Wait(t.Context()))
		require.ErrorIs(t, <-causes, ErrInterrupted)
		require.ErrorIs(t, <-causes, ErrInterrupted)
	})
}

func TestPanicsAreCaught(t *testing.T) {
	group := NewGroup()
	called := false
	group.Go(t.Context(), Task{Name: "test", Timeout: time.Minute, OnPanic: func(context.Context) {
		called = true
		panic("a second one, while recording the first")
	}}, func(context.Context) { panic("a bug") })
	require.True(t, group.Wait(t.Context()))
	require.True(t, called)

	done := make(chan struct{})
	go func() {
		defer close(done)
		defer Recover(t.Context(), "test")
		panic("a bug")
	}()
	<-done
}

func TestWaitGivesUpWhenItsContextEnds(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		group := NewGroup()
		group.Go(t.Context(), Task{Name: "slow", Timeout: time.Hour}, func(ctx context.Context) { <-ctx.Done() })
		short, cancel := context.WithTimeout(t.Context(), time.Second)
		defer cancel()
		require.False(t, group.Wait(short))
		group.Interrupt()
		require.True(t, group.Wait(t.Context()))
	})
}
