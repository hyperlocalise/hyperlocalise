// Package usageoutbox delivers usage_outbox rows to the billing service.
//
// Delivery is at least once. That is safe because the billing service never records or charges an
// operation key twice. The service works on the same row while a call is open: it writes the
// charged amount and the final status together with the ledger line. So the worker never holds a
// row lock during a call, and only changes a row that is still pending.
package usageoutbox

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"time"

	"connectrpc.com/connect"
	billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"google.golang.org/protobuf/encoding/protojson"
)

const (
	batchSize = 20
	// senders is how many batches one process sends at the same time.
	senders = 4

	pollInterval = 5 * time.Second
	// outageInterval replaces pollInterval after a call fails, so an outage does not use up the
	// attempts of every waiting row.
	outageInterval = 30 * time.Second
	statsInterval  = time.Minute

	// sendTimeout must stay below minRetryDelay: a claimed row is protected from other workers
	// only until its retry is due.
	sendTimeout   = 25 * time.Second
	minRetryDelay = 40 * time.Second
	maxRetryDelay = 10 * time.Minute
	dbTimeout     = 10 * time.Second

	maxErrorLength = 500
)

// Statuses of a usage_outbox row. "unknown" rows are settled by reconciliation, never resent here.
const (
	statusPending = "pending"
	statusSent    = "sent"
	statusUnknown = "unknown"
	statusFailed  = "failed"
)

// Sender delivers records and returns one result for each, in order.
type Sender interface {
	Send(ctx context.Context, records []*billingv1.RecordRequest) ([]*billingv1.RecordResult, error)
}

// DB is the part of a pgx pool that the worker needs.
type DB interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

// Worker sends pending rows. Any number of processes can run one.
type Worker struct {
	db     DB
	sender Sender
}

// New returns a worker that reads rows from db and delivers them with sender.
func New(db DB, sender Sender) *Worker {
	return &Worker{db: db, sender: sender}
}

// Run sends rows until ctx ends, then finishes the batches it has started.
func (w *Worker) Run(ctx context.Context) {
	var group sync.WaitGroup
	for range senders {
		group.Go(func() { w.sendLoop(ctx) })
	}
	group.Go(func() { w.statsLoop(ctx) })
	group.Wait()
}

func (w *Worker) sendLoop(ctx context.Context) {
	for ctx.Err() == nil {
		sent, err := w.SendBatch(context.WithoutCancel(ctx))
		wait := pollInterval
		switch {
		case err != nil:
			slog.ErrorContext(ctx, "usage_outbox_send_failed", "rows", sent, "error", err)
			wait = outageInterval
		case sent == batchSize:
			continue
		}
		select {
		case <-ctx.Done():
		case <-time.After(wait):
		}
	}
}

func (w *Worker) statsLoop(ctx context.Context) {
	ticker := time.NewTicker(statsInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			w.logStats(ctx)
		}
	}
}

type row struct {
	ID           string
	OperationKey string
	Payload      []byte
	Attempts     int
}

type outcome struct {
	row    row
	status string
	err    string
}

// SendBatch claims the oldest rows that are due, sends them and saves what happened. It returns
// how many rows it claimed. An error means the database or the whole call failed; a refused record
// is not an error.
func (w *Worker) SendBatch(ctx context.Context) (int, error) {
	rows, err := w.claim(ctx)
	if err != nil {
		return 0, fmt.Errorf("claim usage: %w", err)
	}
	if len(rows) == 0 {
		return 0, nil
	}

	outcomes := make([]outcome, 0, len(rows))
	readable := make([]row, 0, len(rows))
	records := make([]*billingv1.RecordRequest, 0, len(rows))
	for _, r := range rows {
		record := &billingv1.RecordRequest{}
		if err := protojson.Unmarshal(r.Payload, record); err != nil {
			// Most likely a newer web app wrote a field this version does not know. The row waits
			// for the next deploy: ignoring the field could bill the wrong amount.
			slog.ErrorContext(ctx, "usage_outbox_record_unreadable",
				"operation_key", r.OperationKey, "attempts", r.Attempts, "error", err)
			outcomes = append(outcomes, outcome{row: r, status: statusPending, err: "the payload is not a RecordRequest: " + err.Error()})
			continue
		}
		if record.GetOperationKey() != r.OperationKey {
			outcomes = append(outcomes, outcome{row: r, status: statusFailed, err: "the payload has another operation key than the row"})
			continue
		}
		readable = append(readable, r)
		records = append(records, record)
	}

	sent, sendErr := w.send(ctx, readable, records)
	outcomes = append(outcomes, sent...)
	if err := w.settle(ctx, outcomes); err != nil {
		return len(rows), errors.Join(sendErr, fmt.Errorf("save usage outcomes: %w", err))
	}
	return len(rows), sendErr
}

// claim counts an attempt on each row it returns. Because updated_at moves too, no worker takes
// the row again until the retry delay for that attempt has passed, even if this process dies.
func (w *Worker) claim(ctx context.Context) ([]row, error) {
	ctx, cancel := context.WithTimeout(ctx, dbTimeout)
	defer cancel()
	rows, err := w.db.Query(ctx, `
		WITH due AS MATERIALIZED (
			SELECT id
			FROM usage_outbox
			WHERE status = 'pending'
			  AND (attempts = 0
			       OR updated_at <= now() - make_interval(secs => least($2 * 2 ^ least(attempts - 1, 20), $3)))
			ORDER BY created_at
			LIMIT $1
			FOR UPDATE SKIP LOCKED
		)
		UPDATE usage_outbox AS o
		SET attempts = o.attempts + 1, updated_at = now()
		FROM due
		WHERE o.id = due.id
		RETURNING o.id::text, o.operation_key, o.payload::text, o.attempts`,
		batchSize, minRetryDelay.Seconds(), maxRetryDelay.Seconds())
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(collected pgx.CollectableRow) (row, error) {
		var r row
		var payload string
		err := collected.Scan(&r.ID, &r.OperationKey, &payload, &r.Attempts)
		r.Payload = []byte(payload)
		return r, err
	})
}

// send delivers the records. The service answers INVALID_ARGUMENT for a whole call when it cannot
// take the batch, so each record is then sent on its own to find the one at fault.
func (w *Worker) send(ctx context.Context, rows []row, records []*billingv1.RecordRequest) ([]outcome, error) {
	if len(rows) == 0 {
		return nil, nil
	}
	ctx, cancel := context.WithTimeout(ctx, sendTimeout)
	defer cancel()

	outcomes, err := w.call(ctx, rows, records)
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		return outcomes, err
	}
	if len(rows) == 1 {
		// The record was refused, which is not a problem with the service.
		return outcomes, nil
	}
	outcomes = outcomes[:0]
	var failures []error
	for i := range rows {
		one, err := w.call(ctx, rows[i:i+1], records[i:i+1])
		outcomes = append(outcomes, one...)
		if err != nil && connect.CodeOf(err) != connect.CodeInvalidArgument {
			failures = append(failures, err)
		}
	}
	return outcomes, errors.Join(failures...)
}

// call makes one request. It always returns an outcome for each row.
func (w *Worker) call(ctx context.Context, rows []row, records []*billingv1.RecordRequest) ([]outcome, error) {
	results, err := w.sender.Send(ctx, records)
	if err == nil && len(results) != len(rows) {
		err = fmt.Errorf("the billing service returned %d results for %d records", len(results), len(rows))
	}
	outcomes := make([]outcome, len(rows))
	for i, r := range rows {
		switch {
		case err == nil:
			outcomes[i] = resultOutcome(r, results[i])
		case connect.CodeOf(err) == connect.CodeInvalidArgument:
			outcomes[i] = outcome{row: r, status: statusFailed, err: err.Error()}
		default:
			outcomes[i] = outcome{row: r, status: statusPending, err: err.Error()}
		}
	}
	return outcomes, err
}

func resultOutcome(r row, result *billingv1.RecordResult) outcome {
	if result.GetOperationKey() != r.OperationKey {
		return outcome{row: r, status: statusPending, err: "the billing service answered for another operation key"}
	}
	if refused := result.GetError(); refused != nil {
		status := statusFailed
		if refused.GetRetryable() {
			status = statusPending
		}
		return outcome{row: r, status: status, err: refused.GetMessage()}
	}
	switch result.GetStatus() {
	case billingv1.RecordStatus_RECORD_STATUS_RECORDED:
		return outcome{row: r, status: statusSent}
	case billingv1.RecordStatus_RECORD_STATUS_PENDING:
		// The service has the usage and settles it itself, so the row must not be sent again.
		return outcome{row: r, status: statusUnknown, err: "the billing service has not finished recording this"}
	default:
		return outcome{row: r, status: statusPending, err: "the billing service gave no status"}
	}
}

// settle saves the outcomes. It skips a row that the billing service has already settled, or that
// another worker has claimed since. It never touches amount_usd, which only the service knows.
func (w *Worker) settle(ctx context.Context, outcomes []outcome) error {
	ids := make([]string, len(outcomes))
	attempts := make([]int, len(outcomes))
	statuses := make([]string, len(outcomes))
	messages := make([]string, len(outcomes))
	for i, o := range outcomes {
		ids[i], attempts[i], statuses[i] = o.row.ID, o.row.Attempts, o.status
		messages[i] = cleanError(o.err)
		if o.status == statusFailed {
			slog.ErrorContext(ctx, "usage_outbox_record_refused",
				"operation_key", o.row.OperationKey, "attempts", o.row.Attempts, "error", messages[i])
		}
	}
	ctx, cancel := context.WithTimeout(ctx, dbTimeout)
	defer cancel()
	_, err := w.db.Exec(ctx, `
		UPDATE usage_outbox AS o
		SET status = s.status, last_error = nullif(s.message, ''), updated_at = now()
		FROM unnest($1::uuid[], $2::int[], $3::text[], $4::text[]) AS s(id, attempts, status, message)
		WHERE o.id = s.id AND o.attempts = s.attempts AND o.status = 'pending'`,
		ids, attempts, statuses, messages)
	return err
}

// cleanError makes a message safe to store: PostgreSQL refuses NUL and invalid UTF-8, and either
// would lose the outcomes of the whole batch.
func cleanError(message string) string {
	message = strings.ReplaceAll(message, "\x00", "")
	if len(message) > maxErrorLength {
		message = message[:maxErrorLength]
	}
	return strings.ToValidUTF8(message, "")
}

// Stats describes the rows that are not delivered.
type Stats struct {
	Pending  int64
	Retrying int64
	Unknown  int64
	Failed   int64
	// Lag is the age of the oldest pending row.
	Lag time.Duration
}

// ReadStats counts the undelivered rows of all workers.
func (w *Worker) ReadStats(ctx context.Context) (Stats, error) {
	ctx, cancel := context.WithTimeout(ctx, dbTimeout)
	defer cancel()
	var stats Stats
	var lagSeconds float64
	err := w.db.QueryRow(ctx, `
		SELECT count(*) FILTER (WHERE status = 'pending'),
		       count(*) FILTER (WHERE status = 'pending' AND last_error IS NOT NULL),
		       count(*) FILTER (WHERE status = 'unknown'),
		       count(*) FILTER (WHERE status = 'failed'),
		       coalesce(extract(epoch FROM now() - min(created_at) FILTER (WHERE status = 'pending')), 0)::float8
		FROM usage_outbox
		WHERE status IN ('pending', 'unknown', 'failed')`,
	).Scan(&stats.Pending, &stats.Retrying, &stats.Unknown, &stats.Failed, &lagSeconds)
	stats.Lag = time.Duration(lagSeconds * float64(time.Second))
	return stats, err
}

// logStats writes the counts as one log line, which Datadog turns into metrics. Every process logs
// the same counts for the whole table, so take the maximum and not the sum.
func (w *Worker) logStats(ctx context.Context) {
	stats, err := w.ReadStats(ctx)
	if err != nil {
		if ctx.Err() == nil {
			slog.WarnContext(ctx, "usage_outbox_stats_failed", "error", err)
		}
		return
	}
	slog.InfoContext(ctx, "usage_outbox_stats",
		"pending", stats.Pending,
		"retrying", stats.Retrying,
		"unknown", stats.Unknown,
		"failed", stats.Failed,
		"lag_seconds", int64(stats.Lag.Seconds()))
}
