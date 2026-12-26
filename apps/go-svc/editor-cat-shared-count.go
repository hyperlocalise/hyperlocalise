package main

import (
	"context"
	"sync"
	"time"
)

// editorCatSharedCountTimeout ends a count that no request can end, because others may wait for it.
const editorCatSharedCountTimeout = 30 * time.Second

// editorCatSharedCounts lets people who open the same long list together wait for one count of it.
//
// A request never gets a count that started before it asked: what it saved just before could be
// missing. Those who ask while a count runs share the one after it.
type editorCatSharedCounts struct {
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
	run := &editorCatCountRun{done: make(chan struct{})}
	if runs := counts.runs[key]; runs == nil {
		if counts.runs == nil {
			counts.runs = map[string]*editorCatCountRuns{}
		}
		counts.runs[key] = &editorCatCountRuns{}
		go counts.read(context.WithoutCancel(ctx), key, run, read)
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

func (counts *editorCatSharedCounts) read(ctx context.Context, key string, run *editorCatCountRun, read func(context.Context) (int, error)) {
	for run != nil {
		readCtx, cancel := context.WithTimeout(ctx, editorCatSharedCountTimeout)
		run.count, run.err = read(readCtx)
		cancel()
		close(run.done)

		counts.mu.Lock()
		runs := counts.runs[key]
		run, runs.next = runs.next, nil
		if run == nil {
			delete(counts.runs, key)
		}
		counts.mu.Unlock()
	}
}
