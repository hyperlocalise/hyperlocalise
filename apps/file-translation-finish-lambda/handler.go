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
	// saveBudget bounds saving while a job still translates, so that a large job does not keep other
	// jobs waiting. What is left is saved with the job's next message, or when the job finishes.
	saveBudget = 60 * time.Second
)

type batchItemFailure struct {
	ItemIdentifier string `json:"itemIdentifier"`
}

type batchResponse struct {
	BatchItemFailures []batchItemFailure `json:"batchItemFailures"`
}

type finishHandler struct {
	logger      *slog.Logger
	store       finishStore
	results     resultStore
	files       fileStore
	jobs        jobStore
	maxReceives int
	now         func() time.Time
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

// handleRecord saves what a job has finished so far or, once all its chunks have settled, finishes
// the job. The result says whether the message should be delivered again.
func (h *finishHandler) handleRecord(ctx context.Context, record events.SQSMessage) lambdalog.Result {
	message, err := pipeline.DecodeFinish(record.Body)
	if err != nil {
		// A message this worker cannot read will never be readable: drop it.
		return lambdalog.Rejected("file_translation.finish.rejected", "invalid_message")
	}
	servicelog.Identify(ctx, "job_id", message.JobID, "run_id", message.RunID)
	final := lambdalog.ReceiveCount(record) >= h.maxReceives

	var saved saveResult
	for deadline := h.now().Add(saveBudget); ; {
		result, translating := h.handleMessage(ctx, message, final, deadline, &saved)
		if !translating {
			return result
		}
		// Messages that came while this one held the lock were dropped. The lock is free now, so look
		// once more for what they were about: the job's end, or strings finished since.
		again, err := h.moreToDo(ctx, message, saved.Err == nil && h.now().Before(deadline))
		if err != nil {
			return finishFailed("load", err, saved.fields()...).AgainUnless(final)
		}
		if again {
			if saved.Err != nil {
				h.logger.WarnContext(ctx, "file_translation.finish.save_failed",
					append([]any{"phase", phaseOf(saved.Err), "error_code", errorCode(saved.Err)}, servicelog.ErrorAttrs(saved.Err)...)...)
			}
			continue
		}
		if saved.Err != nil {
			// The strings are saved with the job's next message, or when it finishes.
			return finishFailed(phaseOf(saved.Err), saved.Err, saved.fields()...)
		}
		return lambdalog.Completed("file_translation.finish.saved", saved.fields()...)
	}
}

// moreToDo is whether the run is ready to finish or, with save, has more strings to save.
func (h *finishHandler) moreToDo(ctx context.Context, message pipeline.FinishMessage, save bool) (bool, error) {
	run, found, err := h.store.LoadRun(ctx, message.JobID)
	if err != nil || !found || run.RunID != message.RunID {
		return false, err
	}
	if holdsLease(run, pipeline.RunFinishing) {
		return true, nil
	}
	if !save || !holdsLease(run, pipeline.RunTranslating) {
		return false, nil
	}
	locales, err := h.store.UnsavedLocales(ctx, run.JobID)
	return len(locales) > 0, err
}

func holdsLease(run runState, status string) bool {
	return pipeline.HoldsLease(run.RunID, run.Status, run.JobStatus, run.JobRunID, run.RunID, status)
}

// handleMessage does what the job's run is ready for, holding the job's lock. translating is true
// when the job still translates: it then saved what is finished, and added that to saved.
func (h *finishHandler) handleMessage(ctx context.Context, message pipeline.FinishMessage, final bool, deadline time.Time, saved *saveResult) (result lambdalog.Result, translating bool) {
	unlock, acquired, err := h.store.Lock(ctx, message.JobID)
	if err != nil {
		return finishFailed("lock", err).AgainUnless(final), false
	}
	if !acquired {
		// Another delivery is finishing the job. If it dies, the sweeper sends the message again.
		return finishSkipped("in_progress"), false
	}
	defer unlock()

	run, found, err := h.store.LoadRun(ctx, message.JobID)
	if err != nil {
		return finishFailed("load", err).AgainUnless(final), false
	}
	servicelog.Identify(ctx,
		"organization_id", run.OrganizationID,
		"project_id", projectIDOf(run),
		"stored_file_id", run.Plan.SourceFileID,
		"source_file_id", run.Plan.RepositorySourceFileID,
	)
	if !found || run.RunID != message.RunID {
		return finishSkipped("stale_run"), false
	}
	switch run.Status {
	case pipeline.RunDone, pipeline.RunFailed, pipeline.RunCancelled:
		return finishSkipped("already_finished", "run_status", run.Status), false
	}
	cancelled, err := h.jobs.IsCancelled(ctx, run.JobID)
	if err != nil {
		return finishFailed("load", err).AgainUnless(final), false
	}
	if cancelled {
		if err := h.store.MarkRun(ctx, run.JobID, run.RunID, pipeline.RunCancelled); err != nil {
			return finishFailed("mark_run", err).AgainUnless(final), false
		}
		return finishSkipped("cancelled"), false
	}
	if holdsLease(run, pipeline.RunTranslating) {
		h.saveFinished(ctx, run, deadline, saved)
		return result, true
	}
	if !holdsLease(run, pipeline.RunFinishing) {
		return h.skipStale(ctx, run, final), false
	}

	outcome, err := h.finish(ctx, h.logger, run)
	if err != nil {
		if final && !outcome.Settled {
			outcome = h.giveUp(ctx, run, outcome)
		}
		return finishFailed(phaseOf(err), err, outcome.fields()...).AgainUnless(final), false
	}
	if outcome.Outcome == outcomeNotOwned {
		return finishSkipped("not_owned", outcome.fields()...), false
	}
	return lambdalog.Completed("file_translation.finish.completed", outcome.fields()...), false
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
// sweeper. It returns result with what it did.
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
	err = h.jobs.Fail(ctx, joblifecycle.FailInput{
		JobID:         run.JobID,
		ProjectID:     projectIDOf(run),
		WorkflowRunID: run.RunID,
		Code:          codeFinishFailed,
		Message:       genericFailureReason,
		FailedLocales: joblifecycle.UniqueLocales(run.Plan.TargetLocales),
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
