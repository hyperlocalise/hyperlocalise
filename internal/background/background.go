// Package background runs work that outlives the request that started it. A panic there is logged
// instead of stopping the whole process, and a service can wait for the work when it shuts down.
package background

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"runtime/debug"
	"sync"
	"time"
)

// ErrInterrupted is the cause (context.Cause) of a task's context that ended because the service
// is shutting down.
var ErrInterrupted = errors.New("interrupted by a service shutdown")

// Task describes one piece of background work.
type Task struct {
	// Name is the task's name in the logs, in snake_case.
	Name string
	// Timeout limits how long the task may run.
	Timeout time.Duration
	// LogAttrs are key and value pairs for the log line of a panic. IDs only, never customer text.
	LogAttrs []any
	// OnPanic, when set, runs after a panic was logged, for example to record the work as failed.
	OnPanic func(ctx context.Context)
}

// Group runs tasks and keeps count of them. Use NewGroup to make one.
type Group struct {
	running   sync.WaitGroup
	stopping  context.Context //nolint:containedctx // Ends when the group is interrupted, whichever request started a task.
	interrupt context.CancelCauseFunc
}

// NewGroup returns a group with no tasks.
func NewGroup() *Group {
	stopping, interrupt := context.WithCancelCause(context.Background())
	return &Group{stopping: stopping, interrupt: interrupt}
}

// Go starts run and returns at once. The context run gets keeps ctx's values but not its end: it
// ends after the task's timeout or when the group is interrupted.
func (g *Group) Go(ctx context.Context, task Task, run func(ctx context.Context)) {
	taskCtx, cancelTimeout := context.WithTimeout(context.WithoutCancel(ctx), task.Timeout)
	taskCtx, cancel := context.WithCancelCause(taskCtx)
	stopWatching := context.AfterFunc(g.stopping, func() { cancel(context.Cause(g.stopping)) })
	g.running.Go(func() {
		defer cancelTimeout()
		defer cancel(nil)
		defer stopWatching()
		// Catches a panic in OnPanic itself.
		defer Recover(taskCtx, task.Name, task.LogAttrs...)
		defer func() {
			recovered := recover()
			if recovered == nil {
				return
			}
			LogPanic(taskCtx, task.Name, recovered, task.LogAttrs...)
			if task.OnPanic != nil {
				task.OnPanic(taskCtx)
			}
		}()
		run(taskCtx)
	})
}

// Interrupt ends the context of every task, those started later included, with ErrInterrupted.
func (g *Group) Interrupt() { g.interrupt(ErrInterrupted) }

// Wait waits until no task runs or ctx ends, and reports whether every task finished.
func (g *Group) Wait(ctx context.Context) bool {
	done := make(chan struct{})
	go func() {
		g.running.Wait()
		close(done)
	}()
	select {
	case <-done:
		return true
	case <-ctx.Done():
		return false
	}
}

// Recover logs a panic and stops it. Defer it directly, first thing in a goroutine that has no
// Group: defer background.Recover(ctx, "touch_api_key").
func Recover(ctx context.Context, name string, logAttrs ...any) {
	if recovered := recover(); recovered != nil {
		LogPanic(ctx, name, recovered, logAttrs...)
	}
}

// LogPanic logs a recovered panic. Call it in the deferred function that recovered it, so the
// stack still shows where the panic came from.
func LogPanic(ctx context.Context, name string, recovered any, logAttrs ...any) {
	slog.ErrorContext(ctx, "background_task_panicked",
		append([]any{"task", name, "panic", fmt.Sprint(recovered), "stack", string(debug.Stack())}, logAttrs...)...)
}
