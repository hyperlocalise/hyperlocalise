package main

import (
	"context"
	"errors"
	"log/slog"
	"strconv"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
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
		if retry := h.handleRecord(ctx, record); retry {
			failed = append(failed, batchItemFailure{ItemIdentifier: record.MessageId})
		}
	}
	return batchResponse{BatchItemFailures: failed}, nil
}

// handleRecord finishes one job and reports whether the message should be delivered again.
func (h *finishHandler) handleRecord(ctx context.Context, record events.SQSMessage) bool {
	started := h.now()
	message, err := pipeline.DecodeFinish(record.Body)
	if err != nil {
		// A message this worker cannot read will never be readable: drop it.
		h.logger.ErrorContext(ctx, "file_translation.finish.skipped", "message_id", record.MessageId, "reason", "invalid_message")
		return false
	}
	receiveCount := receiveCountOf(record)
	final := receiveCount >= h.maxReceives
	log := h.logger.With("job_id", message.JobID, "run_id", message.RunID, "receive_count", receiveCount)

	unlock, acquired, err := h.store.Lock(ctx, message.JobID)
	if err != nil {
		log.ErrorContext(ctx, "file_translation.finish.failed", "phase", "lock", "error_code", errorCode(err))
		return !final
	}
	if !acquired {
		// Another delivery is finishing the job. If it dies, the sweeper sends the message again.
		log.InfoContext(ctx, "file_translation.finish.skipped", "reason", "in_progress")
		return false
	}
	defer unlock()

	run, found, err := h.store.LoadRun(ctx, message.JobID)
	if err != nil {
		log.ErrorContext(ctx, "file_translation.finish.failed", "phase", "load", "error_code", errorCode(err))
		return !final
	}
	if !found || run.RunID != message.RunID {
		log.InfoContext(ctx, "file_translation.finish.skipped", "reason", "stale_run")
		return false
	}
	switch run.Status {
	case pipeline.RunDone, pipeline.RunFailed, pipeline.RunCancelled:
		log.InfoContext(ctx, "file_translation.finish.skipped", "reason", "already_finished", "run_status", run.Status)
		return false
	}
	cancelled, err := h.jobs.IsCancelled(ctx, run.JobID)
	if err != nil {
		log.ErrorContext(ctx, "file_translation.finish.failed", "phase", "load", "error_code", errorCode(err))
		return !final
	}
	if cancelled {
		if err := h.store.MarkRun(ctx, run.JobID, run.RunID, pipeline.RunCancelled); err != nil {
			log.ErrorContext(ctx, "file_translation.finish.failed", "phase", "mark_run", "error_code", errorCode(err))
			return !final
		}
		log.InfoContext(ctx, "file_translation.finish.skipped", "reason", "cancelled")
		return false
	}
	if !pipeline.HoldsLease(run.RunID, run.Status, run.JobStatus, run.JobRunID, message.RunID, pipeline.RunFinishing) {
		return h.skipStale(ctx, log, run, final)
	}

	log.InfoContext(ctx, "file_translation.finish.started",
		"locale_count", len(run.Plan.TargetLocales), "queue_wait_ms", queueWaitMs(record, started))
	result, err := h.finish(ctx, log, run, final)
	if err != nil {
		fields := append(result.fields(), "phase", phaseOf(err), "error_code", errorCode(err),
			"duration_ms", h.now().Sub(started).Milliseconds())
		log.ErrorContext(ctx, "file_translation.finish.failed", fields...)
		if !final {
			return true
		}
		if !result.Settled {
			h.giveUp(ctx, log, run)
		}
		return false
	}
	fields := append(result.fields(), "duration_ms", h.now().Sub(started).Milliseconds())
	if result.Outcome == outcomeNotOwned {
		log.InfoContext(ctx, "file_translation.finish.skipped", append(fields, "reason", "not_owned")...)
		return false
	}
	log.InfoContext(ctx, "file_translation.finish.completed", fields...)
	return false
}

// skipStale handles a run in finishing whose job no longer runs for it. A job this run already
// succeeded or failed means an earlier delivery stopped between the job's outcome and the run's:
// the run is closed to match, and nothing is written or billed again.
func (h *finishHandler) skipStale(ctx context.Context, log *slog.Logger, run runState, final bool) bool {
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
				log.ErrorContext(ctx, "file_translation.finish.failed", "phase", "mark_run", "error_code", errorCode(err))
				return !final
			}
			log.InfoContext(ctx, "file_translation.finish.skipped", "reason", "already_settled", "job_status", run.JobStatus)
			return false
		}
	}
	log.InfoContext(ctx, "file_translation.finish.skipped", "reason", "stale_run", "job_status", run.JobStatus, "run_status", run.Status)
	return false
}

// giveUp fails a job whose finish failed on its last delivery, so it does not wait hours for the
// sweeper. Like the web app's workflow, its locales get a follow-up job.
func (h *finishHandler) giveUp(ctx context.Context, log *slog.Logger, run runState) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), giveUpTimeout)
	defer cancel()
	owns, err := h.jobs.StillOwns(ctx, run.JobID, run.RunID)
	if err != nil || !owns {
		log.WarnContext(ctx, "file_translation.finish.give_up_skipped", "reason", "not_owned")
		return
	}
	targets := run.Plan.TargetLocales
	followUpJobID, _ := h.followUp(ctx, log, run, targets, true)
	if err := h.jobs.Fail(ctx, joblifecycle.FailInput{
		JobID:         run.JobID,
		ProjectID:     projectIDOf(run),
		WorkflowRunID: run.RunID,
		Code:          codeFinishFailed,
		Message:       genericFailureReason,
		FailedLocales: joblifecycle.RemainingLocales(targets, nil),
		FollowUpJobID: followUpJobID,
	}); err != nil && !errors.Is(err, joblifecycle.ErrNotOwned) {
		log.ErrorContext(ctx, "file_translation.finish.give_up_failed", "phase", "fail_job", "error_code", errorCode(err))
		return
	}
	if err := h.store.MarkRun(ctx, run.JobID, run.RunID, pipeline.RunFailed); err != nil {
		log.ErrorContext(ctx, "file_translation.finish.give_up_failed", "phase", "mark_run", "error_code", errorCode(err))
		return
	}
	log.WarnContext(ctx, "file_translation.finish.failed", "phase", "give_up", "error_code", codeFinishFailed,
		"follow_up", followUpJobID != "")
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
	var phased *phaseError
	if errors.As(err, &phased) {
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

func receiveCountOf(record events.SQSMessage) int {
	count, err := strconv.Atoi(record.Attributes["ApproximateReceiveCount"])
	if err != nil || count < 1 {
		return 1
	}
	return count
}

func queueWaitMs(record events.SQSMessage, now time.Time) int64 {
	sent, err := strconv.ParseInt(record.Attributes["SentTimestamp"], 10, 64)
	if err != nil || sent <= 0 {
		return 0
	}
	return now.UnixMilli() - sent
}
