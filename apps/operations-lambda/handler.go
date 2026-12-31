package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/hyperlocalise/hyperlocalise/internal/interchangeruns"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
)

const (
	// retryWait is the wait before another try. The queue's own wait is much longer, because it must
	// outlast the longest operation.
	retryWait        = 10 * time.Second
	retryWaitTimeout = 3 * time.Second
)

// worker is operations.Worker; tests replace it.
type worker interface {
	Work(ctx context.Context, operationID string) (operations.Outcome, error)
	Sweep(ctx context.Context, queue operations.Publisher) (operations.Swept, error)
}

type operationHandler struct {
	logger *slog.Logger
	worker worker
	queue  operations.Publisher
	// sweepRuns looks after the import and export runs that other Lambdas work on.
	sweepRuns func(ctx context.Context) (interchangeruns.Swept, error)
	// removeFiles deletes the files of operations that can no longer be downloaded.
	removeFiles func(ctx context.Context) (int, error)
	// retryAfter makes a message come back after wait instead of the queue's own wait.
	retryAfter func(ctx context.Context, receiptHandle string, wait time.Duration) error
}

// Handle does the operations of a batch, or sweeps when the schedule invokes the function.
func (h *operationHandler) Handle(ctx context.Context, payload json.RawMessage) (events.SQSEventResponse, error) {
	response := events.SQSEventResponse{BatchItemFailures: []events.SQSBatchItemFailure{}}
	var batch events.SQSEvent
	if err := json.Unmarshal(payload, &batch); err != nil {
		return response, errors.New("unreadable event")
	}
	if len(batch.Records) == 0 {
		return response, h.sweep(ctx)
	}
	for _, record := range batch.Records {
		retry := lambdalog.Message(ctx, h.logger, record, func(ctx context.Context) lambdalog.Result {
			result := h.work(ctx, record)
			if result.Retry {
				h.retrySoon(ctx, record)
			}
			return result
		})
		if retry {
			response.BatchItemFailures = append(response.BatchItemFailures, events.SQSBatchItemFailure{ItemIdentifier: record.MessageId})
		}
	}
	return response, nil
}

func (h *operationHandler) work(ctx context.Context, record events.SQSMessage) lambdalog.Result {
	id, err := operations.Decode(record.Body)
	if err != nil {
		// A message this worker cannot read will never be readable: drop it.
		return lambdalog.Rejected("operation_message_rejected", "invalid_message")
	}
	servicelog.Identify(ctx, "operation_id", id)
	outcome, err := h.worker.Work(ctx, id)
	if err != nil {
		return lambdalog.Failed("operation_failed", "database", err).AgainUnless(false)
	}
	switch outcome.Status {
	case "":
		return lambdalog.Skipped("operation_skipped", "not_queued")
	case operations.StatusSucceeded:
		return lambdalog.Completed("operation_succeeded")
	case operations.StatusCancelled:
		return lambdalog.Completed("operation_cancelled")
	case operations.StatusQueued:
		return lambdalog.Failed("operation_failed", "work", outcome.Err).AgainUnless(false)
	}
	if outcome.Code == operations.CodeInternal || outcome.Code == operations.CodeTimeout {
		return lambdalog.Failed("operation_failed", "work", outcome.Err, "failure_code", outcome.Code)
	}
	// Refused for a reason the person can act on, such as a name that is taken.
	return lambdalog.Refused("operation_refused", "work", outcome.Code)
}

func (h *operationHandler) sweep(ctx context.Context) error {
	var err error
	lambdalog.Invocation(ctx, h.logger, func(ctx context.Context) lambdalog.Result {
		var swept operations.Swept
		swept, err = h.worker.Sweep(ctx, h.queue)
		// After the operations: a run may wait for one that has just ended.
		runs, runsErr := h.sweepRuns(ctx)
		files, filesErr := h.removeFiles(ctx)
		err = errors.Join(err, runsErr, filesErr)
		counts := []any{
			"restarted", swept.Restarted, "failed", swept.Failed, "expired", swept.Expired,
			"resent", swept.Resent, "removed", swept.Removed,
			"runs_resent", runs.Resent, "runs_failed", runs.Failed, "files_removed", files,
		}
		switch {
		case err != nil:
			return lambdalog.Failed("operation_sweep_failed", "sweep", err, counts...)
		case swept.Failed+swept.Expired+runs.Failed > 0:
			// People see these as our fault, so someone should look.
			return lambdalog.FailedCode("operation_sweep_ended_operations", "sweep", "abandoned", nil, counts...)
		}
		return lambdalog.Completed("operation_sweep_completed", counts...)
	})
	return err
}

func (h *operationHandler) retrySoon(ctx context.Context, record events.SQSMessage) {
	if h.retryAfter == nil {
		return
	}
	retryCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), retryWaitTimeout)
	defer cancel()
	if err := h.retryAfter(retryCtx, record.ReceiptHandle, retryWait); err != nil {
		// The sweep sends another message before this one comes back.
		h.logger.WarnContext(ctx, "operation_retry_soon_failed", "error_code", "sqs")
	}
}
