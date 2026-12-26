package joblifecycle

import (
	"context"
	"errors"
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/jobwrite"
	"github.com/jackc/pgx/v5"
)

// ClaimInput names the job a run takes and the run.
type ClaimInput struct {
	JobID     string
	ProjectID string
	// RunID is the workflow run taking the job. It is written to jobs.workflow_run_id, which every
	// later write of the run and the chunk Lambda's lease check compare against.
	RunID string
	// KnowledgeMemoryEnabled is carried from the queue message, as TranslationJobEventData does.
	KnowledgeMemoryEnabled bool
}

// ClaimedJob is a job a run now holds.
type ClaimedJob struct {
	ID                     string
	OrganizationID         string
	ProjectID              string
	Type                   string
	InputPayload           []byte
	WorkflowRunID          string
	KnowledgeMemoryEnabled bool
}

// ClaimResult is a claimed job, or the job as it is when another run holds it or it is no
// longer queued or running.
type ClaimResult struct {
	Claimed bool
	// Job is set when Claimed.
	Job ClaimedJob
	// Skipped is set when not Claimed.
	Skipped StoredJob
}

// Claim ports claimTranslationJob: a job with no run is attached to RunID; a job held by RunID
// (again, on a retry) is set running with its last outcome cleared. Any other job is skipped.
func (s *Store) Claim(ctx context.Context, input ClaimInput) (ClaimResult, error) {
	// Setting the run touches no tracked column, so it records no change event.
	if _, err := s.Pool.Exec(ctx, `
        update jobs set version = version + 1, workflow_run_id = $3, updated_at = now()
        where kind = 'translation' and id = $1 and project_id = $2 and workflow_run_id is null`,
		input.JobID, input.ProjectID, input.RunID); err != nil {
		return ClaimResult{}, fmt.Errorf("attach workflow run: %w", err)
	}
	stored, err := GetStored(ctx, s.Pool, input.JobID, input.ProjectID)
	if err != nil {
		return ClaimResult{}, err
	}
	if stored.WorkflowRunID == nil || *stored.WorkflowRunID == "" {
		return ClaimResult{}, fmt.Errorf("translation job %s does not have an associated workflow run id", input.JobID)
	}
	if *stored.WorkflowRunID != input.RunID {
		return ClaimResult{Skipped: stored}, nil
	}

	var claimed bool
	var job ClaimedJob
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		updated, err := jobwrite.UpdateTracked(ctx, tx, "",
			`status = 'running', last_error = null, outcome_payload = null, completed_at = null, updated_at = now()`,
			`j.kind = 'translation' and j.id = $1 and j.project_id = $2 and j.status in ('queued', 'running')
                and j.workflow_run_id = $3`,
			input.JobID, input.ProjectID, input.RunID)
		if err != nil {
			return err
		}
		if len(updated) == 0 {
			return nil
		}
		claimed = true
		if err := tx.QueryRow(ctx, `select input_payload from jobs where id = $1`, input.JobID).Scan(&job.InputPayload); err != nil {
			return fmt.Errorf("read claimed job input: %w", err)
		}
		if _, err := tx.Exec(ctx, `update translation_job_details set outcome_kind = null where job_id = $1`, input.JobID); err != nil {
			return fmt.Errorf("clear job outcome: %w", err)
		}
		return nil
	})
	if err != nil {
		return ClaimResult{}, err
	}
	if !claimed {
		current, err := GetStored(ctx, s.Pool, input.JobID, input.ProjectID)
		if err != nil {
			return ClaimResult{}, err
		}
		return ClaimResult{Skipped: current}, nil
	}
	job.ID = stored.ID
	job.OrganizationID = stored.OrganizationID
	job.ProjectID = stored.ProjectID
	job.Type = stored.Type
	job.WorkflowRunID = input.RunID
	job.KnowledgeMemoryEnabled = input.KnowledgeMemoryEnabled
	return ClaimResult{Claimed: true, Job: job}, nil
}

// JobState is what a running job needs to know about itself between steps.
type JobState struct {
	Status        string
	WorkflowRunID *string
}

// ReadState reads a job's status and run.
func ReadState(ctx context.Context, db DB, jobID string) (JobState, error) {
	var state JobState
	err := db.QueryRow(ctx, `select status::text, workflow_run_id from jobs where id = $1`, jobID).Scan(&state.Status, &state.WorkflowRunID)
	if errors.Is(err, pgx.ErrNoRows) {
		return JobState{}, fmt.Errorf("%w: %s", ErrJobNotFound, jobID)
	}
	if err != nil {
		return JobState{}, fmt.Errorf("read job state: %w", err)
	}
	return state, nil
}

// IsCancelled reports whether a job was cancelled. A run checks it between steps and stops
// without writing an outcome, since cancelling already wrote one. A job that is gone counts as
// cancelled: deleting a job also stops its run.
func IsCancelled(ctx context.Context, db DB, jobID string) (bool, error) {
	state, err := ReadState(ctx, db, jobID)
	if errors.Is(err, ErrJobNotFound) {
		return true, nil
	}
	if err != nil {
		return false, err
	}
	return state.Status == "cancelled", nil
}

// StillOwns reports whether runID still holds a running job: the job is running and its run is
// runID. A run that no longer holds its job stops without writing to it.
func StillOwns(ctx context.Context, db DB, jobID, runID string) (bool, error) {
	state, err := ReadState(ctx, db, jobID)
	if errors.Is(err, ErrJobNotFound) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return state.Status == "running" && state.WorkflowRunID != nil && *state.WorkflowRunID == runID, nil
}
