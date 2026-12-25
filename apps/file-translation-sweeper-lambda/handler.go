package main

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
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
	FailedJobs(ctx context.Context, window time.Duration) ([]failedJobs, error)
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
}

type sweepResult struct {
	Closed         int64 `json:"closed"`
	ChunksResent   int   `json:"chunksResent"`
	Stalled        int   `json:"stalled"`
	FinishesResent int   `json:"finishesResent"`
	Failed         int   `json:"failed"`
	RecentlyFailed int   `json:"recentlyFailed"`
}

// Handle runs one sweep. Each part runs even when an earlier one failed; the sweep reports an
// error so the schedule's failures show in the Lambda's metrics.
func (h *sweepHandler) Handle(ctx context.Context) (sweepResult, error) {
	var result sweepResult
	var err error
	lambdalog.Invocation(ctx, h.logger, func(ctx context.Context) lambdalog.Result {
		var failedPhases []string
		result, failedPhases, err = h.sweep(ctx)
		counts := []any{
			"closed", result.Closed,
			"chunks_resent", result.ChunksResent,
			"stalled", result.Stalled,
			"finishes_resent", result.FinishesResent,
			"failed", result.Failed,
			"recently_failed", result.RecentlyFailed,
		}
		if err != nil {
			// The errors' text may quote customer content.
			return lambdalog.FailedCode("file_translation.sweep.failed", strings.Join(failedPhases, ","), "database_or_queue", err, counts...)
		}
		return lambdalog.Completed("file_translation.sweep.completed", counts...)
	})
	return result, err
}

// sweep also names the parts that failed.
func (h *sweepHandler) sweep(ctx context.Context) (sweepResult, []string, error) {
	var result sweepResult
	var errs []error
	var failedPhases []string
	note := func(phase string, err error) {
		if err != nil {
			errs = append(errs, err)
			failedPhases = append(failedPhases, phase)
		}
	}

	closed, err := h.store.CloseAbandonedRuns(ctx)
	result.Closed = closed
	note("close_abandoned", err)

	chunks, err := h.store.ChunksToResend(ctx)
	note("find_chunks", err)
	result.ChunksResent, err = h.sendChunks(ctx, chunks)
	note("send_chunks", err)

	stalled, err := h.store.StalledRuns(ctx)
	note("find_stalled", err)
	result.Stalled = len(stalled)
	resend, err := h.store.FinishesToResend(ctx)
	note("find_finishes", err)
	result.FinishesResent = len(resend)
	note("send_finishes", errors.Join(h.sendFinishes(ctx, stalled, "stalled"), h.sendFinishes(ctx, resend, "finish_unanswered")))

	stuck, err := h.store.RunsToFail(ctx)
	note("find_stuck", err)
	for _, run := range stuck {
		if h.failRun(ctx, run) {
			result.Failed++
		}
	}

	result.RecentlyFailed, err = h.reportFailingJobs(ctx)
	note("count_failed_jobs", err)
	return result, failedPhases, errors.Join(errs...)
}

// runAttrs names the run a line is about, as the other workers' lines do.
func runAttrs(run pipeline.RunRef, attrs ...any) []any {
	return append([]any{"organization_id", run.OrganizationID, "job_id", run.JobID, "run_id", run.RunID}, attrs...)
}

// sendChunks sends each claimed chunk to the chunk queue, grouped by workspace. A chunk whose
// send fails was already stamped as sent and is never picked up, so ChunksToResend claims it
// again once ResendChunkAfter has passed since that stamp.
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
	sentOrgs := map[string]bool{}
	var errs []error
	for _, org := range order {
		if err := h.chunks.Send(ctx, org, byOrg[org]); err != nil {
			errs = append(errs, err)
			continue
		}
		sent += len(byOrg[org])
		sentOrgs[org] = true
	}
	h.logChunksResent(ctx, chunks, sentOrgs)
	return sent, errors.Join(errs...)
}

// logChunksResent writes one line for each run whose chunks were sent again.
func (h *sweepHandler) logChunksResent(ctx context.Context, chunks []pipeline.ChunkRef, sentOrgs map[string]bool) {
	counts := map[pipeline.RunRef]int{}
	var order []pipeline.RunRef
	for _, chunk := range chunks {
		if !sentOrgs[chunk.OrganizationID] {
			continue
		}
		if counts[chunk.RunRef] == 0 {
			order = append(order, chunk.RunRef)
		}
		counts[chunk.RunRef]++
	}
	for _, run := range order {
		h.logger.InfoContext(ctx, "file_translation.run.chunks_resent", runAttrs(run, "chunks", counts[run])...)
	}
}

// sendFinishes sends a finish message for each run. A failed send is retried by a later sweep,
// since the run stays finishing with its request stamped.
func (h *sweepHandler) sendFinishes(ctx context.Context, runs []pipeline.RunRef, reason string) error {
	var errs []error
	for _, run := range runs {
		body, err := pipeline.Encode(pipeline.FinishMessage{Version: pipeline.MessageVersion, JobID: run.JobID, RunID: run.RunID})
		if err == nil {
			err = h.finish.Send(ctx, run.OrganizationID, []string{body})
		}
		if err != nil {
			errs = append(errs, err)
			continue
		}
		h.logger.InfoContext(ctx, "file_translation.run.finish_resent", runAttrs(run, "reason", reason)...)
	}
	return errors.Join(errs...)
}

// failRun fails a stuck run's job and closes the run. A job its run no longer owns is only
// closed.
func (h *sweepHandler) failRun(ctx context.Context, run stuckRun) bool {
	log := h.logger.With(runAttrs(run.RunRef, "project_id", run.ProjectID, "run_status", run.Status)...)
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
		log.ErrorContext(ctx, "file_translation.run.sweep_failed", append([]any{"phase", "fail_job", "error_code", "database"}, servicelog.ErrorAttrs(err)...)...)
		return false
	}
	if err := h.store.MarkRun(ctx, run.JobID, run.RunID, status); err != nil {
		log.ErrorContext(ctx, "file_translation.run.sweep_failed", append([]any{"phase", "mark_run", "error_code", "database"}, servicelog.ErrorAttrs(err)...)...)
		return false
	}
	if status == pipeline.RunFailed {
		log.WarnContext(ctx, "file_translation.run.timed_out", "error_code", code)
	}
	return status == pipeline.RunFailed
}
