package main

import (
	"context"
	"errors"
	"fmt"
	"sync"

	"github.com/hyperlocalise/hyperlocalise/internal/background"
)

// sharedReadTimeout stops a shared read that no client can still be waiting for.
const sharedReadTimeout = writeTimeout

// errSharedReadStopped is what the requests that wait for a read get when it panicked.
var errSharedReadStopped = errors.New("the shared read stopped before it finished")

// sharedReads lets requests that ask for the same slow number at the same time wait for one query
// instead of each running it. Counting a large project's strings takes every core of the database
// for a moment, so 32 clients that each did it waited for each other until the write timeout.
//
// A request never gets a number that was read before it asked: a read that is already running may
// miss what the client has just written, so later requests wait for the next one. A nil value
// shares nothing.
type sharedReads struct {
	mu sync.Mutex
	// waiting holds, for each key with a read running, the read that follows it, or nil when no
	// request has asked since.
	waiting map[string]*sharedResult
}

type sharedResult struct {
	done  chan struct{}
	read  func() (any, error)
	value any
	err   error
}

func newSharedReads() *sharedReads { return &sharedReads{waiting: map[string]*sharedResult{}} }

// sharedRead returns what read returns. Requests with the same query and arguments share a read, so
// its result must depend on nothing else, and callers must not change it.
func sharedRead[T any](ctx context.Context, reads *sharedReads, query string, args []any, read func(context.Context) (T, error)) (T, error) {
	if reads == nil {
		return read(ctx)
	}
	result := reads.join(fmt.Sprintf("%s\n%#v", query, args), func() (value any, err error) {
		// Here and not in run, so that after a panic run still answers those who wait and goes on.
		defer background.Recover(ctx, "public_api_shared_read")
		err = errSharedReadStopped
		// The first request may leave while others still wait.
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), sharedReadTimeout)
		defer cancel()
		return read(ctx)
	})
	var none T
	select {
	case <-ctx.Done():
		return none, ctx.Err()
	case <-result.done:
	}
	if result.err != nil {
		return none, result.err
	}
	return result.value.(T), nil
}

func (s *sharedReads) join(key string, read func() (any, error)) *sharedResult {
	s.mu.Lock()
	defer s.mu.Unlock()
	next, running := s.waiting[key]
	if next != nil {
		return next
	}
	result := &sharedResult{done: make(chan struct{}), read: read}
	if running {
		s.waiting[key] = result
		return result
	}
	s.waiting[key] = nil
	go s.run(key, result)
	return result
}

// run does the read, then the ones that requests asked for meanwhile. The reads recover from their
// own panics.
func (s *sharedReads) run(key string, result *sharedResult) {
	for result != nil {
		result.value, result.err = result.read()
		close(result.done)
		s.mu.Lock()
		result = s.waiting[key]
		if result == nil {
			delete(s.waiting, key)
		} else {
			s.waiting[key] = nil
		}
		s.mu.Unlock()
	}
}
