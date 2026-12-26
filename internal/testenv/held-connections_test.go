package testenv_test

import (
	"context"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// failingTest keeps the failures that a pool reports at the end of a test.
type failingTest struct {
	testing.TB
	failures []any
	cleanups []func()
}

func (f *failingTest) Error(args ...any)   { f.failures = append(f.failures, args...) }
func (f *failingTest) Cleanup(done func()) { f.cleanups = append(f.cleanups, done) }

// failuresOf runs use with a pool, ends its test, and returns what the pool reported.
func failuresOf(t *testing.T, use func(ctx context.Context, pool *pgxpool.Pool)) []any {
	t.Helper()
	inner := &failingTest{TB: t}
	pool := testenv.NewPool(inner)
	use(t.Context(), pool)
	for _, done := range inner.cleanups {
		done()
	}
	return inner.failures
}

// synctag.InTx stands for the service: only connections that code outside tests takes count.
func inTx(ctx context.Context, t *testing.T, db synctag.Beginner, run func(pgx.Tx) error) {
	t.Helper()
	require.NoError(t, synctag.InTx(ctx, db, synctag.Tags{ActorKind: synctag.System}, run))
}

func nothing(pgx.Tx) error { return nil }

func TestPoolReportsASecondConnection(t *testing.T) {
	t.Run("asked for in an open transaction", func(t *testing.T) {
		failures := failuresOf(t, func(ctx context.Context, pool *pgxpool.Pool) {
			inTx(ctx, t, pool, func(pgx.Tx) error {
				for range 2 {
					inTx(ctx, t, pool, nothing)
				}
				return nil
			})
		})
		require.Len(t, failures, 1, "the same place is reported once")
		require.Contains(t, failures[0], "second database connection")
		require.Contains(t, failures[0], "synctag.InTx")
	})

	t.Run("not for a nested transaction, or one after the other", func(t *testing.T) {
		require.Empty(t, failuresOf(t, func(ctx context.Context, pool *pgxpool.Pool) {
			inTx(ctx, t, pool, func(tx pgx.Tx) error {
				inTx(ctx, t, tx, nothing)
				return nil
			})
			inTx(ctx, t, pool, nothing)
		}))
	})

	t.Run("not when the test itself holds the first", func(t *testing.T) {
		require.Empty(t, failuresOf(t, func(ctx context.Context, pool *pgxpool.Pool) {
			tx, err := pool.Begin(ctx)
			require.NoError(t, err)
			defer func() { _ = tx.Rollback(ctx) }()
			inTx(ctx, t, pool, nothing)
		}))
	})

	t.Run("not for requests at the same time", func(t *testing.T) {
		require.Empty(t, failuresOf(t, func(ctx context.Context, pool *pgxpool.Pool) {
			testenv.AtOnce(8, func(int) {
				if err := synctag.InTx(ctx, pool, synctag.Tags{ActorKind: synctag.System}, nothing); err != nil {
					t.Error(err)
				}
			})
		}))
	})
}
