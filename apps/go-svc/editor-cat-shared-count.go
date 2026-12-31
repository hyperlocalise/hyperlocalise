package main

import (
	"context"
	"errors"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/background"
)

// editorCatSharedCountTimeout ends a count that no request can end, because others may wait for it.
const editorCatSharedCountTimeout = 30 * time.Second

// errEditorCatSharedCountStopped is what those who wait for a count get when it panicked.
var errEditorCatSharedCountStopped = errors.New("the shared count stopped before it finished")

// editorCatSharedCounts lets people who open the same long list together wait for one count of it.
//
// A request never gets a count that started before it asked: what it saved just before could be
// missing. Those who ask while a count runs share the one after it.
type editorCatSharedCounts struct {
	// work runs the counts. Nil means backgroundWork; tests that fake the time need their own.
	work *background.Group
	mu   sync.Mutex
	runs map[string]*editorCatCountRuns
}

type editorCatCountRuns struct {
	// next is the count that starts when the running one ends. Nil when nobody waits for one.
	next *editorCatCountRun
}

type editorCatCountRun struct {
	done  chan struct{}
	count int
	err   error
}

// start asks for the count that key names, and returns a function that waits for it. A request must
// not hold a database connection while it waits: read needs one too.
func (counts *editorCatSharedCounts) start(ctx context.Context, key string, read func(context.Context) (int, error)) func() (int, error) {
	counts.mu.Lock()
	defer counts.mu.Unlock()
	run := &editorCatCountRun{done: make(chan struct{}), err: errEditorCatSharedCountStopped}
	if runs := counts.runs[key]; runs == nil {
		if counts.runs == nil {
			counts.runs = map[string]*editorCatCountRuns{}
		}
		counts.runs[key] = &editorCatCountRuns{}
		counts.read(ctx, key, run, read)
	} else if runs.next == nil {
		runs.next = run
	} else {
		run = runs.next
	}
	return func() (int, error) {
		select {
		case <-run.done:
			return run.count, run.err
		case <-ctx.Done():
			return 0, ctx.Err()
		}
	}
}

// read runs the count in the background, then the one that requests asked for meanwhile.
func (counts *editorCatSharedCounts) read(ctx context.Context, key string, run *editorCatCountRun, read func(context.Context) (int, error)) {
	task := background.Task{Name: "editor_cat_shared_count", Timeout: editorCatSharedCountTimeout}
	work := counts.work
	if work == nil {
		work = backgroundWork
	}
	work.Go(ctx, task, func(countCtx context.Context) {
		// Also after a panic, or those who wait and everyone who asks later would wait in vain.
		defer func() {
			close(run.done)
			counts.mu.Lock()
			defer counts.mu.Unlock()
			runs := counts.runs[key]
			next := runs.next
			if next == nil {
				delete(counts.runs, key)
				return
			}
			runs.next = nil
			counts.read(ctx, key, next, read)
		}()
		run.count, run.err = read(countCtx)
	})
}
