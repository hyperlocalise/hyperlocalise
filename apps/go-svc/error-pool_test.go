package main

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// errorPool is a dictionaryPool whose QueryRow scan fails with a fixed error.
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
