package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/hyperlocalise/hyperlocalise/internal/evals"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
)

const (
	// defaultMaxReceives matches the queue's maxReceiveCount: the last delivery settles a chunk
	// whatever is missing.
	defaultMaxReceives = 3
	// retryWait is the wait before another delivery. The queue's own wait is 30 minutes, because it
	// must be longer than the Lambda may run.
	retryWait        = 2 * time.Minute
	retryWaitTimeout = 3 * time.Second
)

// evalWorker is evals.Worker; tests replace it.
type evalWorker interface {
	Prepare(ctx context.Context, runID string) (chunkIDs []string, refusedCode string, err error)
	FailPrepare(ctx context.Context, runID string) error
	Chunk(ctx context.Context, runID, chunkID string, final bool) (evals.ChunkResult, error)
	Sweep(ctx context.Context) (evals.Swept, error)
	StartWaiting(ctx context.Context) ([]evals.Message, error)
}

type evalHandler struct {
	logger *slog.Logger
	worker evalWorker
	queue  pipeline.Queue
	// retryAfter makes a message come back after wait instead of the queue's own wait.
	retryAfter  func(ctx context.Context, receiptHandle string, wait time.Duration) error
	maxReceives int
}

// Handle reads a batch from the queue, or sweeps when the schedule invokes the function.
func (h *evalHandler) Handle(ctx context.Context, payload json.RawMessage) (events.SQSEventResponse, error) {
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
			return h.handleRecord(ctx, record)
		})
		if retry {
			response.BatchItemFailures = append(response.BatchItemFailures, events.SQSBatchItemFailure{ItemIdentifier: record.MessageId})
		}
	}
	return response, nil
}

func (h *evalHandler) handleRecord(ctx context.Context, record events.SQSMessage) lambdalog.Result {
	message, err := evals.Decode(record.Body)
	if err != nil {
		// A message this worker cannot read will never be readable: drop it.
		return lambdalog.Rejected("eval.message.rejected", "invalid_message")
	}
	servicelog.Identify(ctx, "run_id", message.RunID)
	final := lambdalog.ReceiveCount(record) >= h.maxReceives
	var result lambdalog.Result
	if message.Kind == evals.KindPrepare {
		result = h.prepare(ctx, message, final)
	} else {
		servicelog.Identify(ctx, "chunk_id", message.ChunkID)
		result = h.chunk(ctx, message, final)
	}
	if result.Retry {
		h.retrySoon(ctx, record)
	}
	return result
}

func (h *evalHandler) prepare(ctx context.Context, message evals.Message, final bool) lambdalog.Result {
	chunkIDs, refusedCode, err := h.worker.Prepare(ctx, message.RunID)
	if err != nil {
		if final {
			if failErr := h.worker.FailPrepare(context.WithoutCancel(ctx), message.RunID); failErr != nil {
				h.logger.WarnContext(ctx, "eval.prepare.fail_run_failed", append([]any{"error_code", "database"}, servicelog.ErrorAttrs(failErr)...)...)
			}
			h.startWaiting(ctx)
		}
		// The error's text may quote customer content.
		return lambdalog.FailedCode("eval.prepare.failed", "prepare", evals.CodePrepareFailed, err).AgainUnless(final)
	}
	if refusedCode != "" {
		h.startWaiting(ctx)
		return lambdalog.Refused("eval.prepare.failed", "prepare", refusedCode)
	}
	if len(chunkIDs) == 0 {
		return lambdalog.Skipped("eval.prepare.skipped", "not_preparing")
	}
	messages := make([]evals.Message, len(chunkIDs))
	for i, chunkID := range chunkIDs {
		messages[i] = evals.Message{Kind: evals.KindChunk, RunID: message.RunID, ChunkID: chunkID}
	}
	h.send(ctx, messages)
	return lambdalog.Completed("eval.prepare.completed", "chunks", len(chunkIDs))
}

func (h *evalHandler) chunk(ctx context.Context, message evals.Message, final bool) lambdalog.Result {
	result, err := h.worker.Chunk(ctx, message.RunID, message.ChunkID, final)
	servicelog.NoteContext(ctx,
		"strings", result.Strings,
		"compared", result.Compared,
		"failure_codes", result.FailureCodes,
		"baseline_calls", result.Usage.Baseline.Calls,
		"candidate_calls", result.Usage.Candidate.Calls,
		"judge_calls", result.Usage.Judge.Calls,
		"input_tokens", result.Usage.Baseline.InputTokens+result.Usage.Candidate.InputTokens+result.Usage.Judge.InputTokens,
		"output_tokens", result.Usage.Baseline.OutputTokens+result.Usage.Candidate.OutputTokens+result.Usage.Judge.OutputTokens,
	)
	switch {
	case err != nil:
		// The error's text may quote customer content. A chunk that is never saved is sent again by
		// the sweep.
		return lambdalog.FailedCode("eval.chunk.failed", "chunk", "database", err).AgainUnless(final)
	case result.Skipped:
		return lambdalog.Skipped("eval.chunk.skipped", "already_ended")
	case !result.Settled:
		// The answers so far are saved; the next delivery asks only for the rest.
		return lambdalog.FailedCode("eval.chunk.failed", "models", "unanswered", nil).AgainUnless(false)
	case result.Summary != nil:
		h.startWaiting(ctx)
		return lambdalog.Completed("eval.run.completed",
			"result", result.Summary.Outcome, "run_strings", result.Summary.Strings, "run_compared", result.Summary.Compared)
	}
	return lambdalog.Completed("eval.chunk.completed")
}

// startWaiting lets the runs that waited for the one that just ended begin. The sweep finds those it
// misses.
func (h *evalHandler) startWaiting(ctx context.Context) {
	ctx = context.WithoutCancel(ctx)
	messages, err := h.worker.StartWaiting(ctx)
	if err != nil {
		h.logger.WarnContext(ctx, "eval.waiting.start_failed", append([]any{"error_code", "database"}, servicelog.ErrorAttrs(err)...)...)
		return
	}
	h.send(ctx, messages)
}

func (h *evalHandler) sweep(ctx context.Context) error {
	var err error
	lambdalog.Invocation(ctx, h.logger, func(ctx context.Context) lambdalog.Result {
		var swept evals.Swept
		swept, err = h.worker.Sweep(ctx)
		h.send(ctx, swept.Resend)
		counts := []any{"chunks_resent", len(swept.Resend), "failed", swept.Failed, "stalled", swept.Stalled}
		if err != nil {
			return lambdalog.FailedCode("eval.sweep.failed", "sweep", "database", err, counts...)
		}
		return lambdalog.Completed("eval.sweep.completed", counts...)
	})
	return err
}

// send queues messages, grouped by run so that one workspace's run does not hold up another's.
// Chunks that could not be sent are found by a later sweep.
func (h *evalHandler) send(ctx context.Context, messages []evals.Message) {
	bodies := map[string][]string{}
	for _, message := range messages {
		body, err := message.Encode()
		if err != nil {
			h.logger.WarnContext(ctx, "eval.message.send_failed", "run_id", message.RunID, "error_code", "encode")
			continue
		}
		bodies[message.RunID] = append(bodies[message.RunID], body)
	}
	for runID, group := range bodies {
		if err := h.queue.Send(ctx, runID, group); err != nil {
			h.logger.WarnContext(ctx, "eval.message.send_failed", "run_id", runID, "messages", len(group), "error_code", "sqs")
		}
	}
}

func (h *evalHandler) retrySoon(ctx context.Context, record events.SQSMessage) {
	if h.retryAfter == nil {
		return
	}
	retryCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), retryWaitTimeout)
	defer cancel()
	if err := h.retryAfter(retryCtx, record.ReceiptHandle, retryWait); err != nil {
		// The message still comes back, after the queue's own wait.
		h.logger.WarnContext(ctx, "eval.message.retry_soon_failed", "error_code", "sqs")
	}
}
