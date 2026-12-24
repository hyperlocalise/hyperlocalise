package memoryusage

import (
	"context"
	"errors"
	"log/slog"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/background"
)

const (
	// FlushInterval is how long suggestions are usually counted in memory before one write.
	FlushInterval = time.Minute
	// writeTimeout limits that write.
	writeTimeout = 5 * time.Second
	// maxWaiting is how many entries wait at most. Past that, or when the database
	// refuses the write for long, new ones are not counted, so the service never runs out of memory.
	maxWaiting = 50_000
)

// Counter collects suggestions, so that a match lookup writes nothing itself. The first
// one starts a background task that writes them all together after the interval.
type Counter struct {
	group    *background.Group
	interval time.Duration
	stopOnce sync.Once
	stopped  chan struct{}

	mu     sync.Mutex
	counts map[string]int
	// seen holds what was shown since the last write: a person who gets the same match for the
	// same string again, for example after a refresh, does not count twice.
	seen    map[view]struct{}
	waiting bool
}

type view struct{ viewer, entryID string }

func NewCounter(group *background.Group, interval time.Duration) *Counter {
	return &Counter{
		group: group, interval: interval, stopped: make(chan struct{}),
		counts: map[string]int{}, seen: map[view]struct{}{},
	}
}

// Add counts entries suggested to a viewer: one person at one string.
func (c *Counter) Add(ctx context.Context, db DB, viewer string, entryIDs []string) {
	if len(entryIDs) == 0 {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	for _, id := range entryIDs {
		shown := view{viewer, id}
		if _, ok := c.seen[shown]; ok || len(c.seen) >= maxWaiting {
			continue
		}
		c.seen[shown] = struct{}{}
		c.counts[id]++
	}
	if c.waiting || len(c.counts) == 0 {
		return
	}
	c.waiting = true
	c.group.Go(ctx, background.Task{
		Name: "memory_usage_flush", Timeout: c.interval + writeTimeout,
		OnPanic: func(context.Context) { c.take() },
	}, func(ctx context.Context) {
		timer := time.NewTimer(c.interval)
		defer timer.Stop()
		select {
		case <-timer.C:
		case <-c.stopped:
		case <-ctx.Done():
		}
		c.flush(ctx, db)
	})
}

// take returns what was counted and starts again.
func (c *Counter) take() map[string]int {
	c.mu.Lock()
	defer c.mu.Unlock()
	counts := c.counts
	c.counts, c.seen, c.waiting = map[string]int{}, map[view]struct{}{}, false
	return counts
}

func (c *Counter) flush(ctx context.Context, db DB) {
	counts := c.take()
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), writeTimeout)
	defer cancel()
	err := Record(ctx, db, counts, time.Now().UTC())
	if err == nil {
		return
	}
	slog.WarnContext(ctx, "memory_usage_write_failed", "entries", len(counts), "error_code", errorCode(err))
	c.mu.Lock()
	defer c.mu.Unlock()
	// The next suggestion's write takes them along.
	for id, count := range counts {
		if _, ok := c.counts[id]; ok || len(c.counts) < maxWaiting {
			c.counts[id] += count
		}
	}
}

// Stop makes the waiting write happen now. Call it at shutdown, before waiting for background work.
func (c *Counter) Stop() { c.stopOnce.Do(func() { close(c.stopped) }) }

func errorCode(err error) string {
	if errors.Is(err, context.DeadlineExceeded) {
		return "timeout"
	}
	return "database_error"
}
