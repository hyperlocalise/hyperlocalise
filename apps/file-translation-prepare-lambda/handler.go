package main

import (
	"context"
	"errors"
	"log/slog"
	"strconv"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
)

const (
	// defaultMaxReceives matches the prepare queue's maxReceiveCount: the last delivery fails
	// the job rather than leave it for the sweeper.
	defaultMaxReceives = 2
	// sendBatchSize is how many chunk messages are sent before they are marked sent, so a send
	// that stops part way leaves little for the sweeper to send twice.
	sendBatchSize = 100
)

type batchItemFailure struct {
	ItemIdentifier string `json:"itemIdentifier"`
}

type batchResponse struct {
	BatchItemFailures []batchItemFailure `json:"batchItemFailures"`
}

// runPreparer prepares a job for a run; *preparer is the Postgres one.
type runPreparer interface {
	Prepare(ctx context.Context, message pipeline.PrepareMessage, final bool) (prepareOutcome, error)
	FailRun(ctx context.Context, message pipeline.PrepareMessage, code, text string) error
	MarkChunksSent(ctx context.Context, chunkIDs []string) error
}

type prepareHandler struct {
	logger      *slog.Logger
	prepare     runPreparer
	chunks      pipeline.Queue
	finish      pipeline.Queue
	maxReceives int
	now         func() time.Time
}

func (h *prepareHandler) Handle(ctx context.Context, event events.SQSEvent) (batchResponse, error) {
	failed := make([]batchItemFailure, 0)
	for _, record := range event.Records {
		if retry := h.handleRecord(ctx, record); retry {
			failed = append(failed, batchItemFailure{ItemIdentifier: record.MessageId})
		}
	}
	return batchResponse{BatchItemFailures: failed}, nil
}

// handleRecord prepares one job and reports whether the message should be delivered again.
func (h *prepareHandler) handleRecord(ctx context.Context, record events.SQSMessage) bool {
	started := h.now()
	message, err := pipeline.DecodePrepare(record.Body)
	if err != nil {
		// A message this worker cannot read will never be readable: drop it.
		h.logger.ErrorContext(ctx, "file_translation.prepare.rejected", "message_id", record.MessageId, "reason", "invalid_message")
		return false
	}
	receiveCount := receiveCountOf(record)
	final := receiveCount >= h.maxReceives
	log := h.logger.With("job_id", message.JobID, "run_id", message.RunID, "receive_count", receiveCount)
	log.InfoContext(ctx, "file_translation.prepare.started")

	outcome, err := h.prepare.Prepare(ctx, message, final)
	if err != nil {
		stage, code, text := "prepare", codePrepareFailed, messagePrepareFail
		var staged *stageError
		if errors.As(err, &staged) {
			stage, code, text = staged.Stage, staged.Code, staged.Message
		}
		fields := []any{"phase", stage, "error_code", errorKind(err), "duration_ms", h.now().Sub(started).Milliseconds()}
		if !final {
			log.WarnContext(ctx, "file_translation.prepare.failed", append(fields, "retry", true)...)
			return true
		}
		if failErr := h.prepare.FailRun(context.WithoutCancel(ctx), message, code, text); failErr != nil {
			// The sweeper fails a run left preparing.
			log.ErrorContext(ctx, "file_translation.prepare.fail_job_failed", "error_code", errorKind(failErr))
		}
		log.ErrorContext(ctx, "file_translation.prepare.failed", append(fields, "retry", false, "job_failure_code", code)...)
		return false
	}

	switch outcome.Status {
	case outcomeSkipped, outcomeCancelled:
		log.InfoContext(ctx, "file_translation.prepare.skipped", "reason", outcome.Reason)
		return false
	case outcomeFailed:
		log.WarnContext(ctx, "file_translation.prepare.failed", "phase", "refused", "job_failure_code", outcome.Reason,
			"retry", false, "duration_ms", h.now().Sub(started).Milliseconds())
		return false
	}

	sent := h.sendChunks(ctx, log, message, outcome)
	if outcome.FinishRequested {
		h.sendFinish(ctx, log, message, outcome.OrganizationID)
	}
	log.InfoContext(ctx, "file_translation.prepare.completed",
		"strings", outcome.StringCount,
		"locales", outcome.LocaleCount,
		"failed_locales", outcome.FailedLocaleCount,
		"reused", outcome.ReusedCount,
		"pending", outcome.PendingCount,
		"chunks", len(outcome.ChunkIDs),
		"chunks_sent", sent,
		"finish_requested", outcome.FinishRequested,
		"extract_ms", outcome.ExtractDuration.Milliseconds(),
		"match_ms", outcome.MatchDuration.Milliseconds(),
		"commit_ms", outcome.CommitDuration.Milliseconds(),
		"duration_ms", h.now().Sub(started).Milliseconds(),
	)
	return false
}

// sendChunks sends every chunk's message, grouped by workspace, and marks them sent. The plan is
// committed: a send that fails is left to the sweeper, which sends chunks never marked sent.
func (h *prepareHandler) sendChunks(ctx context.Context, log *slog.Logger, message pipeline.PrepareMessage, outcome prepareOutcome) int {
	ctx = context.WithoutCancel(ctx)
	sent := 0
	for offset := 0; offset < len(outcome.ChunkIDs); offset += sendBatchSize {
		batch := outcome.ChunkIDs[offset:min(offset+sendBatchSize, len(outcome.ChunkIDs))]
		bodies := make([]string, 0, len(batch))
		for _, chunkID := range batch {
			body, err := pipeline.Encode(pipeline.ChunkMessage{JobID: message.JobID, ChunkID: chunkID, RunID: message.RunID})
			if err != nil {
				log.WarnContext(ctx, "file_translation.prepare.send_failed", "queue", "chunk", "chunks_sent", sent, "error_code", "encode")
				return sent
			}
			bodies = append(bodies, body)
		}
		if err := h.chunks.Send(ctx, outcome.OrganizationID, bodies); err != nil {
			log.WarnContext(ctx, "file_translation.prepare.send_failed", "queue", "chunk", "chunks_sent", sent, "error_code", "sqs")
			return sent
		}
		sent += len(batch)
		if err := h.prepare.MarkChunksSent(ctx, batch); err != nil {
			// The chunks were sent; the sweeper may send them again, which the chunk Lambda
			// tolerates.
			log.WarnContext(ctx, "file_translation.prepare.mark_sent_failed", "error_code", errorKind(err))
		}
	}
	return sent
}

func (h *prepareHandler) sendFinish(ctx context.Context, log *slog.Logger, message pipeline.PrepareMessage, organizationID string) {
	body, err := pipeline.Encode(pipeline.FinishMessage{JobID: message.JobID, RunID: message.RunID})
	if err == nil {
		err = h.finish.Send(context.WithoutCancel(ctx), organizationID, []string{body})
	}
	if err != nil {
		// The finish request is saved: the sweeper sends it again.
		log.WarnContext(ctx, "file_translation.prepare.send_failed", "queue", "finish")
		return
	}
	log.InfoContext(ctx, "file_translation.run.finish_requested")
}

func receiveCountOf(record events.SQSMessage) int {
	count, err := strconv.Atoi(record.Attributes["ApproximateReceiveCount"])
	if err != nil || count < 1 {
		return 1
	}
	return count
}
