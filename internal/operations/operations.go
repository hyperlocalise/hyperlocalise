// Package operations is the one contract for actions that are too slow to answer in a request. A
// client starts one, gets its ID at once and polls it until it ends.
//
// Start adds a row to the operations table and sends its ID to a queue. A Worker, in
// apps/operations-lambda, does the work. The row is also the outbox: when its message is lost, or
// its worker dies, Sweep sends another one.
//
// Work runs once or more, but takes effect once. A handler calls Run.Succeed in the transaction
// that makes its change, so either both are saved or neither is, and only the latest try can do it.
// See docs/adr/2026-12-27-operations-design.md.
package operations

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Statuses of an operation. The last three are final.
const (
	StatusQueued    = "queued"
	StatusRunning   = "running"
	StatusSucceeded = "succeeded"
	StatusFailed    = "failed"
	StatusCancelled = "cancelled"
)

const (
	// sendTimeout keeps a queue that does not answer from holding up the request.
	sendTimeout = 5 * time.Second
	// resendAfter is how long a queued row waits for a worker before it gets another message. A
	// second message does no harm: the worker drops it once the row is no longer queued.
	resendAfter = 2 * time.Minute

	// maxIdempotencyKey matches the public API's jobs.
	maxIdempotencyKey = 255
)

// Errors of Start, Get and Cancel.
var (
	// ErrNotFound means that the workspace has no such operation.
	ErrNotFound = errors.New("operation not found")
	// ErrKeyReused means that the idempotency key belongs to another request.
	ErrKeyReused = errors.New("idempotency key already used with a different request")
	// ErrRepeated means that another request with the same idempotency key ended first.
	ErrRepeated = errors.New("operation already recorded")
)

// DB is a pool or a transaction.
type DB interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// Operation is one row, as clients may see it.
type Operation struct {
	ID              string
	OrganizationID  string
	ProjectID       string
	Type            string
	Status          string
	Result          json.RawMessage
	Failure         *Failure
	CreatedByUserID string
	CancelRequested bool
	CreatedAt       time.Time
	StartedAt       *time.Time
	CompletedAt     *time.Time
}

// Ended reports whether the status can no longer change.
func (o Operation) Ended() bool { return o.CompletedAt != nil }

// MarshalJSON writes the operation as every API returns it.
func (o Operation) MarshalJSON() ([]byte, error) {
	type failure struct {
		Code      string `json:"code"`
		Message   string `json:"message"`
		Retryable bool   `json:"retryable"`
	}
	body := struct {
		ID     string `json:"id"`
		Type   string `json:"type"`
		Status string `json:"status"`
		// Progress is null for work that cannot tell how far it is.
		Progress        any             `json:"progress"`
		Result          json.RawMessage `json:"result"`
		Error           *failure        `json:"error"`
		CancelRequested bool            `json:"cancelRequested"`
		CreatedAt       time.Time       `json:"createdAt"`
		StartedAt       *time.Time      `json:"startedAt"`
		CompletedAt     *time.Time      `json:"completedAt"`
	}{
		ID: o.ID, Type: o.Type, Status: o.Status, Result: o.Result, CancelRequested: o.CancelRequested,
		CreatedAt: o.CreatedAt, StartedAt: o.StartedAt, CompletedAt: o.CompletedAt,
	}
	if o.Failure != nil {
		body.Error = &failure{Code: o.Failure.Code, Message: o.Failure.Message, Retryable: o.Failure.Retryable}
	}
	return json.Marshal(body)
}

// Failure is why an operation ended without success, in words for the person who started it. A
// handler returns one for a problem that trying again by itself cannot solve.
type Failure struct {
	Code    string
	Message string
	// Retryable reports whether starting the operation again can help.
	Retryable bool
}

func (f *Failure) Error() string { return f.Code }

// StartInput describes a new operation.
type StartInput struct {
	OrganizationID string
	// ProjectID is the project it changes. Its readers may see the operation.
	ProjectID string
	Type      string
	// Params is what the type's handler needs. It is saved as JSON.
	Params          any
	CreatedByUserID string
	// IdempotencyKey makes a repeated request return the first one's operation. Empty for none.
	IdempotencyKey string
	// RequestHash tells a repeated request from another one with the same key.
	RequestHash string
}

// ValidIdempotencyKey reports whether key is 1 to 255 printable ASCII characters.
func ValidIdempotencyKey(key string) bool {
	if key == "" || len(key) > maxIdempotencyKey {
		return false
	}
	for _, char := range []byte(key) {
		if char < 0x20 || char > 0x7e {
			return false
		}
	}
	return true
}

const columns = `id::text, organization_id::text, coalesce(project_id, ''), type, status, result,
	error_code, coalesce(error_message, ''), coalesce(error_retryable, false),
	coalesce(created_by_user_id::text, ''), cancel_requested_at is not null, created_at, started_at, completed_at`

func scan(row pgx.Row, extra ...any) (Operation, error) {
	var o Operation
	var result []byte
	var code *string
	var failure Failure
	err := row.Scan(append([]any{
		&o.ID, &o.OrganizationID, &o.ProjectID, &o.Type, &o.Status, &result,
		&code, &failure.Message, &failure.Retryable,
		&o.CreatedByUserID, &o.CancelRequested, &o.CreatedAt, &o.StartedAt, &o.CompletedAt,
	}, extra...)...)
	if err != nil {
		return Operation{}, err
	}
	o.Result = result
	if code != nil {
		failure.Code = *code
		o.Failure = &failure
	}
	return o, nil
}

// Start saves an operation and asks a worker to do it. A request that repeats an idempotency key
// gets the earlier operation back, with replayed set.
func Start(ctx context.Context, db DB, queue Publisher, input StartInput) (operation Operation, replayed bool, err error) {
	operation, replayed, err = Save(ctx, db, input)
	if err == nil && !replayed {
		Send(ctx, queue, operation)
	}
	return operation, replayed, err
}

// Save is the first half of Start, for an operation that belongs to other changes in a transaction.
// Call Send when the transaction is committed: a worker cannot see the operation before.
func Save(ctx context.Context, db DB, input StartInput) (operation Operation, replayed bool, err error) {
	params, err := json.Marshal(input.Params)
	if err != nil {
		return Operation{}, false, fmt.Errorf("marshal operation params: %w", err)
	}
	operation, err = scan(db.QueryRow(ctx, `
		insert into operations (organization_id, project_id, type, params, created_by_user_id,
			idempotency_key, request_hash, send_after)
		values ($1, nullif($2, ''), $3, $4, nullif($5, '')::uuid, nullif($6, ''), nullif($7, ''),
			now() + make_interval(secs => $8))
		on conflict (organization_id, created_by_user_id, idempotency_key) where idempotency_key is not null
			do nothing
		returning `+columns,
		input.OrganizationID, input.ProjectID, input.Type, params, input.CreatedByUserID,
		input.IdempotencyKey, input.RequestHash, resendAfter.Seconds()))
	if errors.Is(err, pgx.ErrNoRows) {
		operation, err = FindRepeated(ctx, db, input)
		return operation, true, err
	}
	if err != nil {
		return Operation{}, false, fmt.Errorf("save operation: %w", err)
	}
	return operation, false, nil
}

// Send asks a worker to do a saved operation. When the queue cannot be reached the operation still
// starts, a little later, through Sweep.
func Send(ctx context.Context, queue Publisher, operation Operation) {
	sendCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), sendTimeout)
	defer cancel()
	if err := queue.Publish(sendCtx, operation.OrganizationID, operation.ID); err != nil {
		slog.WarnContext(ctx, "operation_send_failed", "operation_id", operation.ID, "error", err)
	}
}

// Record saves work that was done in the request as an operation that has succeeded, in tx, the
// transaction of that work. A repeated request then finds it by its idempotency key. When another
// request recorded the key first, it returns ErrRepeated and tx must be rolled back.
func Record(ctx context.Context, tx DB, input StartInput, result any) error {
	params, err := json.Marshal(input.Params)
	if err != nil {
		return fmt.Errorf("marshal operation params: %w", err)
	}
	body, err := json.Marshal(result)
	if err != nil {
		return fmt.Errorf("marshal operation result: %w", err)
	}
	tag, err := tx.Exec(ctx, `
		insert into operations (organization_id, project_id, type, params, created_by_user_id,
			idempotency_key, request_hash, send_after, status, result, started_at, completed_at)
		values ($1, nullif($2, ''), $3, $4, nullif($5, '')::uuid, nullif($6, ''), nullif($7, ''),
			now(), 'succeeded', $8, now(), clock_timestamp())
		on conflict (organization_id, created_by_user_id, idempotency_key) where idempotency_key is not null
			do nothing`,
		input.OrganizationID, input.ProjectID, input.Type, params, input.CreatedByUserID,
		input.IdempotencyKey, input.RequestHash, body)
	if err != nil {
		return fmt.Errorf("record operation: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrRepeated
	}
	return nil
}

// FindRepeated returns the operation that an earlier request with input's idempotency key started.
// It returns ErrNotFound when there is none, and ErrKeyReused when that request was another one.
//
// Look here before checking whether a request can be done: the first one may have changed the
// answer.
func FindRepeated(ctx context.Context, db DB, input StartInput) (Operation, error) {
	if input.IdempotencyKey == "" {
		return Operation{}, ErrNotFound
	}
	var hash string
	operation, err := scan(db.QueryRow(ctx, `
		select `+columns+`, coalesce(request_hash, '')
		from operations
		where organization_id = $1 and created_by_user_id = $2 and idempotency_key = $3`,
		input.OrganizationID, input.CreatedByUserID, input.IdempotencyKey), &hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return Operation{}, ErrNotFound
	}
	if err != nil {
		return Operation{}, fmt.Errorf("find repeated operation: %w", err)
	}
	if hash != input.RequestHash || operation.Type != input.Type {
		return Operation{}, ErrKeyReused
	}
	return operation, nil
}

// Get reads an operation of the workspace. The caller checks that the person may see it.
func Get(ctx context.Context, db DB, organizationID, id string) (Operation, error) {
	if uuid.Validate(id) != nil {
		return Operation{}, ErrNotFound
	}
	operation, err := scan(db.QueryRow(ctx, `
		select `+columns+` from operations where organization_id = $1 and id = $2`, organizationID, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return Operation{}, ErrNotFound
	}
	if err != nil {
		return Operation{}, fmt.Errorf("read operation: %w", err)
	}
	return operation, nil
}

// Cancel ends a queued operation, and asks the worker of a running one to stop. The work may still
// finish first. An operation that has ended stays as it is.
func Cancel(ctx context.Context, db DB, organizationID, id string) (Operation, error) {
	if uuid.Validate(id) != nil {
		return Operation{}, ErrNotFound
	}
	operation, err := scan(db.QueryRow(ctx, `
		update operations
		set cancel_requested_at = coalesce(cancel_requested_at, now()),
			status = case when status = 'queued' then 'cancelled' else status end,
			completed_at = case when status = 'queued' then now() end
		where organization_id = $1 and id = $2 and status in ('queued', 'running')
		returning `+columns, organizationID, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return Get(ctx, db, organizationID, id)
	}
	if err != nil {
		return Operation{}, fmt.Errorf("cancel operation: %w", err)
	}
	return operation, nil
}
