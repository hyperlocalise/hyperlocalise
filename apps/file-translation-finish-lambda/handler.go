package main

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
	"github.com/hyperlocalise/hyperlocalise/internal/storedfile"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	// defaultMaxReceives matches the queue's maxReceiveCount: the last delivery fails the job
	// rather than leave it to the sweeper.
	defaultMaxReceives = 2
	// giveUpTimeout bounds failing the job on the last delivery, after the work itself ran out.
	giveUpTimeout = 60 * time.Second
)

type batchItemFailure struct {
	ItemIdentifier string `json:"itemIdentifier"`
}

type batchResponse struct {
	BatchItemFailures []batchItemFailure `json:"batchItemFailures"`
}

type finishHandler struct {
	logger  *slog.Logger
	store   finishStore
	results resultStore
	files   fileStore
	jobs    jobStore
	// prepare is the prepare queue, sent a follow-up job's first message.
	prepare     pipeline.Queue
	maxReceives int
	now         func() time.Time
	newRunID    func() string
}

func (h *finishHandler) Handle(ctx context.Context, event events.SQSEvent) (batchResponse, error) {
	failed := make([]batchItemFailure, 0)
	for _, record := range event.Records {
		retry := lambdalog.Message(ctx, h.logger, record, func(ctx context.Context) lambdalog.Result {
			return h.handleRecord(ctx, record)
		})
		if retry {
			failed = append(failed, batchItemFailure{ItemIdentifier: record.MessageId})
		}
	}
	return batchResponse{BatchItemFailures: failed}, nil
}

// handleRecord finishes one job. The result says whether the message should be delivered again.
func (h *finishHandler) handleRecord(ctx context.Context, record events.SQSMessage) lambdalog.Result {
	message, err := pipeline.DecodeFinish(record.Body)
	if err != nil {
		// A message this worker cannot read will never be readable: drop it.
		return lambdalog.Rejected("file_translation.finish.rejected", "invalid_message")
	}
	servicelog.Identify(ctx, "job_id", message.JobID, "run_id", message.RunID)
	final := lambdalog.ReceiveCount(record) >= h.maxReceives

	unlock, acquired, err := h.store.Lock(ctx, message.JobID)
	if err != nil {
		return finishFailed("lock", err).AgainUnless(final)
	}
	if !acquired {
		// Another delivery is finishing the job. If it dies, the sweeper sends the message again.
		return finishSkipped("in_progress")
	}
	defer unlock()

	run, found, err := h.store.LoadRun(ctx, message.JobID)
	if err != nil {
		return finishFailed("load", err).AgainUnless(final)
	}
	servicelog.Identify(ctx,
		"organization_id", run.OrganizationID,
		"project_id", projectIDOf(run),
		"stored_file_id", run.Plan.SourceFileID,
		"source_file_id", run.Plan.RepositorySourceFileID,
	)
	if !found || run.RunID != message.RunID {
		return finishSkipped("stale_run")
	}
	switch run.Status {
	case pipeline.RunDone, pipeline.RunFailed, pipeline.RunCancelled:
		return finishSkipped("already_finished", "run_status", run.Status)
	}
	cancelled, err := h.jobs.IsCancelled(ctx, run.JobID)
	if err != nil {
		return finishFailed("load", err).AgainUnless(final)
	}
	if cancelled {
		if err := h.store.MarkRun(ctx, run.JobID, run.RunID, pipeline.RunCancelled); err != nil {
			return finishFailed("mark_run", err).AgainUnless(final)
		}
		return finishSkipped("cancelled")
	}
	if !pipeline.HoldsLease(run.RunID, run.Status, run.JobStatus, run.JobRunID, message.RunID, pipeline.RunFinishing) {
		return h.skipStale(ctx, run, final)
	}

	result, err := h.finish(ctx, h.logger, run, final)
	if err != nil {
		if final && !result.Settled {
			result = h.giveUp(ctx, run, result)
		}
		return finishFailed(phaseOf(err), err, result.fields()...).AgainUnless(final)
	}
	if result.Outcome == outcomeNotOwned {
		return finishSkipped("not_owned", result.fields()...)
	}
	return lambdalog.Completed("file_translation.finish.completed", result.fields()...)
}

func finishSkipped(reason string, attrs ...any) lambdalog.Result {
	return lambdalog.Skipped("file_translation.finish.skipped", reason, attrs...)
}

// finishFailed logs the error's code: its text may quote customer content.
func finishFailed(phase string, err error, attrs ...any) lambdalog.Result {
	return lambdalog.FailedCode("file_translation.finish.failed", phase, errorCode(err), err, attrs...)
}

// skipStale handles a run in finishing whose job no longer runs for it. A job this run already
// succeeded or failed means an earlier delivery stopped between the job's outcome and the run's:
// the run is closed to match, and nothing is written or billed again.
func (h *finishHandler) skipStale(ctx context.Context, run runState, final bool) lambdalog.Result {
	if run.Status == pipeline.RunFinishing && run.JobRunID == run.RunID {
		status := ""
		switch run.JobStatus {
		case "succeeded":
			status = pipeline.RunDone
		case "failed":
			status = pipeline.RunFailed
		}
		if status != "" {
			if err := h.store.MarkRun(ctx, run.JobID, run.RunID, status); err != nil {
				return finishFailed("mark_run", err).AgainUnless(final)
			}
			return finishSkipped("already_settled", "job_status", run.JobStatus)
		}
	}
	return finishSkipped("stale_run", "job_status", run.JobStatus, "run_status", run.Status)
}

// giveUp fails a job whose finish failed on its last delivery, so it does not wait hours for the
// sweeper. Like the web app's workflow, its locales get a follow-up job. It returns result with
// what it did.
func (h *finishHandler) giveUp(ctx context.Context, run runState, result finishResult) finishResult {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), giveUpTimeout)
	defer cancel()
	owns, err := h.jobs.StillOwns(ctx, run.JobID, run.RunID)
	if err != nil {
		h.logGiveUpFailed(ctx, "check_owner", err)
		return result
	}
	if !owns {
		result.Outcome = outcomeNotOwned
		return result
	}
	targets := run.Plan.TargetLocales
	followUpJobID, _ := h.followUp(ctx, h.logger, run, targets, true)
	result.FollowUp = followUpJobID != ""
	err = h.jobs.Fail(ctx, joblifecycle.FailInput{
		JobID:         run.JobID,
		ProjectID:     projectIDOf(run),
		WorkflowRunID: run.RunID,
		Code:          codeFinishFailed,
		Message:       genericFailureReason,
		FailedLocales: joblifecycle.RemainingLocales(targets, nil),
		FollowUpJobID: followUpJobID,
	})
	switch {
	case errors.Is(err, joblifecycle.ErrNotOwned):
		result.Outcome = outcomeNotOwned
	case err != nil:
		h.logGiveUpFailed(ctx, "fail_job", err)
		return result
	default:
		result.Outcome, result.Code = outcomeFailed, codeFinishFailed
	}
	if err := h.store.MarkRun(ctx, run.JobID, run.RunID, pipeline.RunFailed); err != nil {
		h.logGiveUpFailed(ctx, "mark_run", err)
	}
	return result
}

func (h *finishHandler) logGiveUpFailed(ctx context.Context, phase string, err error) {
	h.logger.ErrorContext(ctx, "file_translation.finish.give_up_failed",
		append([]any{"phase", phase, "error_code", errorCode(err)}, servicelog.ErrorAttrs(err)...)...)
}

// phaseError is an error with the step it happened in, for the log.
type phaseError struct {
	phase string
	err   error
}

func (e *phaseError) Error() string { return e.phase + ": " + e.err.Error() }
func (e *phaseError) Unwrap() error { return e.err }

func inPhase(phase string, err error) error {
	if err == nil {
		return nil
	}
	return &phaseError{phase: phase, err: err}
}

func phaseOf(err error) string {
	if phased, ok := errors.AsType[*phaseError](err); ok {
		return phased.phase
	}
	return "unknown"
}

// errorCode names an error for the log without its message, which may quote customer data.
func errorCode(err error) string {
	var pgErr *pgconn.PgError
	switch {
	case errors.As(err, &pgErr):
		return "postgres_" + pgErr.Code
	case errors.Is(err, context.DeadlineExceeded), errors.Is(err, context.Canceled):
		return "timeout"
	case errors.Is(err, storedfile.ErrStorageUnavailable), errors.Is(err, objectstore.ErrNotFound):
		return "storage"
	case errors.Is(err, joblifecycle.ErrNotOwned):
		return "not_owned"
	default:
		return "internal"
	}
}
