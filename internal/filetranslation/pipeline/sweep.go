package pipeline

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// DB is what the pipeline's queries need: a pool or a transaction.
type DB interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// Sweep limits. A chunk's message gets 3 receives at most 12 minutes apart before the queue gives up,
// so a queued chunk last picked up, or sent and never picked up, ResendChunkAfter ago has lost
// its message.
const (
	ResendChunkAfter  = 40 * time.Minute
	StallAfter        = 90 * time.Minute
	ResendFinishAfter = 40 * time.Minute
	FailFinishAfter   = 3 * time.Hour
	// Prepare gets two 15-minute tries, 90 minutes apart (the queue's visibility timeout).
	FailPrepareAfter = 2 * time.Hour
	sweepBatch       = 500
)

// RequestFinish marks a translating run as ready to finish. Call it in the same transaction as
// the work that completed the run, then send the finish message; the sweeper sends it again if
// that send is lost. Reports whether this call made the request.
func RequestFinish(ctx context.Context, tx DB, jobID, runID string) (bool, error) {
	tag, err := tx.Exec(ctx, `
update file_translation_runs
set status = 'finishing', finish_requested_at = now(), finish_started_at = coalesce(finish_started_at, now()), updated_at = now()
where job_id = $1 and workflow_run_id = $2 and status = 'translating'`, jobID, runID)
	if err != nil {
		return false, fmt.Errorf("request finish: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// RunRef names a run and its workspace.
type RunRef struct {
	JobID          string
	RunID          string
	OrganizationID string
}

// ChunkRef names a chunk to send again.
type ChunkRef struct {
	RunRef
	ChunkID string
}

// ChunksToResend claims the queued chunks of translating runs that have no message left: never
// sent (the sender stopped between saving and sending), sent but never picked up for longer than
// the queue's retries take (the send failed after the chunk was stamped, or the message went to
// the dead-letter queue before a Lambda recorded it), or last picked up longer ago than that. A
// chunk sent recently and not yet picked up is waiting in the queue, so it is left alone. Claimed
// chunks are stamped as sent now; the chunk Lambda tolerates the duplicate message a slow queue
// may then get.
func ChunksToResend(ctx context.Context, db DB) ([]ChunkRef, error) {
	rows, err := db.Query(ctx, `
update file_translation_chunks c
set sent_at = now(), received_at = null
from file_translation_runs r
where r.job_id = c.job_id
  and c.id in (
    select c2.id from file_translation_chunks c2
    join file_translation_runs r2 on r2.job_id = c2.job_id and r2.status = 'translating'
    where c2.status = 'queued'
      and (
        c2.sent_at is null
        or (c2.received_at is null and c2.sent_at < now() - $1::interval)
        or c2.received_at < now() - $1::interval
      )
    limit $2
    for update of c2 skip locked
  )
returning c.job_id, r.workflow_run_id, r.organization_id::text, c.id::text`,
		interval(ResendChunkAfter), sweepBatch)
	if err != nil {
		return nil, fmt.Errorf("claim chunks to resend: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (ChunkRef, error) {
		var ref ChunkRef
		err := row.Scan(&ref.JobID, &ref.RunID, &ref.OrganizationID, &ref.ChunkID)
		return ref, err
	})
}

// MarkChunkReceived records that a Lambda picked a chunk up, for ChunksToResend.
func MarkChunkReceived(ctx context.Context, db DB, chunkID string) error {
	_, err := db.Exec(ctx, `update file_translation_chunks set received_at = now() where id = $1::uuid`, chunkID)
	if err != nil {
		return fmt.Errorf("mark chunk received: %w", err)
	}
	return nil
}

// MarkChunksSent records that chunks' messages were sent.
func MarkChunksSent(ctx context.Context, db DB, chunkIDs []string) error {
	_, err := db.Exec(ctx, `update file_translation_chunks set sent_at = now() where id = any($1::uuid[])`, chunkIDs)
	if err != nil {
		return fmt.Errorf("mark chunks sent: %w", err)
	}
	return nil
}

// StalledRuns moves translating runs that settled nothing for StallAfter to finishing: whatever
// is still pending then fails at finish. Returns the runs to send a finish message for.
func StalledRuns(ctx context.Context, db DB) ([]RunRef, error) {
	return runRefs(ctx, db, `
update file_translation_runs
set status = 'finishing', finish_requested_at = now(), finish_started_at = coalesce(finish_started_at, now()), updated_at = now()
where job_id in (
  select job_id from file_translation_runs
  where status = 'translating' and last_progress_at < now() - $1::interval
  limit $2
  for update skip locked
)
returning job_id, workflow_run_id, organization_id::text`, interval(StallAfter), sweepBatch)
}

// FinishesToResend returns finishing runs whose finish message was asked for ResendFinishAfter
// ago without the run finishing, and stamps them as asked again now.
func FinishesToResend(ctx context.Context, db DB) ([]RunRef, error) {
	return runRefs(ctx, db, `
update file_translation_runs
set finish_requested_at = now(), updated_at = now()
where job_id in (
  select job_id from file_translation_runs
  where status = 'finishing' and finish_requested_at < now() - $1::interval
    and finish_started_at > now() - $3::interval
  limit $2
  for update skip locked
)
returning job_id, workflow_run_id, organization_id::text`,
		interval(ResendFinishAfter), sweepBatch, interval(FailFinishAfter))
}

// RunsToFail returns runs that can no longer end on their own: still preparing after
// FailPrepareAfter, or still finishing FailFinishAfter after finishing started. The caller fails
// their jobs.
func RunsToFail(ctx context.Context, db DB) ([]RunRef, error) {
	return runRefs(ctx, db, `
select job_id, workflow_run_id, organization_id::text
from file_translation_runs
where (status = 'preparing' and updated_at < now() - $1::interval)
   or (status = 'finishing' and finish_started_at < now() - $2::interval)
limit $3`, interval(FailPrepareAfter), interval(FailFinishAfter), sweepBatch)
}

// CloseAbandonedRuns sets runs to cancelled when their job no longer belongs to them: cancelled,
// deleted, ended some other way, or taken over by a retry's run. Their remaining messages are
// already skipped by the lease check; this stops the sweeper from resending them.
func CloseAbandonedRuns(ctx context.Context, db DB) (int64, error) {
	tag, err := db.Exec(ctx, `
update file_translation_runs r
set status = 'cancelled', updated_at = now()
where r.status in ('preparing', 'translating', 'finishing')
  and not exists (
    select 1 from jobs j
    where j.id = r.job_id and j.workflow_run_id = r.workflow_run_id and j.status in ('queued', 'running')
  )`)
	if err != nil {
		return 0, fmt.Errorf("close abandoned runs: %w", err)
	}
	return tag.RowsAffected(), nil
}

// MarkRun sets a run's final status, if the run still belongs to runID and is not final yet.
func MarkRun(ctx context.Context, db DB, jobID, runID, status string) error {
	_, err := db.Exec(ctx, `
update file_translation_runs set status = $3, updated_at = now()
where job_id = $1 and workflow_run_id = $2 and status not in ('done', 'failed', 'cancelled')`,
		jobID, runID, status)
	if err != nil {
		return fmt.Errorf("mark run %s: %w", status, err)
	}
	return nil
}

func runRefs(ctx context.Context, db DB, sql string, args ...any) ([]RunRef, error) {
	rows, err := db.Query(ctx, sql, args...)
	if err != nil {
		return nil, fmt.Errorf("sweep runs: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (RunRef, error) {
		var ref RunRef
		err := row.Scan(&ref.JobID, &ref.RunID, &ref.OrganizationID)
		return ref, err
	})
}

func interval(d time.Duration) string {
	return fmt.Sprintf("%d seconds", int(d.Seconds()))
}
