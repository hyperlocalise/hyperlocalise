package main

import (
	"context"
	"log/slog"
	"slices"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/chunktranslate"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/answercheck"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
)

const (
	// chunkTimeout leaves the Lambda's 2-minute timeout room to write what was answered.
	chunkTimeout = 90 * time.Second
	// queueRetryWait is the queue's visibility timeout, which follows from the Lambda's timeout:
	// a message that fails comes back this long after it was received.
	queueRetryWait = 12 * time.Minute
	// shortRetryWait is the wait before the second attempt when the model's errors usually pass
	// quickly. The first attempt already waited between its calls (chunktranslate). The third
	// attempt keeps the queue's wait, to outlast a longer outage.
	shortRetryWait = 30 * time.Second
	// examplesTimeout bounds the search for similar translations, which counts towards chunkTimeout.
	examplesTimeout    = 15 * time.Second
	retrySoonTimeout   = 3 * time.Second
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
	// finish is the finish queue, sent to when the job has more finished strings to save, and once
	// its last chunk settles.
	finish      pipeline.Queue
	translate   translateFunc
	concurrency int
	maxReceives int
	// retrySoon makes a message come back after wait instead of the queue's own wait. It is nil
	// when the worker is not set up to change it.
	retrySoon func(ctx context.Context, receiptHandle string, wait time.Duration) error
	now       func() time.Time
}

func (h *chunkHandler) Handle(ctx context.Context, event events.SQSEvent) (batchResponse, error) {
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

// handleRecord translates one chunk. The result says whether the message should be delivered again.
func (h *chunkHandler) handleRecord(ctx context.Context, record events.SQSMessage) lambdalog.Result {
	received := h.now()
	message, err := pipeline.DecodeChunk(record.Body)
	if err != nil {
		// A message this worker cannot read will never be readable: drop it.
		return lambdalog.Rejected("file_translation.chunk.rejected", "invalid_message")
	}
	servicelog.Identify(ctx, "job_id", message.JobID, "run_id", message.RunID, "chunk_id", message.ChunkID)
	final := lambdalog.ReceiveCount(record) >= h.maxReceives

	work, found, err := h.store.LoadChunk(ctx, message.ChunkID)
	if err != nil {
		return chunkFailed("load", "database", err).AgainUnless(final)
	}
	if !found || work.JobID != message.JobID {
		return chunkSkipped("not_found")
	}
	servicelog.Identify(ctx,
		"organization_id", work.OrganizationID,
		"project_id", work.ProjectID,
		"stored_file_id", work.StoredFileID,
		"source_file_id", work.SourceFileID,
	)
	servicelog.NoteContext(ctx, "locale", work.Locale, "model", work.Model)
	if work.Status == "done" || work.Status == "failed" {
		return chunkSkipped("already_settled")
	}
	if !pipeline.HoldsLease(work.RunID, work.RunStatus, work.JobStatus, work.JobRunID, message.RunID, pipeline.RunTranslating) {
		return chunkSkipped("stale_run", "job_status", work.JobStatus, "run_status", work.RunStatus)
	}

	if err := h.store.MarkReceived(ctx, work.ChunkID); err != nil {
		// Only the sweeper reads it; translating goes on.
		h.logger.WarnContext(ctx, "file_translation.chunk.mark_received_failed",
			append([]any{"error_code", "database"}, servicelog.ErrorAttrs(err)...)...)
	}

	items, err := h.store.PendingStrings(ctx, work)
	if err != nil {
		return chunkFailed("load_strings", "database", err).AgainUnless(final)
	}

	modelStarted := h.now()
	var answers chunkResult
	if work.AIDisabledBy != aipolicy.On {
		answers = refuseStrings(items, aipolicy.CodeDisabled)
	} else {
		translateCtx, cancel := context.WithTimeout(ctx, chunkTimeout)
		h.addExamples(translateCtx, work, items)
		modelStarted = h.now()
		answers = chunktranslate.Run(translateCtx, h.translateWhileOn(work), h.translation(work), items, h.concurrency)
		cancel()
	}
	modelDuration := h.now().Sub(modelStarted)

	counts := map[string]int{}
	for _, decision := range answers.Decisions {
		counts[decision.Status]++
	}
	// The model has been paid for: its use is logged whatever happens next.
	servicelog.NoteContext(ctx,
		"strings", len(items),
		"accepted", counts["accepted"],
		"review", counts["review"],
		"held", counts["held"],
		"failed", counts["failed"],
		"unanswered", answers.Unanswered,
		"model_calls", answers.Asked,
		"model_answers", answers.Answers,
		"input_tokens", answers.InputTokens,
		"output_tokens", answers.OutputTokens,
		"model_ms", modelDuration.Milliseconds(),
	)

	noteModelFailure(ctx, answers)

	// The chunk settles once every string has a final answer, or on the last delivery.
	settles := final || answers.Unanswered == 0
	var retry *chunkRetry
	if !settles {
		retry = h.planRetry(ctx, record, received, answers.UnansweredCodes)
	}
	settleCtx, cancelSettle := context.WithTimeout(context.WithoutCancel(ctx), settleTimeout)
	defer cancelSettle()
	result, err := h.store.Settle(settleCtx, chunkOutcome{
		JobID:         work.JobID,
		ChunkID:       work.ChunkID,
		Locale:        work.Locale,
		RunID:         message.RunID,
		Decisions:     answers.Decisions,
		Unanswered:    answers.UnansweredCodes,
		RetryFeedback: answers.Feedback,
		Final:         settles,
		Retry:         retry,
		InputTokens:   answers.InputTokens,
		OutputTokens:  answers.OutputTokens,
	})
	if err != nil {
		return chunkFailed("settle", "database", err).AgainUnless(final)
	}
	if !result.Lease {
		return chunkSkipped("stale_run_at_settle")
	}
	servicelog.NoteContext(ctx,
		"settled", result.Settled,
		"chunks_settled", result.ChunksSettled,
		"chunks_total", result.ChunksTotal,
		"progress_events", result.ProgressEvents,
		"retry_events", result.RetryEvents,
		"finish_requested", result.FinishRequested,
		"save_requested", result.SaveRequested,
	)
	if !settles {
		// Answers so far are saved; the next delivery asks only for the rest.
		return chunkFailed("translate", "unanswered", nil).AgainUnless(false)
	}
	if result.FinishRequested || result.SaveRequested {
		h.sendFinish(ctx, work.JobID, message.RunID, result.OrganizationID)
	}
	if result.ChunkFailed {
		return chunkFailed("translate", "no_answers", nil)
	}
	return lambdalog.Completed("file_translation.chunk.completed")
}

// translation is the work with every answer that is not a translation logged.
func (h *chunkHandler) translation(work chunkWork) chunktranslate.Work {
	translation := work.translation()
	translation.Rejected = func(ctx context.Context, r chunktranslate.Rejection) {
		answercheck.Rejected{
			Flow: answercheck.FlowFileJob, Reason: r.Reason, Locale: work.Locale, Key: r.Key,
			Model: work.Model, ResponseModel: r.Response.Model, StopReason: r.Response.StopReason,
			Attempt: r.Attempt, Final: r.Final,
		}.Log(ctx, h.logger)
	}
	return translation
}

// addExamples gives each string the similar translations the model sees with it, when the project
// asks for them. They only help: when the search fails, the strings are translated without.
func (h *chunkHandler) addExamples(ctx context.Context, work chunkWork, items []pendingString) {
	if !work.MemoryExamples || work.ProjectID == "" || len(items) == 0 {
		return
	}
	searchCtx, cancel := context.WithTimeout(ctx, examplesTimeout)
	defer cancel()
	started := h.now()
	examples, err := h.store.Examples(searchCtx, work, items)
	if err != nil {
		h.logger.WarnContext(ctx, "file_translation.chunk.examples_failed",
			append([]any{"error_code", "database"}, servicelog.ErrorAttrs(err)...)...)
		return
	}
	withExamples := 0
	for i := range items {
		// A saved translation that is not in the language would teach the model to answer alike.
		items[i].Examples = slices.DeleteFunc(examples[i], func(example promptctx.TranslationExample) bool {
			return answercheck.Check(answercheck.Input{Locale: work.Locale, Source: example.Source, Text: example.Target}) != nil
		})
		if len(items[i].Examples) > 0 {
			withExamples++
		}
	}
	// The editor's record of them must not hold up the translation either.
	if err := h.store.SaveExamples(searchCtx, work, items); err != nil {
		h.logger.WarnContext(ctx, "file_translation.chunk.examples_not_saved",
			append([]any{"error_code", "database"}, servicelog.ErrorAttrs(err)...)...)
	}
	servicelog.NoteContext(ctx, "strings_with_examples", withExamples, "examples_ms", h.now().Sub(started).Milliseconds())
}

// planRetry says why the chunk is tried again and when. The first retry comes sooner when every
// unanswered string hit an error that usually passes quickly.
func (h *chunkHandler) planRetry(ctx context.Context, record events.SQSMessage, received time.Time, unanswered map[string]string) *chunkRetry {
	attempt := lambdalog.ReceiveCount(record)
	counts := joblifecycle.FailureCounts{}
	transient := len(unanswered) > 0
	for _, code := range unanswered {
		counts[code]++
		transient = transient && translator.Failure{Code: translator.FailureCode(code)}.Transient()
	}
	retry := &chunkRetry{
		Cause:         counts.Main(),
		Attempt:       attempt + 1,
		MaxAttempts:   h.maxReceives,
		NextAttemptAt: received.Add(queueRetryWait),
	}
	if retry.Cause == "" {
		retry.Cause = joblifecycle.CauseNoAnswer
	}
	if h.retrySoon == nil || !transient || attempt > 1 {
		return retry
	}
	soonCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), retrySoonTimeout)
	defer cancel()
	if err := h.retrySoon(soonCtx, record.ReceiptHandle, shortRetryWait); err != nil {
		// The message still comes back, after the queue's own wait.
		h.logger.WarnContext(ctx, "file_translation.chunk.retry_soon_failed", "error_code", "sqs")
		return retry
	}
	retry.NextAttemptAt = h.now().Add(shortRetryWait)
	return retry
}

// noteModelFailure adds why strings failed to the chunk's log line: codes and counts, with the
// status and the provider's request ID of one failed call. The provider's message may quote
// customer content, so it is left out.
func noteModelFailure(ctx context.Context, answers chunkResult) {
	codes := map[string]int{}
	for _, decision := range answers.Decisions {
		if decision.FailureCode != "" {
			codes[decision.FailureCode]++
		}
	}
	for _, code := range answers.UnansweredCodes {
		codes[code]++
	}
	if len(codes) == 0 {
		return
	}
	servicelog.NoteContext(ctx, "failure_codes", codes)
	if answers.Failure.Code == "" {
		return
	}
	servicelog.NoteContext(ctx, "model_failure_code", string(answers.Failure.Code))
	if answers.Failure.HTTPStatus != 0 {
		servicelog.NoteContext(ctx, "model_http_status", answers.Failure.HTTPStatus)
	}
	if answers.Failure.RequestID != "" {
		servicelog.NoteContext(ctx, "model_request_id", answers.Failure.RequestID)
	}
}

// sendFinish asks the finish Lambda to look at the job: it saves what is finished so far, or
// finishes the job once its run says so.
func (h *chunkHandler) sendFinish(ctx context.Context, jobID, runID, organizationID string) {
	body, err := pipeline.Encode(pipeline.FinishMessage{Version: pipeline.MessageVersion, JobID: jobID, RunID: runID})
	if err == nil {
		err = h.finish.Send(context.WithoutCancel(ctx), organizationID, []string{body})
	}
	if err != nil {
		// The finish request is saved: the sweeper sends it again. A lost request to save is made up
		// for by the next one, or when the job finishes.
		h.logger.WarnContext(ctx, "file_translation.run.finish_send_failed", "error_code", "sqs")
	}
}

// translateWhileOn reads the switches before every call to the model, so that a chunk in progress
// stops at its next call: the next string, retry or correction.
func (h *chunkHandler) translateWhileOn(work chunkWork) translateFunc {
	return func(ctx context.Context, req translator.Request) (string, error) {
		disabledBy, err := h.store.AIDisabledBy(ctx, work)
		if err != nil {
			return "", err
		}
		if disabledBy != aipolicy.On {
			return "", chunktranslate.ErrAIDisabled
		}
		return h.translate(ctx, req)
	}
}

// refuseStrings fails every pending string without asking the model.
func refuseStrings(items []pendingString, code string) chunkResult {
	var result chunkResult
	for _, item := range items {
		result.Decisions = append(result.Decisions, segmentDecision{Key: item.Key, Status: promptctx.SegmentFailed, FailureCode: code})
	}
	return result
}

func chunkSkipped(reason string, attrs ...any) lambdalog.Result {
	return lambdalog.Skipped("file_translation.chunk.skipped", reason, attrs...)
}

// chunkFailed logs a code: the error's text may quote customer content.
func chunkFailed(phase, code string, err error) lambdalog.Result {
	return lambdalog.FailedCode("file_translation.chunk.failed", phase, code, err)
}
