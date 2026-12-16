package main

import (
	"context"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/aws/aws-lambda-go/events"
)

const (
	// chunkTimeout leaves the Lambda's 2-minute timeout room to write what was answered. The
	// queue's visibility timeout (12 minutes) follows from that timeout.
	chunkTimeout       = 90 * time.Second
	settleTimeout      = 20 * time.Second
	resumeTimeout      = 10 * time.Second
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

// chunkSender sends a chunk's message to the queue.
type chunkSender interface {
	Send(ctx context.Context, message chunkMessage) error
}

type chunkHandler struct {
	logger      *slog.Logger
	store       chunkStore
	sender      chunkSender
	translate   translateFunc
	httpClient  *http.Client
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
	message, err := decodeChunkMessage(record.Body)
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
		"workflow_run_id", message.WorkflowRunID,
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
	log = log.With("locale", work.Locale, "round", work.Round)
	if work.Status == "done" || work.Status == "failed" {
		log.InfoContext(ctx, "file_translation.chunk.skipped", "reason", "already_settled")
		return false
	}
	if !holdsLease(work.WorkflowRunID, work.RunStatus, work.JobStatus, work.JobWorkflowRun, message.WorkflowRunID) {
		log.InfoContext(ctx, "file_translation.chunk.skipped", "reason", "stale_run", "job_status", work.JobStatus, "run_status", work.RunStatus)
		return false
	}

	items, err := h.store.PendingStrings(ctx, work)
	if err != nil {
		log.ErrorContext(ctx, "file_translation.chunk.failed", "phase", "load_strings", "error_code", "database")
		return !final
	}

	translateCtx, cancel := context.WithTimeout(ctx, chunkTimeout)
	modelStarted := h.now()
	answers := translateChunk(translateCtx, h.translate, work, items, h.concurrency)
	cancel()
	modelDuration := h.now().Sub(modelStarted)

	// The chunk settles once every string is answered or rejected, or on the last delivery.
	settles := final || len(answers.Unanswered) == 0
	settleCtx, cancelSettle := context.WithTimeout(context.WithoutCancel(ctx), settleTimeout)
	defer cancelSettle()
	result, err := h.store.Settle(settleCtx, chunkOutcome{
		JobID:         work.JobID,
		ChunkID:       work.ChunkID,
		Locale:        work.Locale,
		WorkflowRunID: message.WorkflowRunID,
		Translated:    answers.Translated,
		Failed:        answers.Rejected,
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
	fields := []any{
		"strings", len(items),
		"translated", len(answers.Translated),
		"rejected", len(answers.Rejected),
		"unanswered", len(answers.Unanswered),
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

	if result.NextChunkID != "" {
		next := chunkMessage{JobID: work.JobID, ChunkID: result.NextChunkID, WorkflowRunID: message.WorkflowRunID}
		if err := h.sender.Send(context.WithoutCancel(ctx), next); err != nil {
			// The workflow's periodic check sends chunks that stay sent too long without settling.
			log.WarnContext(ctx, "file_translation.chunk.next_send_failed", "next_chunk_id", result.NextChunkID)
		}
	}
	if result.Settled && result.ChunksTotal > 0 && result.ChunksSettled >= result.ChunksTotal {
		h.resume(ctx, log, result.ResumeURL)
	}
	return false
}

// resume wakes the workflow when the round's last chunk settled. It is best effort: the workflow
// also checks the counts every two minutes.
func (h *chunkHandler) resume(ctx context.Context, log *slog.Logger, url string) {
	if strings.TrimSpace(url) == "" {
		return
	}
	resumeCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), resumeTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(resumeCtx, http.MethodPost, url, strings.NewReader(`{"reason":"round_settled"}`))
	if err != nil {
		log.WarnContext(ctx, "file_translation.run.resume_failed", "error_code", "request")
		return
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := h.httpClient.Do(req)
	if err != nil {
		log.WarnContext(ctx, "file_translation.run.resume_failed", "error_code", "transport")
		return
	}
	_ = resp.Body.Close()
	if resp.StatusCode >= 300 {
		log.WarnContext(ctx, "file_translation.run.resume_failed", "error_code", "status", "status", resp.StatusCode)
		return
	}
	log.InfoContext(ctx, "file_translation.run.resumed")
}

func receiveCountOf(record events.SQSMessage) int {
	count, err := strconv.Atoi(record.Attributes["ApproximateReceiveCount"])
	if err != nil || count < 1 {
		return 1
	}
	return count
}
