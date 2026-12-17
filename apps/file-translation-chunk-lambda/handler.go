package main

import (
	"context"
	"log/slog"
	"strconv"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
)

const (
	// chunkTimeout leaves the Lambda's 2-minute timeout room to write what was answered. The
	// queue's visibility timeout (12 minutes) follows from that timeout.
	chunkTimeout       = 90 * time.Second
	settleTimeout      = 20 * time.Second
	defaultConcurrency = 8
	// defaultMaxReceives matches the queue's maxReceiveCount: the last delivery settles the
	// chunk whatever happens, so the job never waits on a chunk the queue has given up on.
	defaultMaxReceives = 3
)

type batchItemFailure struct {
	ItemIdentifier string `json:"itemIdentifier"`
}

type batchResponse struct {
	BatchItemFailures []batchItemFailure `json:"batchItemFailures"`
}

type chunkHandler struct {
	logger *slog.Logger
	store  chunkStore
	// finish is the finish queue, sent to once the job's last chunk settles.
	finish      pipeline.Queue
	translate   translateFunc
	concurrency int
	maxReceives int
	now         func() time.Time
}

func (h *chunkHandler) Handle(ctx context.Context, event events.SQSEvent) (batchResponse, error) {
	failed := make([]batchItemFailure, 0)
	for _, record := range event.Records {
		if retry := h.handleRecord(ctx, record); retry {
			failed = append(failed, batchItemFailure{ItemIdentifier: record.MessageId})
		}
	}
	return batchResponse{BatchItemFailures: failed}, nil
}

// handleRecord translates one chunk and reports whether the message should be delivered again.
func (h *chunkHandler) handleRecord(ctx context.Context, record events.SQSMessage) bool {
	started := h.now()
	message, err := pipeline.DecodeChunk(record.Body)
	if err != nil {
		// A message this worker cannot read will never be readable: drop it.
		h.logger.ErrorContext(ctx, "file_translation.chunk.rejected", "message_id", record.MessageId, "reason", "invalid_message")
		return false
	}
	receiveCount := receiveCountOf(record)
	final := receiveCount >= h.maxReceives
	log := h.logger.With(
		"job_id", message.JobID,
		"chunk_id", message.ChunkID,
		"run_id", message.RunID,
		"receive_count", receiveCount,
	)

	work, found, err := h.store.LoadChunk(ctx, message.ChunkID)
	if err != nil {
		log.ErrorContext(ctx, "file_translation.chunk.failed", "phase", "load", "error_code", "database")
		return !final
	}
	if !found || work.JobID != message.JobID {
		log.InfoContext(ctx, "file_translation.chunk.skipped", "reason", "not_found")
		return false
	}
	log = log.With("locale", work.Locale)
	if work.Status == "done" || work.Status == "failed" {
		log.InfoContext(ctx, "file_translation.chunk.skipped", "reason", "already_settled")
		return false
	}
	if !pipeline.HoldsLease(work.RunID, work.RunStatus, work.JobStatus, work.JobRunID, message.RunID, pipeline.RunTranslating) {
		log.InfoContext(ctx, "file_translation.chunk.skipped", "reason", "stale_run", "job_status", work.JobStatus, "run_status", work.RunStatus)
		return false
	}

	if err := h.store.MarkReceived(ctx, work.ChunkID); err != nil {
		// Only the sweeper reads it; translating goes on.
		log.WarnContext(ctx, "file_translation.chunk.mark_received_failed", "error_code", "database")
	}

	items, err := h.store.PendingStrings(ctx, work)
	if err != nil {
		log.ErrorContext(ctx, "file_translation.chunk.failed", "phase", "load_strings", "error_code", "database")
		return !final
	}

	translateCtx, cancel := context.WithTimeout(ctx, chunkTimeout)
	modelStarted := h.now()
	answers := translateAndReview(translateCtx, h.translate, work, items, h.concurrency)
	cancel()
	modelDuration := h.now().Sub(modelStarted)

	// The chunk settles once every string has a final answer, or on the last delivery.
	settles := final || answers.Unanswered == 0
	settleCtx, cancelSettle := context.WithTimeout(context.WithoutCancel(ctx), settleTimeout)
	defer cancelSettle()
	result, err := h.store.Settle(settleCtx, chunkOutcome{
		JobID:         work.JobID,
		ChunkID:       work.ChunkID,
		Locale:        work.Locale,
		RunID:         message.RunID,
		Decisions:     answers.Decisions,
		RetryFeedback: answers.Feedback,
		Final:         settles,
		InputTokens:   answers.InputTokens,
		OutputTokens:  answers.OutputTokens,
	})
	if err != nil {
		log.ErrorContext(ctx, "file_translation.chunk.failed", "phase", "settle", "error_code", "database")
		return !final
	}
	if !result.Lease {
		log.InfoContext(ctx, "file_translation.chunk.skipped", "reason", "stale_run_at_settle")
		return false
	}

	queueWaitMs := int64(0)
	if work.SentAtUnixMilli > 0 {
		queueWaitMs = started.UnixMilli() - work.SentAtUnixMilli
	}
	counts := map[string]int{}
	for _, decision := range answers.Decisions {
		counts[decision.Status]++
	}
	fields := []any{
		"strings", len(items),
		"accepted", counts["accepted"],
		"review", counts["review"],
		"held", counts["held"],
		"failed", counts["failed"],
		"unanswered", answers.Unanswered,
		"model_calls", answers.Asked,
		"input_tokens", answers.InputTokens,
		"output_tokens", answers.OutputTokens,
		"model_ms", modelDuration.Milliseconds(),
		"queue_wait_ms", queueWaitMs,
		"duration_ms", h.now().Sub(started).Milliseconds(),
		"settled", result.Settled,
		"chunks_settled", result.ChunksSettled,
		"chunks_total", result.ChunksTotal,
		"progress_events", result.ProgressEvents,
	}
	if !settles {
		// Answers so far are saved; the next delivery asks only for the rest.
		log.WarnContext(ctx, "file_translation.chunk.failed", append(fields, "phase", "translate", "error_code", "unanswered")...)
		return true
	}
	if result.ChunkFailed {
		log.WarnContext(ctx, "file_translation.chunk.failed", append(fields, "phase", "translate", "error_code", "no_answers")...)
	} else {
		log.InfoContext(ctx, "file_translation.chunk.completed", fields...)
	}

	if result.FinishRequested {
		body, err := pipeline.Encode(pipeline.FinishMessage{Version: pipeline.MessageVersion, JobID: work.JobID, RunID: message.RunID})
		if err == nil {
			err = h.finish.Send(context.WithoutCancel(ctx), result.OrganizationID, []string{body})
		}
		if err != nil {
			// The finish request is saved: the sweeper sends it again.
			log.WarnContext(ctx, "file_translation.run.finish_send_failed")
		} else {
			log.InfoContext(ctx, "file_translation.run.finish_requested")
		}
	}
	return false
}

func receiveCountOf(record events.SQSMessage) int {
	count, err := strconv.Atoi(record.Attributes["ApproximateReceiveCount"])
	if err != nil || count < 1 {
		return 1
	}
	return count
}
