package harmoniagateway

import (
	"context"
	"math/rand/v2"
	"time"
)

const (
	drainTick = 250 * time.Millisecond
	// drainMinimumBatch is the fewest connections closed per tick, so a quiet node stops fast.
	drainMinimumBatch = 25
	drainLogInterval  = 5 * time.Second
)

// Drain moves every client to another node. It refuses new connections and requests, answers
// waiting pulls, and closes the open connections in random order spread over spread, so the other
// nodes are not hit by all of them at once. A connection finishes the push it is applying, and
// its client gets the result, before it closes with "going away". When ctx ends, the connections
// still open are cut; their clients resend what was not acknowledged. The feed and the database
// must keep running until Drain returns.
func (g *Gateway) Drain(ctx context.Context, spread time.Duration) {
	started := time.Now()
	g.mu.Lock()
	if !g.closing {
		g.closing = true
		close(g.draining)
	}
	open := make([]*connection, 0, len(g.connections))
	for c := range g.connections {
		open = append(open, c)
	}
	requests := g.requests
	g.mu.Unlock()
	g.log.InfoContext(ctx, "harmonia_drain_started", "connections", len(open), "requests", requests,
		"spread_ms", spread.Milliseconds())

	rand.Shuffle(len(open), func(i, j int) { open[i], open[j] = open[j], open[i] })
	batch := max(drainMinimumBatch, int(int64(len(open))*int64(drainTick)/max(int64(spread), int64(drainTick)))+1)
	next := 0
	closeBatch := func() {
		for end := min(next+batch, len(open)); next < end; next++ {
			go open[next].drain(ctx)
		}
	}
	closeBatch()

	tick := time.NewTicker(drainTick)
	defer tick.Stop()
	lastLogged := started
	forced := 0
	for {
		stats := g.Stats()
		if stats.Connections == 0 && stats.Requests == 0 {
			break
		}
		if time.Since(lastLogged) >= drainLogInterval {
			lastLogged = time.Now()
			g.log.InfoContext(ctx, "harmonia_drain_progress", "connections", stats.Connections,
				"requests", stats.Requests, "duration_ms", time.Since(started).Milliseconds())
		}
		select {
		case <-tick.C:
			closeBatch()
			continue
		case <-ctx.Done():
		}
		for _, c := range open {
			select {
			case <-c.done:
			default:
				forced++
				c.cut()
			}
		}
		break
	}
	g.stopPresenceWatch()
	took := time.Since(started)
	g.cfg.Metrics.Histogram("harmonia.drain.duration", took.Seconds())
	g.log.InfoContext(ctx, "harmonia_drain_finished", "duration_ms", took.Milliseconds(),
		"connections", len(open), "forced", forced, "requests_left", g.Stats().Requests)
}

func (g *Gateway) stopPresenceWatch() {
	if g.watchCancel != nil {
		g.watchCancel()
	}
}

// drain closes the connection once its running push is answered. Later pushes are not applied;
// the client sends them again to the next node.
func (c *connection) drain(ctx context.Context) {
	c.pushMu.Lock()
	c.stopPushes = true
	c.pushMu.Unlock()
	c.mu.Lock()
	writing := c.writing
	c.mu.Unlock()
	closing := closeRequest{code: closeGoingAway, reason: "server restarting", cause: causeDraining}
	if !writing {
		c.closeWith(closing)
		return
	}
	select {
	case c.out <- frame{close: &closing}:
		c.closeQueued.Store(true)
	case <-c.ctx.Done():
	case <-ctx.Done():
	}
}

// cut drops the socket without a closing handshake.
func (c *connection) cut() {
	c.closeOnce.Do(func() {
		c.recordClose(closeRequest{code: closeGoingAway, reason: "server restarting", cause: causeDraining})
	})
	c.mu.Lock()
	ws := c.ws
	c.mu.Unlock()
	if ws != nil {
		_ = ws.CloseNow()
	}
	c.cancel()
}
