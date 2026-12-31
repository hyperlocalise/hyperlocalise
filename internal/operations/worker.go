package operations

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// MaxAttempts is how often a worker starts an operation before it gives up.
	MaxAttempts = 3

	// A running worker renews its lease every beatInterval, and hears then that it should stop. A
	// lease outlives a few beats that fail.
	beatInterval = 5 * time.Second
	lease        = time.Minute
	beatTimeout  = 10 * time.Second
	saveTimeout  = 10 * time.Second

	// queuedTooLong ends an operation that no worker took. By then the person has moved on, and
	// must not be surprised by a merge.
	queuedTooLong = 2 * time.Hour
	keepFor       = 30 * 24 * time.Hour
	sweepBatch    = 500
)

// Codes of failures that any operation can have.
const (
	CodeInternal = "internal_error"
	CodeTimeout  = "timeout"
)

// Reasons why a handler's context ended.
var (
	errCancelled = errors.New("operation cancelled")
	// errLost means that another try took over, or that the operation was removed.
	errLost = errors.New("operation lost")
	errTime = errors.New("operation out of time")
	// errExpired means that no worker started the operation in time.
	errExpired = errors.New("operation queued for too long")
)

// Run is one try of an operation.
type Run struct {
	Operation
	Params  json.RawMessage
	attempt int
}

// Succeed saves the result in tx, the transaction that makes the operation's change. When it
// returns an error, tx must be rolled back: another try has taken over, or the operation ended.
func (r *Run) Succeed(ctx context.Context, tx pgx.Tx, result any) error {
	body, err := json.Marshal(result)
	if err != nil {
		return fmt.Errorf("marshal operation result: %w", err)
	}
	// In a transaction now() is when it began, which can be minutes ago.
	tag, err := tx.Exec(ctx, `
		update operations
		set status = 'succeeded', result = $3, completed_at = clock_timestamp(), lease_expires_at = null
		where id = $1 and attempts = $2 and status = 'running'`, r.ID, r.attempt, body)
	if err != nil {
		return fmt.Errorf("save operation result: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return errLost
	}
	return nil
}

// Handler does the work of one type and calls run.Succeed. It returns a *Failure when trying again
// by itself cannot help; after any other error the operation is tried again.
type Handler func(ctx context.Context, run *Run) error

// Worker does operations.
type Worker struct {
	Pool     *pgxpool.Pool
	Handlers map[string]Handler
	// Reserve is what is left of the context's time to save how a try ended.
	Reserve time.Duration
	// Beat replaces beatInterval in tests.
	Beat time.Duration
}

// Outcome is how one message ended.
type Outcome struct {
	// Status is the operation's status now. Empty means that there was nothing to do.
	Status string
	// Code names the failure. It is safe to log.
	Code string
	// Err is what went wrong inside, for the logs.
	Err error
}

// Work makes one try of the operation. An error means that the database could not be used and that
// the message should come again.
func (w *Worker) Work(ctx context.Context, id string) (Outcome, error) {
	run, err := w.claim(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		// Its message may come before the sweep, after an outage.
		expired, err := w.expire(ctx, id)
		if err != nil || expired == 0 {
			return Outcome{}, err
		}
		return Outcome{Status: StatusFailed, Code: CodeInternal, Err: errExpired}, nil
	}
	if err != nil {
		return Outcome{}, fmt.Errorf("claim operation: %w", err)
	}
	servicelog.Identify(ctx, "organization_id", run.OrganizationID, "project_id", run.ProjectID, "user_id", run.CreatedByUserID)
	servicelog.NoteContext(ctx, "operation", run.Type, "attempt", run.attempt)

	workErr, cause := w.handle(ctx, run)
	outcome := settle(run, workErr, cause)
	saveCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), saveTimeout)
	defer cancel()
	return w.save(saveCtx, run, outcome)
}

func (w *Worker) claim(ctx context.Context, id string) (*Run, error) {
	run := &Run{}
	var params []byte
	var err error
	run.Operation, err = scan(w.Pool.QueryRow(ctx, `
		update operations
		set status = 'running', attempts = attempts + 1, started_at = coalesce(started_at, now()),
			lease_expires_at = now() + make_interval(secs => $2)
		where id = $1 and status = 'queued' and created_at >= now() - make_interval(secs => $3)
		returning `+columns+`, params, attempts`, id, lease.Seconds(), queuedTooLong.Seconds()), &params, &run.attempt)
	run.Params = params
	return run, err
}

// expire ends operations that were queued for too long: the one with this ID, or for an empty ID all
// that wait for a message.
func (w *Worker) expire(ctx context.Context, id string) (int, error) {
	tag, err := w.Pool.Exec(ctx, `
		update operations
		set status = 'failed', completed_at = now(), error_code = $1, error_message = $2, error_retryable = true
		where status = 'queued' and created_at < now() - make_interval(secs => $3)
			and (id = nullif($4, '')::uuid or ($4 = '' and send_after <= now()))`,
		internalFailure.Code, internalFailure.Message, queuedTooLong.Seconds(), id)
	if err != nil {
		return 0, fmt.Errorf("expire operations: %w", err)
	}
	return int(tag.RowsAffected()), nil
}

// handle runs the type's handler while a second goroutine keeps the lease. cause is why the
// handler was stopped, or nil.
func (w *Worker) handle(ctx context.Context, run *Run) (err, cause error) {
	handler, ok := w.Handlers[run.Type]
	if !ok {
		return fmt.Errorf("no handler for operation type %q", run.Type), nil
	}
	ctx, stop := context.WithCancelCause(ctx)
	defer stop(nil)
	if deadline, ok := ctx.Deadline(); ok {
		var cancel context.CancelFunc
		ctx, cancel = context.WithDeadlineCause(ctx, deadline.Add(-w.Reserve), errTime)
		defer cancel()
	}
	beating := make(chan struct{})
	go func() {
		defer close(beating)
		w.beat(ctx, run, stop)
	}()
	err = handler(ctx, run)
	cause = context.Cause(ctx)
	stop(nil)
	<-beating
	return err, cause
}

func (w *Worker) beat(ctx context.Context, run *Run, stop context.CancelCauseFunc) {
	interval := w.Beat
	if interval == 0 {
		interval = beatInterval
	}
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
		beatCtx, cancel := context.WithTimeout(ctx, beatTimeout)
		var cancelled bool
		err := w.Pool.QueryRow(beatCtx, `
			update operations set lease_expires_at = now() + make_interval(secs => $3)
			where id = $1 and attempts = $2 and status = 'running'
			returning cancel_requested_at is not null`, run.ID, run.attempt, lease.Seconds()).Scan(&cancelled)
		cancel()
		switch {
		case ctx.Err() != nil:
			return
		case errors.Is(err, pgx.ErrNoRows):
			stop(errLost)
			return
		case err != nil:
			slog.WarnContext(ctx, "operation_beat_failed", append([]any{"operation_id", run.ID}, servicelog.ErrorAttrs(err)...)...)
		case cancelled:
			stop(errCancelled)
			return
		}
	}
}

// settle decides what an ended try means for the operation.
func settle(run *Run, err, cause error) Outcome {
	var failure *Failure
	switch {
	case err == nil:
		return Outcome{Status: StatusSucceeded}
	case errors.As(err, &failure):
		return Outcome{Status: StatusFailed, Code: failure.Code, Err: failure}
	case errors.Is(cause, errCancelled):
		return Outcome{Status: StatusCancelled}
	case errors.Is(cause, errTime):
		// It would take as long the next time.
		return Outcome{Status: StatusFailed, Code: CodeTimeout, Err: &Failure{
			Code: CodeTimeout, Message: "This took too long and was stopped before it finished.",
		}}
	case run.attempt >= MaxAttempts:
		return Outcome{Status: StatusFailed, Code: CodeInternal, Err: err}
	default:
		return Outcome{Status: StatusQueued, Code: CodeInternal, Err: err}
	}
}

// internalFailure is what people read when the fault is ours. It does not say that nothing was
// changed: some types save their work in parts, each safe to repeat.
var internalFailure = &Failure{
	Code: CodeInternal, Message: "Something went wrong on our side before this finished. It is safe to try again.", Retryable: true,
}

// save writes the outcome, unless this try's transaction ended the operation already or another try
// has taken over. The row then says how it ended.
func (w *Worker) save(ctx context.Context, run *Run, outcome Outcome) (Outcome, error) {
	var err error
	tagged := int64(0)
	switch outcome.Status {
	case StatusSucceeded:
	case StatusQueued:
		// The person may have cancelled since the last beat. The message then finds nothing to do.
		tag, execErr := w.Pool.Exec(ctx, `
			update operations
			set status = case when cancel_requested_at is null then 'queued' else 'cancelled' end,
				completed_at = case when cancel_requested_at is not null then now() end,
				lease_expires_at = null, send_after = now() + make_interval(secs => $3)
			where id = $1 and attempts = $2 and status = 'running'`, run.ID, run.attempt, resendAfter.Seconds())
		tagged, err = tag.RowsAffected(), execErr
	default:
		var code, message *string
		var retryable *bool
		if outcome.Status == StatusFailed {
			failure := internalFailure
			var own *Failure
			if errors.As(outcome.Err, &own) {
				failure = own
			}
			code, message, retryable = &failure.Code, &failure.Message, &failure.Retryable
		}
		tag, execErr := w.Pool.Exec(ctx, `
			update operations
			set status = $3, error_code = $4, error_message = $5, error_retryable = $6,
				completed_at = now(), lease_expires_at = null
			where id = $1 and attempts = $2 and status = 'running'`,
			run.ID, run.attempt, outcome.Status, code, message, retryable)
		tagged, err = tag.RowsAffected(), execErr
	}
	if err != nil {
		return outcome, fmt.Errorf("save operation outcome: %w", err)
	}
	if tagged > 0 {
		return outcome, nil
	}
	var status string
	var attempts int
	err = w.Pool.QueryRow(ctx, `select status, attempts from operations where id = $1`, run.ID).Scan(&status, &attempts)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return Outcome{}, nil
	case err != nil:
		return outcome, fmt.Errorf("read operation outcome: %w", err)
	case attempts != run.attempt:
		return Outcome{}, nil
	case status == StatusRunning:
		// The handler returned nil without calling Succeed.
		missing := errors.New("handler did not save a result")
		return w.save(ctx, run, Outcome{Status: StatusFailed, Code: CodeInternal, Err: missing})
	case status == StatusSucceeded:
		// Also when only the reply to the commit was lost.
		return Outcome{Status: status}, nil
	default:
		return Outcome{Status: status, Code: outcome.Code, Err: outcome.Err}, nil
	}
}

// Swept counts what Sweep did.
type Swept struct {
	// Restarted and Failed are operations whose worker died.
	Restarted, Failed int
	// Expired were queued for too long.
	Expired int
	Resent  int
	Removed int
}

// Sweep looks after operations that no worker is looking after. It is safe to run at any time and
// more than once at the same time.
func (w *Worker) Sweep(ctx context.Context, queue Publisher) (Swept, error) {
	var swept Swept
	rows, err := w.Pool.Query(ctx, `
		update operations
		set status = case when cancel_requested_at is not null then 'cancelled' when attempts >= $1 then 'failed' else 'queued' end,
			completed_at = case when cancel_requested_at is not null or attempts >= $1 then now() end,
			error_code = case when cancel_requested_at is null and attempts >= $1 then $2 end,
			error_message = case when cancel_requested_at is null and attempts >= $1 then $3 end,
			error_retryable = case when cancel_requested_at is null and attempts >= $1 then true end,
			lease_expires_at = null, send_after = now()
		where status = 'running' and lease_expires_at < now()
		returning status`, MaxAttempts, internalFailure.Code, internalFailure.Message)
	if err != nil {
		return swept, fmt.Errorf("end dead operations: %w", err)
	}
	statuses, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return swept, fmt.Errorf("end dead operations: %w", err)
	}
	for _, status := range statuses {
		switch status {
		case StatusQueued:
			swept.Restarted++
		case StatusFailed:
			swept.Failed++
		}
	}

	if swept.Expired, err = w.expire(ctx, ""); err != nil {
		return swept, err
	}

	if err := w.resend(ctx, queue, &swept); err != nil {
		return swept, err
	}

	tag, err := w.Pool.Exec(ctx, `
		delete from operations where id in (
			select id from operations where completed_at < now() - make_interval(secs => $1) limit $2
		)`, keepFor.Seconds(), sweepBatch)
	if err != nil {
		return swept, fmt.Errorf("remove old operations: %w", err)
	}
	swept.Removed = int(tag.RowsAffected())
	return swept, nil
}

func (w *Worker) resend(ctx context.Context, queue Publisher, swept *Swept) error {
	rows, err := w.Pool.Query(ctx, `
		update operations set send_after = now() + make_interval(secs => $1)
		where id in (
			select id from operations where status = 'queued' and send_after <= now()
			order by send_after limit $2 for update skip locked
		)
		returning id::text, organization_id::text`, resendAfter.Seconds(), sweepBatch)
	if err != nil {
		return fmt.Errorf("find waiting operations: %w", err)
	}
	type waiting struct{ ID, OrganizationID string }
	found, err := pgx.CollectRows(rows, pgx.RowToStructByPos[waiting])
	if err != nil {
		return fmt.Errorf("find waiting operations: %w", err)
	}
	for _, operation := range found {
		if err := queue.Publish(ctx, operation.OrganizationID, operation.ID); err != nil {
			// The next sweep sends it.
			return fmt.Errorf("send operation: %w", err)
		}
		swept.Resent++
	}
	return nil
}
