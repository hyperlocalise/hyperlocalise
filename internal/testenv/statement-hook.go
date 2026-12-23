package testenv

import (
	"context"
	"os"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// statementHook runs a test's function once, just before a chosen statement is sent.
type statementHook struct {
	fragment string
	nth      int64
	seen     atomic.Int64
	run      func(*pgx.Conn)
}

// PoolWithHook opens a pool that calls hook once, just before it sends the nth statement (counted
// from 1) that contains fragment. The hook can break the connection with LoseConnection or
// LoseCommitReply, or do something else on another pool while the caller waits. The test fails if
// the pool never gets to that statement, because then nothing was tested.
func PoolWithHook(t testing.TB, fragment string, nth int, hook func(*pgx.Conn)) *pgxpool.Pool {
	t.Helper()
	config, err := pgxpool.ParseConfig(os.Getenv(EnvDatabaseURL))
	require.NoError(t, err)
	tracer := &statementHook{fragment: fragment, nth: int64(nth), run: hook}
	config.ConnConfig.Tracer = tracer
	pool, err := pgxpool.NewWithConfig(t.Context(), config)
	require.NoError(t, err)
	t.Cleanup(func() {
		pool.Close()
		if seen := tracer.seen.Load(); seen < tracer.nth {
			t.Errorf("the hook did not run: %d of %d statements with %q were sent", seen, nth, fragment)
		}
	})
	return pool
}

// LoseConnection is a hook that cuts the connection, so the statement never reaches PostgreSQL
// and the open transaction is rolled back.
func LoseConnection(conn *pgx.Conn) {
	_ = conn.PgConn().Conn().Close()
}

// LoseCommitReply is a hook for "commit". PostgreSQL commits, and then the connection is cut, so
// the caller gets an error for work that was saved.
func LoseCommitReply(conn *pgx.Conn) {
	_, _ = conn.PgConn().Exec(context.Background(), "commit").ReadAll()
	LoseConnection(conn)
}

// TraceQueryStart is pgx's tracer interface.
func (h *statementHook) TraceQueryStart(ctx context.Context, conn *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	if strings.Contains(data.SQL, h.fragment) && h.seen.Add(1) == h.nth {
		h.run(conn)
	}
	return ctx
}

// TraceQueryEnd is pgx's tracer interface.
func (h *statementHook) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}
