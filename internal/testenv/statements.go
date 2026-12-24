package testenv

import (
	"context"
	"os"
	"sync/atomic"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// Statements counts what a pool sends to PostgreSQL. A test compares the counts for a small and
// a large input, so one query per row fails the test on any machine, however fast it is.
type Statements struct {
	heldConnections
	sent       atomic.Int64
	roundTrips atomic.Int64
}

// StatementCount is what one call sent.
type StatementCount struct {
	// Sent is every statement, with each one inside a batch counted by itself. BEGIN and COMMIT count too.
	Sent int
	// RoundTrips counts a whole batch, or a whole COPY, as one.
	RoundTrips int
}

// During returns what the pool sent while run ran. Runs on one pool must not overlap.
func (s *Statements) During(run func()) StatementCount {
	sent, trips := s.sent.Load(), s.roundTrips.Load()
	run()
	return StatementCount{Sent: int(s.sent.Load() - sent), RoundTrips: int(s.roundTrips.Load() - trips)}
}

// PoolWithConnections opens a pool with exactly the given number of connections, and counts its
// statements. With the number a service has in production, requests that wait for each other's
// connection hang in the test as they would there. Like NewPool, it fails the test if the code
// it calls asks for a second connection while it holds one.
func PoolWithConnections(t testing.TB, connections int32) (*pgxpool.Pool, *Statements) {
	t.Helper()
	config, err := pgxpool.ParseConfig(os.Getenv(EnvDatabaseURL))
	require.NoError(t, err)
	config.MaxConns = connections
	statements := &Statements{heldConnections: heldConnections{off: isBenchmark(t)}}
	return newWatchedPool(t, config, statements), statements
}

// The methods below are pgx's tracer interfaces.

func (s *Statements) TraceQueryStart(ctx context.Context, _ *pgx.Conn, _ pgx.TraceQueryStartData) context.Context {
	s.sent.Add(1)
	s.roundTrips.Add(1)
	return ctx
}

func (s *Statements) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

func (s *Statements) TraceBatchStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceBatchStartData) context.Context {
	s.sent.Add(int64(data.Batch.Len()))
	s.roundTrips.Add(1)
	return ctx
}

func (s *Statements) TraceBatchQuery(context.Context, *pgx.Conn, pgx.TraceBatchQueryData) {}

func (s *Statements) TraceBatchEnd(context.Context, *pgx.Conn, pgx.TraceBatchEndData) {}

func (s *Statements) TraceCopyFromStart(ctx context.Context, _ *pgx.Conn, _ pgx.TraceCopyFromStartData) context.Context {
	s.sent.Add(1)
	s.roundTrips.Add(1)
	return ctx
}

func (s *Statements) TraceCopyFromEnd(context.Context, *pgx.Conn, pgx.TraceCopyFromEndData) {}
