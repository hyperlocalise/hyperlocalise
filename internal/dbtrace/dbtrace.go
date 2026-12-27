// Package dbtrace wraps a Postgres pool so a failed query names its call site and SQL.
package dbtrace

import (
	"context"
	"errors"
	"fmt"
	"path"
	"runtime"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const maxSQLLog = 1500

// Error attaches the query call site to a database failure. Argument values
// stay out of the error so logs do not include customer text.
type Error struct {
	Caller       string
	SQL          string
	ArgCount     int
	Placeholders int
	Err          error
}

func (e *Error) Error() string {
	if e == nil || e.Err == nil {
		return "database query failed"
	}
	if e.Caller == "" {
		return e.Err.Error()
	}
	return e.Caller + ": " + e.Err.Error()
}

func (e *Error) Unwrap() error { return e.Err }

// LogAttrs names the failed query on the request's log line.
func (e *Error) LogAttrs() []any {
	return []any{
		"db_caller", e.Caller,
		"db_sql", compactSQL(e.SQL),
		"db_arg_count", e.ArgCount,
		"db_placeholders", e.Placeholders,
	}
}

type dbQueryMeta struct {
	caller       string
	sql          string
	argCount     int
	placeholders int
}

func annotateDB(meta dbQueryMeta, err error) error {
	if err == nil || errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	var already *Error
	if errors.As(err, &already) {
		return err
	}
	return &Error{
		Caller:       meta.caller,
		SQL:          meta.sql,
		ArgCount:     meta.argCount,
		Placeholders: meta.placeholders,
		Err:          err,
	}
}

func dbCaller(skip int) string {
	pc, file, line, ok := runtime.Caller(skip)
	if !ok {
		return "unknown"
	}
	name := "unknown"
	if fn := runtime.FuncForPC(pc); fn != nil {
		name = fn.Name()
		if i := strings.LastIndex(name, "."); i >= 0 {
			name = name[i+1:]
		}
	}
	file = shortFile(file)
	return fmt.Sprintf("%s:%d %s", file, line, name)
}

// shortFile names a file inside its app or shared package.
func shortFile(file string) string {
	if i := strings.LastIndex(file, "/apps/"); i >= 0 {
		if _, inApp, ok := strings.Cut(file[i+len("/apps/"):], "/"); ok {
			return inApp
		}
	}
	if i := strings.LastIndex(file, "/internal/"); i >= 0 {
		return file[i+len("/internal/"):]
	}
	return path.Base(file)
}

func sqlPlaceholderCount(sql string) int {
	maxN := 0
	for i := 0; i < len(sql); i++ {
		if sql[i] != '$' || i+1 >= len(sql) || sql[i+1] < '0' || sql[i+1] > '9' {
			continue
		}
		n := 0
		for i++; i < len(sql) && sql[i] >= '0' && sql[i] <= '9'; i++ {
			n = n*10 + int(sql[i]-'0')
		}
		if n > maxN {
			maxN = n
		}
		i--
	}
	return maxN
}

func compactSQL(sql string) string {
	compact := strings.Join(strings.Fields(sql), " ")
	if len(compact) <= maxSQLLog {
		return compact
	}
	return compact[:maxSQLLog] + "…"
}

// tracedPool records which query failed. pgx's own "expected N arguments, got M"
// error does not include the SQL or the call site.
type tracedPool struct {
	inner Pool
}

// Pool is what a pgx pool or transaction offers for queries.
type Pool interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
	QueryRow(context.Context, string, ...any) pgx.Row
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
	Begin(context.Context) (pgx.Tx, error)
	SendBatch(context.Context, *pgx.Batch) pgx.BatchResults
}

// Wrap returns inner with every failed query annotated as an *Error.
func Wrap(inner Pool) Pool { return tracedPool{inner: inner} }

func (p tracedPool) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	meta := newDBQueryMeta(2, sql, len(args))
	rows, err := p.inner.Query(ctx, sql, args...)
	if err != nil {
		return nil, annotateDB(meta, err)
	}
	return tracedRows{Rows: rows, meta: meta}, nil
}

func (p tracedPool) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	return tracedRow{Row: p.inner.QueryRow(ctx, sql, args...), meta: newDBQueryMeta(2, sql, len(args))}
}

func (p tracedPool) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	meta := newDBQueryMeta(2, sql, len(args))
	tag, err := p.inner.Exec(ctx, sql, args...)
	return tag, annotateDB(meta, err)
}

func (p tracedPool) Begin(ctx context.Context) (pgx.Tx, error) {
	tx, err := p.inner.Begin(ctx)
	if err != nil {
		return nil, annotateDB(dbQueryMeta{caller: dbCaller(2), sql: "begin"}, err)
	}
	return tracedTx{Tx: tx}, nil
}

// SendBatch annotates the error of the query that failed. All of a batch's queries carry the call
// site of SendBatch.
func (p tracedPool) SendBatch(ctx context.Context, batch *pgx.Batch) pgx.BatchResults {
	return traceBatch(dbCaller(2), batch, func() pgx.BatchResults { return p.inner.SendBatch(ctx, batch) })
}

type tracedTx struct {
	pgx.Tx
}

func (t tracedTx) SendBatch(ctx context.Context, batch *pgx.Batch) pgx.BatchResults {
	return traceBatch(dbCaller(2), batch, func() pgx.BatchResults { return t.Tx.SendBatch(ctx, batch) })
}

func traceBatch(caller string, batch *pgx.Batch, send func() pgx.BatchResults) pgx.BatchResults {
	for _, query := range batch.QueuedQueries {
		if read := query.Fn; read != nil {
			meta := dbQueryMeta{caller: caller, sql: query.SQL, argCount: len(query.Arguments), placeholders: sqlPlaceholderCount(query.SQL)}
			query.Fn = func(results pgx.BatchResults) error { return annotateDB(meta, read(results)) }
		}
	}
	return tracedBatchResults{BatchResults: send(), caller: caller}
}

type tracedBatchResults struct {
	pgx.BatchResults
	caller string
}

// Close also reports a batch that failed before any query had an answer.
func (r tracedBatchResults) Close() error {
	return annotateDB(dbQueryMeta{caller: r.caller, sql: "batch"}, r.BatchResults.Close())
}

// Tx is the transaction that the batch began, or nil.
func (r tracedBatchResults) Tx() pgx.Tx {
	if tx := r.BatchResults.Tx(); tx != nil {
		return tracedTx{Tx: tx}
	}
	return nil
}

func (t tracedTx) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	meta := newDBQueryMeta(2, sql, len(args))
	rows, err := t.Tx.Query(ctx, sql, args...)
	if err != nil {
		return nil, annotateDB(meta, err)
	}
	return tracedRows{Rows: rows, meta: meta}, nil
}

func (t tracedTx) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	return tracedRow{Row: t.Tx.QueryRow(ctx, sql, args...), meta: newDBQueryMeta(2, sql, len(args))}
}

func (t tracedTx) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	meta := newDBQueryMeta(2, sql, len(args))
	tag, err := t.Tx.Exec(ctx, sql, args...)
	return tag, annotateDB(meta, err)
}

func (t tracedTx) Begin(ctx context.Context) (pgx.Tx, error) {
	tx, err := t.Tx.Begin(ctx)
	if err != nil {
		return nil, annotateDB(dbQueryMeta{caller: dbCaller(2), sql: "begin"}, err)
	}
	return tracedTx{Tx: tx}, nil
}

type tracedRow struct {
	pgx.Row
	meta dbQueryMeta
}

func (r tracedRow) Scan(dest ...any) error {
	return annotateDB(r.meta, r.Row.Scan(dest...))
}

type tracedRows struct {
	pgx.Rows
	meta dbQueryMeta
}

func (r tracedRows) Scan(dest ...any) error {
	return annotateDB(r.meta, r.Rows.Scan(dest...))
}

func (r tracedRows) Err() error {
	return annotateDB(r.meta, r.Rows.Err())
}

func newDBQueryMeta(skip int, sql string, argCount int) dbQueryMeta {
	return dbQueryMeta{
		caller:       dbCaller(skip + 1),
		sql:          sql,
		argCount:     argCount,
		placeholders: sqlPlaceholderCount(sql),
	}
}
