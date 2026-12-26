package dbtrace

import (
	"context"
	"errors"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

// errorPool is a Pool whose QueryRow scan fails with a fixed error.
type errorPool struct{ err error }

func (p errorPool) Query(context.Context, string, ...any) (pgx.Rows, error) {
	return nil, p.err
}

func (p errorPool) QueryRow(context.Context, string, ...any) pgx.Row {
	return errorRow(p)
}

func (p errorPool) Exec(context.Context, string, ...any) (pgconn.CommandTag, error) {
	return pgconn.CommandTag{}, p.err
}

func (p errorPool) Begin(context.Context) (pgx.Tx, error) {
	return nil, p.err
}

func (p errorPool) SendBatch(_ context.Context, batch *pgx.Batch) pgx.BatchResults {
	return pgx.FailedBatchResults(batch, p.err)
}

type errorRow struct{ err error }

func (r errorRow) Scan(...any) error { return r.err }

func TestTracedPoolAnnotatesQueryError(t *testing.T) {
	inner := errors.New("expected 3 arguments, got 4")
	var n int
	err := (tracedPool{inner: errorPool{err: inner}}).QueryRow(context.Background(), "select $1", 1).Scan(&n)
	var traced *Error
	require.ErrorAs(t, err, &traced)
	require.ErrorIs(t, err, inner)
	require.Contains(t, traced.Caller, "TestTracedPoolAnnotatesQueryError")
	require.Equal(t, "select $1", traced.SQL)
	require.Equal(t, 1, traced.ArgCount)
	require.Equal(t, 1, traced.Placeholders)
	require.Contains(t, err.Error(), "expected 3 arguments, got 4")
}

func TestTracedPoolLeavesNoRowsAlone(t *testing.T) {
	var n int
	err := (tracedPool{inner: errorPool{err: pgx.ErrNoRows}}).QueryRow(context.Background(), "select $1", 1).Scan(&n)
	require.ErrorIs(t, err, pgx.ErrNoRows)
	var traced *Error
	require.NotErrorAs(t, err, &traced)
}

func TestSQLPlaceholderCount(t *testing.T) {
	require.Equal(t, 0, sqlPlaceholderCount("select 1"))
	require.Equal(t, 3, sqlPlaceholderCount("where a=$1 and b=$2 and c=$3"))
	require.Equal(t, 4, sqlPlaceholderCount("where a=$1 and b=$1 and c=$4"))
	require.Equal(t, 0, sqlPlaceholderCount("select $$ not a placeholder $$"))
}

func TestShortFile(t *testing.T) {
	require.Equal(t, "editor-cat.go", shortFile("/src/apps/go-svc/editor-cat.go"))
	require.Equal(t, "contenteditor/editor-cat.go", shortFile("/src/internal/contenteditor/editor-cat.go"))
	require.Equal(t, "other.go", shortFile("/src/other.go"))
}

func TestTracedPoolAnnotatesTheQueryThatFailedInABatch(t *testing.T) {
	inner := errors.New("no such column")
	batch := &pgx.Batch{}
	batch.Queue("select 1").QueryRow(func(pgx.Row) error { return nil })
	batch.Queue("select $1", 2).QueryRow(func(pgx.Row) error { return inner })
	err := (tracedPool{inner: batchPool{}}).SendBatch(context.Background(), batch).Close()
	var traced *Error
	require.ErrorAs(t, err, &traced)
	require.ErrorIs(t, err, inner)
	require.Contains(t, traced.Caller, "TestTracedPoolAnnotatesTheQueryThatFailedInABatch")
	require.Equal(t, "select $1", traced.SQL)
	require.Equal(t, 1, traced.ArgCount)
}

func TestTracedPoolAnnotatesABatchThatWasNotSent(t *testing.T) {
	inner := errors.New("no connection")
	batch := &pgx.Batch{}
	batch.BeginTx(pgx.TxOptions{})
	results := (tracedPool{inner: errorPool{err: inner}}).SendBatch(context.Background(), batch)
	err := results.Close()
	var traced *Error
	require.ErrorAs(t, err, &traced)
	require.ErrorIs(t, err, inner)
	require.Contains(t, traced.Caller, "TestTracedPoolAnnotatesABatchThatWasNotSent")
	require.ErrorIs(t, results.Tx().Rollback(context.Background()), pgx.ErrTxClosed)
}

// batchPool answers a batch by calling its queries' callbacks, as pgx does.
type batchPool struct{ errorPool }

func (batchPool) SendBatch(_ context.Context, batch *pgx.Batch) pgx.BatchResults {
	return batchPoolResults{batch: batch}
}

type batchPoolResults struct {
	pgx.BatchResults
	batch *pgx.Batch
}

func (r batchPoolResults) QueryRow() pgx.Row { return nil }

func (r batchPoolResults) Close() error {
	for _, query := range r.batch.QueuedQueries {
		if err := query.Fn(r); err != nil {
			return err
		}
	}
	return nil
}
