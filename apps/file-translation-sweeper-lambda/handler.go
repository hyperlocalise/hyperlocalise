package main

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
)

// Failure codes the sweeper ends a job with.
const (
	codePrepareTimedOut = "prepare_timed_out"
	codeFinishTimedOut  = "finish_timed_out"
)

// sweepStore is what one sweep reads and writes.
type sweepStore interface {
	CloseAbandonedRuns(ctx context.Context) (int64, error)
	ChunksToResend(ctx context.Context) ([]pipeline.ChunkRef, error)
	StalledRuns(ctx context.Context) ([]pipeline.RunRef, error)
	FinishesToResend(ctx context.Context) ([]pipeline.RunRef, error)
	RunsToFail(ctx context.Context) ([]stuckRun, error)
	MarkRun(ctx context.Context, jobID, runID, status string) error
}

// stuckRun is a run that can no longer end on its own.
type stuckRun struct {
	pipeline.RunRef
	ProjectID string
	Status    string
}

// jobFailer fails a job its run still owns (joblifecycle.Store.Fail).
type jobFailer interface {
	Fail(ctx context.Context, input joblifecycle.FailInput) (joblifecycle.StoredJob, error)
}

type sweepHandler struct {
	logger *slog.Logger
	store  sweepStore
	chunks pipeline.Queue
	finish pipeline.Queue
	jobs   jobFailer
	now    func() time.Time
}

type sweepResult struct {
	Closed         int64 `json:"closed"`
	ChunksResent   int   `json:"chunksResent"`
	Stalled        int   `json:"stalled"`
	FinishesResent int   `json:"finishesResent"`
	Failed         int   `json:"failed"`
}

// Handle runs one sweep. Each part runs even when an earlier one failed; the sweep reports an
// error so the schedule's failures show in the Lambda's metrics.
func (h *sweepHandler) Handle(ctx context.Context) (sweepResult, error) {
	started := h.now()
	var result sweepResult
	var errs []error

	closed, err := h.store.CloseAbandonedRuns(ctx)
	result.Closed = closed
	errs = append(errs, h.note(ctx, "close_abandoned", err))

	chunks, err := h.store.ChunksToResend(ctx)
	errs = append(errs, h.note(ctx, "find_chunks", err))
	result.ChunksResent, err = h.sendChunks(ctx, chunks)
	errs = append(errs, h.note(ctx, "send_chunks", err))

	stalled, err := h.store.StalledRuns(ctx)
	errs = append(errs, h.note(ctx, "find_stalled", err))
	result.Stalled = len(stalled)
	resend, err := h.store.FinishesToResend(ctx)
	errs = append(errs, h.note(ctx, "find_finishes", err))
	result.FinishesResent = len(resend)
	_, err = h.sendFinishes(ctx, append(stalled, resend...))
	errs = append(errs, h.note(ctx, "send_finishes", err))

	stuck, err := h.store.RunsToFail(ctx)
	errs = append(errs, h.note(ctx, "find_stuck", err))
	for _, run := range stuck {
		if h.failRun(ctx, run) {
			result.Failed++
		}
	}

	joined := errors.Join(errs...)
	level := slog.LevelInfo
	if joined != nil {
		level = slog.LevelWarn
	}
	h.logger.Log(ctx, level, "file_translation.sweep.completed",
		"closed", result.Closed,
		"chunks_resent", result.ChunksResent,
		"stalled", result.Stalled,
		"finishes_resent", result.FinishesResent,
		"failed", result.Failed,
		"errors", joined != nil,
		"duration_ms", h.now().Sub(started).Milliseconds(),
	)
	return result, joined
}

func (h *sweepHandler) note(ctx context.Context, phase string, err error) error {
	if err != nil {
		h.logger.ErrorContext(ctx, "file_translation.sweep.failed", "phase", phase, "error_code", "database_or_queue")
	}
	return err
}

// sendChunks sends each claimed chunk to the chunk queue, grouped by workspace. A chunk whose
// send fails was already stamped as sent: the next sweep after ResendChunkAfter tries again,
// because it is never picked up.
func (h *sweepHandler) sendChunks(ctx context.Context, chunks []pipeline.ChunkRef) (int, error) {
	byOrg := map[string][]string{}
	var order []string
	for _, chunk := range chunks {
		body, err := pipeline.Encode(pipeline.ChunkMessage{
			Version: pipeline.MessageVersion, JobID: chunk.JobID, ChunkID: chunk.ChunkID, RunID: chunk.RunID,
		})
		if err != nil {
			return 0, err
		}
		if _, ok := byOrg[chunk.OrganizationID]; !ok {
			order = append(order, chunk.OrganizationID)
		}
		byOrg[chunk.OrganizationID] = append(byOrg[chunk.OrganizationID], body)
	}
	sent := 0
	var errs []error
	for _, org := range order {
		if err := h.chunks.Send(ctx, org, byOrg[org]); err != nil {
			errs = append(errs, err)
			continue
		}
		sent += len(byOrg[org])
	}
	return sent, errors.Join(errs...)
}

// sendFinishes sends a finish message for each run. A failed send is retried by a later sweep,
// since the run stays finishing with its request stamped.
func (h *sweepHandler) sendFinishes(ctx context.Context, runs []pipeline.RunRef) (int, error) {
	sent := 0
	var errs []error
	for _, run := range runs {
		body, err := pipeline.Encode(pipeline.FinishMessage{Version: pipeline.MessageVersion, JobID: run.JobID, RunID: run.RunID})
		if err != nil {
			return sent, err
		}
		if err := h.finish.Send(ctx, run.OrganizationID, []string{body}); err != nil {
			errs = append(errs, err)
			continue
		}
		sent++
	}
	return sent, errors.Join(errs...)
}

// failRun fails a stuck run's job and closes the run. A job its run no longer owns is only
// closed.
func (h *sweepHandler) failRun(ctx context.Context, run stuckRun) bool {
	log := h.logger.With("job_id", run.JobID, "run_id", run.RunID, "run_status", run.Status)
	code, message := codeFinishTimedOut, "the translation took too long to finish"
	if run.Status == pipeline.RunPreparing {
		code, message = codePrepareTimedOut, "the translation took too long to start"
	}
	_, err := h.jobs.Fail(ctx, joblifecycle.FailInput{
		JobID: run.JobID, ProjectID: run.ProjectID, WorkflowRunID: run.RunID, Code: code, Message: message,
	})
	status := pipeline.RunFailed
	switch {
	case errors.Is(err, joblifecycle.ErrNotOwned):
		status = pipeline.RunCancelled
	case err != nil:
		log.ErrorContext(ctx, "file_translation.sweep.failed", "phase", "fail_job", "error_code", "database")
		return false
	}
	if err := h.store.MarkRun(ctx, run.JobID, run.RunID, status); err != nil {
		log.ErrorContext(ctx, "file_translation.sweep.failed", "phase", "mark_run", "error_code", "database")
		return false
	}
	if status == pipeline.RunFailed {
		log.WarnContext(ctx, "file_translation.run.timed_out", "error_code", code)
	}
	return status == pipeline.RunFailed
}
