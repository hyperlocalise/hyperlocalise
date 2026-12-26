package testenv

import (
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

func TestStatementsCountsQueriesBatchesAndTransactions(t *testing.T) {
	Require(t)
	pool, statements := PoolWithConnections(t, 1)
	ctx := t.Context()

	got := statements.During(func() {
		tx, err := pool.Begin(ctx)
		require.NoError(t, err)
		_, err = tx.Exec(ctx, `select $1::int`, 1)
		require.NoError(t, err)
		batch := &pgx.Batch{}
		for range 3 {
			batch.Queue(`select $1::int`, 1)
		}
		require.NoError(t, tx.SendBatch(ctx, batch).Close())
		require.NoError(t, tx.Commit(ctx))
	})
	require.Equal(t, StatementCount{Sent: 6, RoundTrips: 4}, got, "BEGIN, a query, a batch of three, COMMIT")
	require.Equal(t, StatementCount{}, statements.During(func() {}))
}
