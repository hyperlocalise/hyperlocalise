// Package joblifecycle moves a file translation job through its life for the Lambdas that run it:
// claim it for a run, record its progress events, its generation provenance and context snapshot,
// complete or fail it (with Reports and billing), queue a follow-up job for the locales that
// failed, and tell whether it was cancelled.
//
// It ports the web app's file translation workflow steps: claimTranslationJobStep and
// failTranslationJobStep (src/lib/translation/jobs.ts), completeFileTranslationJobStep
// (src/workflows/steps/translation-job.ts), the job events writer
// (src/lib/job-events/job-events-writer.ts), recordJobGenerationProvenance, the context snapshot of
// assembleFileTranslationContextStep (src/workflows/file-translation-job.ts), the follow-up job
// (src/workflows/steps/file-translation-follow-up.ts and createFileTranslationJob) and billing
// (completeAndTrackBillableUsage in src/lib/billing/usage-control.ts). Rows, events and statuses
// are the ones the web app writes. Keep them in step.
package joblifecycle

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// DB runs statements: a pool or a transaction.
type DB interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
	QueryRow(context.Context, string, ...any) pgx.Row
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
}

// Pool is a DB that can start a transaction, such as *pgxpool.Pool.
type Pool interface {
	DB
	Begin(context.Context) (pgx.Tx, error)
}

// ActivityEvent is an activity log event about a job, as the web app's job-automation-events.ts
// sends it.
type ActivityEvent struct {
	EventType         string
	OrganizationID    string
	ActorKind         string
	ActorUserID       *string
	ActorCredentialID *string
	TargetID          string
	TargetKind        string
	Payload           map[string]any
}

// ActivityPublisher sends activity log events, for example to the activity log SQS queue.
type ActivityPublisher interface {
	PublishActivity(context.Context, ActivityEvent) error
}

// Store is what the lifecycle needs from its surroundings.
type Store struct {
	Pool Pool
	// Autumn tracks usage and checks AI features. Nil, or without a key, leaves usage
	// tracking_pending and refuses AI features, as the web app does without AUTUMN_API_KEY.
	Autumn *autumn.Client
	// Activity sends activity log events. Nil skips them.
	Activity ActivityPublisher
	// Logger gets warnings about best-effort writes. Nil uses slog.Default.
	Logger *slog.Logger
	// Now is the clock. Nil uses time.Now.
	Now func() time.Time
}

func (s *Store) logger() *slog.Logger {
	if s.Logger != nil {
		return s.Logger
	}
	return slog.Default()
}

func (s *Store) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

// ErrNotOwned means the job is not held by the workflow run that tried to write it.
var ErrNotOwned = errors.New("translation job is not owned by this workflow run")

// ErrJobNotFound means no translation job has this ID in this project.
var ErrJobNotFound = errors.New("translation job not found")

// StoredJob is a translation job as the web app's TranslationJobRepository.getStored reads it.
type StoredJob struct {
	ID             string
	OrganizationID string
	ProjectID      string
	// Type is translation_job_details.type: string, file or keys.
	Type           string
	Status         string
	InputPayload   json.RawMessage
	OutcomeKind    *string
	OutcomePayload json.RawMessage
	LastError      *string
	WorkflowRunID  *string
	CompletedAt    *time.Time
}

// GetStored reads a translation job of a project, or returns ErrJobNotFound.
func GetStored(ctx context.Context, db DB, jobID, projectID string) (StoredJob, error) {
	var job StoredJob
	var projectIDColumn *string
	err := db.QueryRow(ctx, `
        select j.id, j.organization_id::text, j.project_id, d.type::text, j.status::text, j.input_payload,
            d.outcome_kind::text, j.outcome_payload, j.last_error, j.workflow_run_id, j.completed_at
        from jobs j
        join translation_job_details d on d.job_id = j.id
        where j.kind = 'translation' and j.id = $1 and j.project_id = $2`, jobID, projectID).Scan(
		&job.ID, &job.OrganizationID, &projectIDColumn, &job.Type, &job.Status, &job.InputPayload,
		&job.OutcomeKind, &job.OutcomePayload, &job.LastError, &job.WorkflowRunID, &job.CompletedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return StoredJob{}, fmt.Errorf("%w: %s in project %s", ErrJobNotFound, jobID, projectID)
	}
	if err != nil {
		return StoredJob{}, fmt.Errorf("read translation job: %w", err)
	}
	job.ProjectID = projectID
	if projectIDColumn != nil {
		job.ProjectID = *projectIDColumn
	}
	return job, nil
}

// inTx runs fn in a transaction of the store's pool, committing when it returns nil.
func (s *Store) inTx(ctx context.Context, fn func(pgx.Tx) error) error {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := fn(tx); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit: %w", err)
	}
	return nil
}

func encodeJSON(value any) (string, error) {
	encoded, err := json.Marshal(value)
	if err != nil {
		return "", fmt.Errorf("encode json: %w", err)
	}
	return string(encoded), nil
}
