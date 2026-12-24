package testenv

import (
	"context"
	"fmt"
	"os"
	"runtime"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// heldConnections finds code that asks its pool for a second connection while it holds one, in
// an open transaction or in rows that it is still reading. Each service task has only a few
// connections, so when enough requests do that at once, all of them wait for each other until
// they time out. Here one request is enough to see it, whatever the size of the pool.
//
// A connection counts as held by the goroutine that took it, so work that a caller hands to
// other goroutines and waits for is not seen. A test may hold a transaction of its own and call
// the service, so only connections taken by code outside tests count.
type heldConnections struct {
	// off leaves benchmarks alone, so that they measure only the service.
	off    bool
	mu     sync.Mutex
	held   map[*pgx.Conn]heldConnection
	second []string
}

type heldConnection struct {
	goroutine string
	takenAt   string
}

// NewPool opens a pool on the migrated database named by DATABASE_URL, closed at the end of the
// test. The test fails if the code it calls asks for a second connection while it holds one.
// Without DATABASE_URL it skips the test, so `go test` without Docker still runs the unit tests.
func NewPool(t testing.TB) *pgxpool.Pool {
	t.Helper()
	url := strings.TrimSpace(os.Getenv(EnvDatabaseURL))
	if url == "" {
		t.Skipf("set %s to run database tests", EnvDatabaseURL)
	}
	config, err := pgxpool.ParseConfig(url)
	require.NoError(t, err)
	return newWatchedPool(t, config, &heldConnections{off: isBenchmark(t)})
}

func isBenchmark(t testing.TB) bool {
	_, benchmark := t.(*testing.B)
	return benchmark
}

// watchedTracer is a pgx tracer with a heldConnections in it.
type watchedTracer interface {
	pgx.QueryTracer
	pgxpool.AcquireTracer
	pgxpool.ReleaseTracer
	report(t testing.TB)
}

func newWatchedPool(t testing.TB, config *pgxpool.Config, tracer watchedTracer) *pgxpool.Pool {
	t.Helper()
	config.ConnConfig.Tracer = tracer
	pool, err := pgxpool.NewWithConfig(t.Context(), config)
	require.NoError(t, err)
	t.Cleanup(func() {
		pool.Close()
		tracer.report(t)
	})
	return pool
}

// report fails the test for each second connection seen since the last report. Tests that run in
// parallel on one pool can report each other's; the stack in the message says where to look.
func (h *heldConnections) report(t testing.TB) {
	t.Helper()
	h.mu.Lock()
	second := h.second
	h.second = nil
	h.mu.Unlock()
	for _, message := range second {
		t.Error(message)
	}
}

// TraceAcquireStart is pgxpool's tracer interface.
func (h *heldConnections) TraceAcquireStart(ctx context.Context, _ *pgxpool.Pool, _ pgxpool.TraceAcquireStartData) context.Context {
	takenAt := h.serviceStack()
	if takenAt == "" {
		return ctx
	}
	goroutine := goroutineID()
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, held := range h.held {
		if held.goroutine == goroutine {
			message := fmt.Sprintf(secondConnectionMessage, held.takenAt, takenAt)
			if !slices.Contains(h.second, message) {
				h.second = append(h.second, message)
			}
			break
		}
	}
	return ctx
}

// TraceAcquireEnd is pgxpool's tracer interface.
func (h *heldConnections) TraceAcquireEnd(_ context.Context, _ *pgxpool.Pool, data pgxpool.TraceAcquireEndData) {
	if data.Err != nil || data.Conn == nil {
		return
	}
	takenAt := h.serviceStack()
	if takenAt == "" {
		return
	}
	goroutine := goroutineID()
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.held == nil {
		h.held = map[*pgx.Conn]heldConnection{}
	}
	h.held[data.Conn] = heldConnection{goroutine: goroutine, takenAt: takenAt}
}

// TraceRelease is pgxpool's tracer interface.
func (h *heldConnections) TraceRelease(_ *pgxpool.Pool, data pgxpool.TraceReleaseData) {
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(h.held, data.Conn)
}

// TraceQueryStart is pgx's tracer interface, which every tracer must have.
func (h *heldConnections) TraceQueryStart(ctx context.Context, _ *pgx.Conn, _ pgx.TraceQueryStartData) context.Context {
	return ctx
}

// TraceQueryEnd is pgx's tracer interface.
func (h *heldConnections) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

const secondConnectionMessage = `the service asked for a second database connection while it held one.
Requests at the same time can then wait for each other until they time out. Run the query on the
open transaction, or read and close the rows first.

held since:
%s
asked again:
%s`

const modulePath = "github.com/hyperlocalise/hyperlocalise/"

// serviceStack lists our own functions that led to this call, innermost first, up to the test.
// It is empty when the test itself, or a helper in this package, made the call.
func (h *heldConnections) serviceStack() string {
	if h.off {
		return ""
	}
	callers := make([]uintptr, 64)
	frames := runtime.CallersFrames(callers[:runtime.Callers(2, callers)])
	var stack strings.Builder
	for {
		frame, more := frames.Next()
		ours := strings.HasPrefix(frame.Function, modulePath)
		tests := strings.HasSuffix(frame.File, "_test.go") || strings.HasPrefix(frame.Function, modulePath+"internal/testenv.")
		switch {
		case strings.Contains(frame.Function, ".(*heldConnections)."):
		case ours && tests:
			return stack.String()
		case ours:
			fmt.Fprintf(&stack, "  %s\n    %s:%d\n", frame.Function, frame.File, frame.Line)
		}
		if !more {
			return stack.String()
		}
	}
}

// goroutineID returns the number of this goroutine. Go shows it only in a printed stack, which
// starts with "goroutine 12 [running]:".
func goroutineID() string {
	line := make([]byte, 64)
	line = line[:runtime.Stack(line, false)]
	return strings.Fields(string(line))[1]
}
