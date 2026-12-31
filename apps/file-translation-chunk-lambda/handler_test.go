package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/chunktranslate"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
)

type fakeStore struct {
	// AI is switched off after this many reads of the switch; 0 leaves it on.
	offAfterReads   int
	policyReads     int
	policyErr       error
	mu              sync.Mutex
	work            chunkWork
	found           bool
	items           []pendingString
	result          settleResult
	received        int
	outcomes        []chunkOutcome
	examples        [][]promptctx.TranslationExample
	examplesErr     error
	saveExamplesErr error
	savedExamples   int
	exampleReads    int
}

func (s *fakeStore) LoadChunk(context.Context, string) (chunkWork, bool, error) {
	return s.work, s.found, nil
}

func (s *fakeStore) MarkReceived(context.Context, string) error {
	s.received++
	return nil
}

func (s *fakeStore) PendingStrings(context.Context, chunkWork) ([]pendingString, error) {
	return s.items, nil
}

func (s *fakeStore) Examples(context.Context, chunkWork, []pendingString) ([][]promptctx.TranslationExample, error) {
	s.exampleReads++
	return s.examples, s.examplesErr
}

func (s *fakeStore) SaveExamples(_ context.Context, _ chunkWork, items []pendingString) error {
	for _, item := range items {
		s.savedExamples += len(item.Examples)
	}
	return s.saveExamplesErr
}

func (s *fakeStore) AIDisabledBy(context.Context, chunkWork) (aipolicy.DisabledBy, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.policyReads++
	if s.offAfterReads > 0 && s.policyReads > s.offAfterReads {
		return aipolicy.Project, nil
	}
	return aipolicy.On, s.policyErr
}

func (s *fakeStore) Settle(_ context.Context, outcome chunkOutcome) (settleResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.outcomes = append(s.outcomes, outcome)
	return s.result, nil
}

type fakeQueue struct {
	mu     sync.Mutex
	groups []string
	bodies []string
}

func (q *fakeQueue) Send(_ context.Context, groupID string, bodies []string) error {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.groups = append(q.groups, groupID)
	q.bodies = append(q.bodies, bodies...)
	return nil
}

func init() {
	chunktranslate.Sleep = func(context.Context, time.Duration) error { return nil }
}

func testWork() chunkWork {
	return chunkWork{
		JobID:   "job-1",
		ChunkID: "11111111-1111-1111-1111-111111111111",
		Locale:  "fr-FR",
		Status:  "queued",
		Prompt: promptctx.ChunkPrompt{
			Context:     promptctx.SandboxContext{ProjectName: "Shop"},
			Locale:      "fr-FR",
			SourceTexts: []string{"Hello", "Goodbye"},
		},
		RunID:           "ftp-1",
		RunStatus:       "translating",
		JobStatus:       "running",
		JobRunID:        "ftp-1",
		OrganizationID:  "org-1",
		Model:           "openai/gpt-test",
		SourceLocale:    "en-US",
		SourceExtension: ".json",
		ProjectID:       "project-1",
		StoredFileID:    "stored-1",
		SourceFileID:    "source-1",
	}
}

func testHandler(store chunkStore, finish *fakeQueue, translate translateFunc, logs *bytes.Buffer) *chunkHandler {
	return &chunkHandler{
		logger:      slog.New(slog.NewJSONHandler(logs, nil)),
		store:       store,
		finish:      finish,
		translate:   translate,
		concurrency: 4,
		maxReceives: 3,
		now:         time.Now,
	}
}

func record(body string, receiveCount string) events.SQSMessage {
	return events.SQSMessage{
		MessageId:  "msg-1",
		Body:       body,
		Attributes: map[string]string{"ApproximateReceiveCount": receiveCount},
	}
}

const validBody = `{"version":1,"jobId":"job-1","chunkId":"11111111-1111-1111-1111-111111111111","workflowRunId":"ftp-1"}`

func decisionsByKey(outcome chunkOutcome) map[string]segmentDecision {
	out := map[string]segmentDecision{}
	for _, decision := range outcome.Decisions {
		out[decision.Key] = decision
	}
	return out
}

func TestHandleSendsTheJobOnWhenThereIsSomethingToSave(t *testing.T) {
	for want, result := range map[int]settleResult{
		0: {Lease: true, Settled: true},
		1: {Lease: true, Settled: true, SaveRequested: true},
	} {
		store := &fakeStore{work: testWork(), found: true, items: []pendingString{{Key: "a", SourceText: "Hello"}}, result: result}
		finish := &fakeQueue{}
		handler := testHandler(store, finish, func(context.Context, translator.Request) (string, error) { return "Bonjour", nil }, &bytes.Buffer{})
		if _, err := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}}); err != nil {
			t.Fatal(err)
		}
		if len(finish.bodies) != want {
			t.Fatalf("%+v: sent %v", result, finish.bodies)
		}
	}
}

func TestHandleTranslatesSettlesAndRequestsFinish(t *testing.T) {
	store := &fakeStore{
		work:   testWork(),
		found:  true,
		items:  []pendingString{{Key: "a", SourceText: "Hello"}, {Key: "b", SourceText: "Goodbye"}},
		result: settleResult{Lease: true, Settled: true, ChunksSettled: 4, ChunksTotal: 4, FinishRequested: true, OrganizationID: "org-1"},
	}
	finish := &fakeQueue{}
	var logs bytes.Buffer
	var prompts sync.Map
	handler := testHandler(store, finish, func(_ context.Context, req translator.Request) (string, error) {
		prompts.Store(req.Source, req)
		return "fr:" + req.Source, nil
	}, &logs)

	response, err := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}})
	if err != nil {
		t.Fatal(err)
	}
	if len(response.BatchItemFailures) != 0 {
		t.Fatalf("expected no retries, got %v", response.BatchItemFailures)
	}
	if store.received != 1 {
		t.Fatalf("expected the chunk to be marked received, got %d", store.received)
	}
	if len(store.outcomes) != 1 || !store.outcomes[0].Final {
		t.Fatalf("expected one final settle, got %+v", store.outcomes)
	}
	got := decisionsByKey(store.outcomes[0])
	if got["a"].Text != "fr:Hello" || got["a"].Status != "accepted" || got["b"].Text != "fr:Goodbye" || got["a"].Asked != 1 {
		t.Fatalf("unexpected decisions %+v", got)
	}
	if len(finish.bodies) != 1 || finish.groups[0] != "org-1" ||
		finish.bodies[0] != `{"version":1,"jobId":"job-1","runId":"ftp-1"}` {
		t.Fatalf("expected one finish message, got %v %v", finish.groups, finish.bodies)
	}
	value, _ := prompts.Load("Hello")
	req := value.(translator.Request)
	if req.SystemPrompt != promptctx.BuildChunkPrompt(testWork().Prompt) || req.UserPrompt != "Translate from en-US to fr-FR.\n\nHello" || req.RuntimeContext != "Entry key: a" {
		t.Fatalf("unexpected request %+v", req)
	}
	var entry map[string]any
	if err := json.Unmarshal(logs.Bytes(), &entry); err != nil {
		t.Fatalf("expected one log line, got %s", logs.String())
	}
	for key, want := range map[string]any{
		"event": "file_translation.chunk.completed", "finish_requested": true, "accepted": 2.0,
		"organization_id": "org-1", "project_id": "project-1", "stored_file_id": "stored-1", "source_file_id": "source-1",
		"job_id": "job-1", "run_id": "ftp-1", "chunk_id": testWork().ChunkID,
	} {
		if entry[key] != want {
			t.Fatalf("expected %s=%v, got %s", key, want, logs.String())
		}
	}
	if strings.Contains(logs.String(), "Hello") || strings.Contains(logs.String(), "fr:") {
		t.Fatalf("logs must not carry text: %s", logs.String())
	}
}

func TestHandleSendsGlossaryMissesBackOnceWithFeedback(t *testing.T) {
	work := testWork()
	forbidden := false
	work.Prompt.Context.GlossaryTerms = []promptctx.GlossaryTerm{{SourceTerm: "cart", TargetTerm: "panier", TargetLocale: "fr-FR", Forbidden: &forbidden}}
	// The feedback names the term; the first prompt's own context does not (its sources don't use it).
	work.Prompt.SourceTexts = []string{"Hello"}
	store := &fakeStore{
		work:   work,
		found:  true,
		items:  []pendingString{{Key: "a", SourceText: "Your cart"}, {Key: "b", SourceText: "Your basket cart"}},
		result: settleResult{Lease: true, Settled: true, ChunksSettled: 1, ChunksTotal: 2},
	}
	var calls atomic.Int32
	var retryPrompt atomic.Value
	var logs bytes.Buffer
	handler := testHandler(store, &fakeQueue{}, func(_ context.Context, req translator.Request) (string, error) {
		calls.Add(1)
		if req.Source == "Your cart" && strings.Contains(req.SystemPrompt, "panier") {
			retryPrompt.Store(req.SystemPrompt)
			return "Votre panier", nil
		}
		if req.Source == "Your basket cart" {
			return "Votre panier", nil
		}
		return "Votre chariot", nil
	}, &logs)

	_, _ = handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}})
	got := decisionsByKey(store.outcomes[0])
	if got["a"].Status != "accepted" || got["a"].Text != "Votre panier" || !got["a"].GlossaryRetried || got["a"].Asked != 2 {
		t.Fatalf("expected the miss to be fixed on the retry, got %+v", got["a"])
	}
	if got["b"].Status != "accepted" || got["b"].Asked != 1 {
		t.Fatalf("expected the clean answer accepted first time, got %+v", got["b"])
	}
	if len(store.outcomes[0].RetryFeedback) == 0 || retryPrompt.Load() == nil {
		t.Fatalf("expected retry feedback in the prompt, got %+v", store.outcomes[0].RetryFeedback)
	}
	if calls.Load() != 3 {
		t.Fatalf("expected three model calls, got %d", calls.Load())
	}
}

func TestHandleSendsAGlossaryMissForReviewAfterTheRetry(t *testing.T) {
	work := testWork()
	forbidden := false
	work.Prompt.Context.GlossaryTerms = []promptctx.GlossaryTerm{{SourceTerm: "cart", TargetTerm: "panier", TargetLocale: "fr-FR", Forbidden: &forbidden}}
	store := &fakeStore{work: work, found: true, items: []pendingString{{Key: "a", SourceText: "Your cart"}}, result: settleResult{Lease: true, Settled: true}}
	var logs bytes.Buffer
	handler := testHandler(store, &fakeQueue{}, func(context.Context, translator.Request) (string, error) {
		return "Votre chariot", nil
	}, &logs)
	_, _ = handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}})
	if got := decisionsByKey(store.outcomes[0])["a"]; got.Status != "review" || got.Text != "Votre chariot" || got.Asked != 2 {
		t.Fatalf("expected review after one retry, got %+v", got)
	}

	work.StrictTerminology = true
	store = &fakeStore{work: work, found: true, items: []pendingString{{Key: "a", SourceText: "Your cart"}}, result: settleResult{Lease: true, Settled: true}}
	handler = testHandler(store, &fakeQueue{}, func(context.Context, translator.Request) (string, error) {
		return "Votre chariot", nil
	}, &logs)
	_, _ = handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}})
	if got := decisionsByKey(store.outcomes[0])["a"]; got.Status != "held" || got.Text != "Your cart" || !got.FromSource {
		t.Fatalf("expected strict terminology to hold the string with its source, got %+v", got)
	}
}

func TestHandleRetriesUnansweredStringsBeforeTheLastDelivery(t *testing.T) {
	store := &fakeStore{
		work:   testWork(),
		found:  true,
		items:  []pendingString{{Key: "a", SourceText: "Hello"}, {Key: "b", SourceText: "Goodbye"}},
		result: settleResult{Lease: true},
	}
	var logs bytes.Buffer
	handler := testHandler(store, &fakeQueue{}, func(_ context.Context, req translator.Request) (string, error) {
		if req.Source == "Goodbye" {
			return "", &translator.ResponseError{Code: translator.FailureUnavailable, StatusCode: 503}
		}
		return "Bonjour", nil
	}, &logs)

	response, _ := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}})
	if len(response.BatchItemFailures) != 1 {
		t.Fatalf("expected the message to be retried, got %v", response.BatchItemFailures)
	}
	outcome := store.outcomes[0]
	got := decisionsByKey(outcome)
	if !strings.Contains(logs.String(), `"level":"WARN"`) || !strings.Contains(logs.String(), `"retry":true`) {
		t.Fatalf("expected a warning for a failure that is retried, got %s", logs.String())
	}
	if outcome.Final || got["a"].Text != "Bonjour" || len(outcome.Decisions) != 1 {
		t.Fatalf("expected the answer saved without settling, got %+v", outcome)
	}
	if len(outcome.Unanswered) != 1 || outcome.Unanswered["b"] != "model_unavailable" {
		t.Fatalf("expected why b has no answer, got %+v", outcome.Unanswered)
	}
	if !strings.Contains(logs.String(), `"failure_codes":{"model_unavailable":1}`) || !strings.Contains(logs.String(), `"model_http_status":503`) {
		t.Fatalf("expected the reason in the log line, got %s", logs.String())
	}
}

func TestHandlePlansTheNextAttempt(t *testing.T) {
	now := time.Date(2026, 12, 23, 10, 0, 0, 0, time.UTC)
	cases := []struct {
		name       string
		receives   string
		code       translator.FailureCode
		noQueue    bool
		queueErr   error
		wantCalled bool
		want       chunkRetry
	}{
		{name: "a busy provider is tried again soon", receives: "1", code: translator.FailureRateLimited, wantCalled: true, want: chunkRetry{"model_rate_limited", 2, 3, now.Add(shortRetryWait)}},
		{name: "the last attempt keeps the queue's wait", receives: "2", code: translator.FailureRateLimited, want: chunkRetry{"model_rate_limited", 3, 3, now.Add(queueRetryWait)}},
		{name: "another error keeps the queue's wait", receives: "1", code: translator.FailureRequestRejected, want: chunkRetry{"model_request_rejected", 2, 3, now.Add(queueRetryWait)}},
		{name: "not set up to change the wait", receives: "1", code: translator.FailureRateLimited, noQueue: true, want: chunkRetry{"model_rate_limited", 2, 3, now.Add(queueRetryWait)}},
		{name: "the queue refuses the change", receives: "1", code: translator.FailureRateLimited, queueErr: errors.New("denied"), wantCalled: true, want: chunkRetry{"model_rate_limited", 2, 3, now.Add(queueRetryWait)}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			store := &fakeStore{work: testWork(), found: true, items: []pendingString{{Key: "a", SourceText: "Hello"}}, result: settleResult{Lease: true}}
			var logs bytes.Buffer
			handler := testHandler(store, &fakeQueue{}, func(context.Context, translator.Request) (string, error) {
				return "", &translator.ResponseError{Code: tc.code}
			}, &logs)
			handler.now = func() time.Time { return now }
			called := false
			if !tc.noQueue {
				handler.retrySoon = func(_ context.Context, receiptHandle string, wait time.Duration) error {
					called = true
					if receiptHandle != "receipt-1" || wait != shortRetryWait {
						t.Errorf("got %q %v", receiptHandle, wait)
					}
					return tc.queueErr
				}
			}
			message := record(validBody, tc.receives)
			message.ReceiptHandle = "receipt-1"
			response, _ := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{message}})
			if len(response.BatchItemFailures) != 1 || called != tc.wantCalled {
				t.Fatalf("retries %v, changed the wait: %v", response.BatchItemFailures, called)
			}
			if got := store.outcomes[0].Retry; got == nil || *got != tc.want {
				t.Fatalf("got %+v, want %+v", got, tc.want)
			}
		})
	}
}

func TestHandleSettlesOnTheLastDeliveryWhateverHappens(t *testing.T) {
	store := &fakeStore{
		work:   testWork(),
		found:  true,
		items:  []pendingString{{Key: "a", SourceText: "Hello"}},
		result: settleResult{Lease: true, Settled: true, ChunkFailed: true, ChunksSettled: 1, ChunksTotal: 3},
	}
	var logs bytes.Buffer
	handler := testHandler(store, &fakeQueue{}, func(context.Context, translator.Request) (string, error) {
		return "", &translator.ResponseError{Code: translator.FailureUnavailable, StatusCode: 503}
	}, &logs)

	response, _ := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "3")}})
	if len(response.BatchItemFailures) != 0 {
		t.Fatalf("the last delivery must not be retried, got %v", response.BatchItemFailures)
	}
	if !store.outcomes[0].Final || store.outcomes[0].Retry != nil {
		t.Fatalf("expected the chunk to settle, got %+v", store.outcomes[0])
	}
	if !strings.Contains(logs.String(), `"error_code":"no_answers"`) || !strings.Contains(logs.String(), `"level":"ERROR"`) {
		t.Fatalf("expected a failed chunk log line, got %s", logs.String())
	}
}

func TestHandleRejectsAnswersThatKeepBreakingPlaceholders(t *testing.T) {
	store := &fakeStore{
		work:   testWork(),
		found:  true,
		items:  []pendingString{{Key: "a", SourceText: "Hello {name}"}},
		result: settleResult{Lease: true, Settled: true, ChunksSettled: 1, ChunksTotal: 2},
	}
	var calls atomic.Int32
	var logs bytes.Buffer
	handler := testHandler(store, &fakeQueue{}, func(context.Context, translator.Request) (string, error) {
		calls.Add(1)
		return "Bonjour", nil
	}, &logs)

	_, _ = handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}})
	outcome := store.outcomes[0]
	if got := decisionsByKey(outcome)["a"]; got.Status != "failed" || got.FailureCode != "validation_failed" || !outcome.Final {
		t.Fatalf("expected the string to fail and the chunk to settle, got %+v", outcome)
	}
	if calls.Load() != chunktranslate.MaxValidationAttempts {
		t.Fatalf("expected %d attempts, got %d", chunktranslate.MaxValidationAttempts, calls.Load())
	}
}

func TestHandleSaysWhyWhenBothAnswersDropACustomPlaceholder(t *testing.T) {
	work := testWork()
	work.Prompt.PlaceholderPatterns = []string{`\[\[\w+\]\]`}
	store := &fakeStore{
		work:   work,
		found:  true,
		items:  []pendingString{{Key: "a", SourceText: "Hello [[name]]"}},
		result: settleResult{Lease: true, Settled: true, ChunkFailed: true, ChunksSettled: 1, ChunksTotal: 2},
	}
	var calls atomic.Int32
	var logs bytes.Buffer
	handler := testHandler(store, &fakeQueue{}, func(context.Context, translator.Request) (string, error) {
		calls.Add(1)
		return "Bonjour", nil
	}, &logs)

	_, _ = handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}})
	outcome := store.outcomes[0]
	if got := decisionsByKey(outcome)["a"]; got.Status != "failed" || got.FailureCode != "validation_failed" || !outcome.Final {
		t.Fatalf("expected the string to fail with its reason, got %+v", outcome)
	}
	if calls.Load() != 2 {
		t.Fatalf("expected the string to be sent back once, got %d calls", calls.Load())
	}
}

func TestHandleFailsAtOnceWhenAskingAgainCannotHelp(t *testing.T) {
	store := &fakeStore{
		work:   testWork(),
		found:  true,
		items:  []pendingString{{Key: "a", SourceText: "Hello"}},
		result: settleResult{Lease: true, Settled: true, ChunkFailed: true, ChunksSettled: 1, ChunksTotal: 1},
	}
	var calls atomic.Int32
	var logs bytes.Buffer
	handler := testHandler(store, &fakeQueue{}, func(context.Context, translator.Request) (string, error) {
		calls.Add(1)
		return "", &translator.ResponseError{Code: translator.FailureAuth, StatusCode: 401}
	}, &logs)

	response, _ := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}})
	if len(response.BatchItemFailures) != 0 || calls.Load() != 1 {
		t.Fatalf("expected one call and no retry, got %d calls, %v", calls.Load(), response.BatchItemFailures)
	}
	outcome := store.outcomes[0]
	if got := decisionsByKey(outcome)["a"]; got.Status != "failed" || got.FailureCode != "model_auth_failed" || !outcome.Final {
		t.Fatalf("expected the string to fail with its reason, got %+v", outcome)
	}
}

func TestHandleKeepsTheModelsErrorWhenTimeRunsOutWaiting(t *testing.T) {
	sleep := chunktranslate.Sleep
	chunktranslate.Sleep = func(context.Context, time.Duration) error { return context.DeadlineExceeded }
	defer func() { chunktranslate.Sleep = sleep }()
	store := &fakeStore{work: testWork(), found: true, items: []pendingString{{Key: "a", SourceText: "Hello"}}, result: settleResult{Lease: true}}
	var logs bytes.Buffer
	handler := testHandler(store, &fakeQueue{}, func(context.Context, translator.Request) (string, error) {
		return "", &translator.ResponseError{Code: translator.FailureRateLimited, StatusCode: 429}
	}, &logs)
	_, _ = handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}})
	if got := store.outcomes[0].Unanswered["a"]; got != "model_rate_limited" {
		t.Fatalf("got %q", got)
	}
}

func TestHandleSkipsMessagesFromAnotherRun(t *testing.T) {
	work := testWork()
	work.RunID = "ftp-2"
	store := &fakeStore{work: work, found: true}
	var logs bytes.Buffer
	handler := testHandler(store, &fakeQueue{}, func(context.Context, translator.Request) (string, error) {
		t.Fatal("a stale message must not call the model")
		return "", nil
	}, &logs)

	response, _ := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}})
	if len(response.BatchItemFailures) != 0 || len(store.outcomes) != 0 {
		t.Fatalf("expected the message to be dropped, got %v %v", response.BatchItemFailures, store.outcomes)
	}
}

func TestHandleSkipsCancelledJobs(t *testing.T) {
	work := testWork()
	work.JobStatus = "cancelled"
	store := &fakeStore{work: work, found: true}
	var logs bytes.Buffer
	handler := testHandler(store, &fakeQueue{}, nil, &logs)
	_, _ = handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}})
	if len(store.outcomes) != 0 || !strings.Contains(logs.String(), "stale_run") {
		t.Fatalf("expected a cancelled job to be skipped, got %s", logs.String())
	}
}

func TestHandleDropsUnreadableMessages(t *testing.T) {
	var logs bytes.Buffer
	handler := testHandler(&fakeStore{}, &fakeQueue{}, nil, &logs)
	for _, body := range []string{"not json", `{"version":2,"jobId":"j","chunkId":"c","workflowRunId":"w"}`, `{"version":1,"jobId":"j"}`} {
		response, _ := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(body, "1")}})
		if len(response.BatchItemFailures) != 0 {
			t.Fatalf("expected %q to be dropped", body)
		}
	}
}

func TestShouldReportProgress(t *testing.T) {
	cases := []struct {
		name                       string
		settled, last, step, total int
		want                       bool
	}{
		{"no movement", 10, 10, 5, 100, false},
		{"below step", 14, 10, 5, 100, false},
		{"one step", 15, 10, 5, 100, true},
		{"reached total", 100, 98, 5, 100, true},
		{"never backwards", 9, 10, 1, 100, false},
		{"zero step reports every change", 11, 10, 0, 100, true},
	}
	for _, tc := range cases {
		if got := shouldReportProgress(tc.settled, tc.last, tc.step, tc.total); got != tc.want {
			t.Errorf("%s: got %v, want %v", tc.name, got, tc.want)
		}
	}
}

func TestEntryKeyContextStripsControlCharacters(t *testing.T) {
	if got := chunktranslate.EntryKeyContext("  menu.\x00title "); got != "Entry key: menu.title" {
		t.Fatalf("got %q", got)
	}
	if got := chunktranslate.EntryKeyContext(" "); got != "" {
		t.Fatalf("got %q", got)
	}
}

func TestHandleStopsAtTheNextCallWhenAIIsSwitchedOffMidway(t *testing.T) {
	for _, test := range []struct {
		name  string
		items []pendingString
		// answer is what the model gives before the switch.
		answer      string
		wantAnswers int
	}{
		{
			name:   "between strings",
			items:  []pendingString{{Key: "a", SourceText: "Hello"}, {Key: "b", SourceText: "Hello"}, {Key: "c", SourceText: "Hello"}},
			answer: "Bonjour", wantAnswers: 1,
		},
		{
			name:   "before a correction",
			items:  []pendingString{{Key: "a", SourceText: "Hello {name}"}},
			answer: "Bonjour {", wantAnswers: 0,
		},
	} {
		t.Run(test.name, func(t *testing.T) {
			store := &fakeStore{work: testWork(), found: true, items: test.items, result: settleResult{Lease: true, Settled: true}, offAfterReads: 1}
			calls := 0
			handler := testHandler(store, &fakeQueue{}, func(context.Context, translator.Request) (string, error) {
				calls++
				return test.answer, nil
			}, &bytes.Buffer{})
			handler.concurrency = 1

			response, err := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}})
			if err != nil || len(response.BatchItemFailures) != 0 {
				t.Fatalf("response = %+v, err = %v; want the message settled at once", response, err)
			}
			if calls != 1 {
				t.Errorf("model calls = %d, want only the one before the switch", calls)
			}
			accepted, refused := 0, 0
			for _, decision := range decisionsByKey(store.outcomes[0]) {
				switch {
				case decision.Status == promptctx.SegmentAccepted:
					accepted++
				case decision.Status == promptctx.SegmentFailed && decision.FailureCode == aipolicy.CodeDisabled:
					refused++
				}
			}
			if accepted != test.wantAnswers || refused != len(test.items)-test.wantAnswers {
				t.Errorf("accepted %d and refused %d of %d strings, want %d accepted", accepted, refused, len(test.items), test.wantAnswers)
			}
		})
	}
}

func TestHandleAsksNoModelWhenTheSwitchCannotBeRead(t *testing.T) {
	store := &fakeStore{
		work: testWork(), found: true, items: []pendingString{{Key: "a", SourceText: "Hello"}},
		result: settleResult{Lease: true}, policyErr: errors.New("database unavailable"),
	}
	handler := testHandler(store, &fakeQueue{}, func(context.Context, translator.Request) (string, error) {
		t.Error("asked the model without knowing the switch")
		return "", nil
	}, &bytes.Buffer{})
	response, err := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}})
	if err != nil || len(response.BatchItemFailures) != 1 {
		t.Fatalf("response = %+v, err = %v; want the message delivered again", response, err)
	}
}

func TestHandleStopsWhenAIWasSwitchedOff(t *testing.T) {
	work := testWork()
	work.AIDisabledBy = aipolicy.Team
	store := &fakeStore{
		work: work, found: true, items: []pendingString{{Key: "a", SourceText: "Hello"}, {Key: "b", SourceText: "Goodbye"}},
		result: settleResult{Lease: true, Settled: true, ChunkFailed: true},
	}
	var logs bytes.Buffer
	handler := testHandler(store, &fakeQueue{}, func(context.Context, translator.Request) (string, error) {
		t.Error("asked the model while AI is switched off")
		return "", nil
	}, &logs)

	response, err := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}})
	if err != nil || len(response.BatchItemFailures) != 0 {
		t.Fatalf("response = %+v, err = %v; want the message settled at once", response, err)
	}
	if len(store.outcomes) != 1 || !store.outcomes[0].Final {
		t.Fatalf("outcomes = %+v, want one final outcome", store.outcomes)
	}
	for key, decision := range decisionsByKey(store.outcomes[0]) {
		if decision.Status != promptctx.SegmentFailed || decision.FailureCode != aipolicy.CodeDisabled {
			t.Errorf("%s = %+v, want failed with %s", key, decision, aipolicy.CodeDisabled)
		}
	}
}

func TestHandleShowsTheModelSimilarTranslations(t *testing.T) {
	example := promptctx.TranslationExample{Source: "Hello there", Target: "Bonjour à tous"}
	for name, tc := range map[string]struct {
		on        bool
		err       error
		saveErr   error
		reads     int
		wantShown bool
	}{
		"off":           {},
		"not saved":     {on: true, saveErr: errors.New("update 'Hello there'"), reads: 1, wantShown: true},
		"on":            {on: true, reads: 1, wantShown: true},
		"search failed": {on: true, err: errors.New("select 'Hello there'"), reads: 1},
	} {
		t.Run(name, func(t *testing.T) {
			work := testWork()
			work.MemoryExamples = tc.on
			store := &fakeStore{
				work: work, found: true,
				items:       []pendingString{{Key: "a", SourceText: "Hello"}, {Key: "b", SourceText: "Goodbye"}},
				examples:    [][]promptctx.TranslationExample{{example}, nil},
				examplesErr: tc.err, saveExamplesErr: tc.saveErr,
				result: settleResult{Lease: true, Settled: true, ChunksSettled: 1, ChunksTotal: 2},
			}
			var mu sync.Mutex
			contexts := map[string]string{}
			var logs bytes.Buffer
			handler := testHandler(store, &fakeQueue{}, func(_ context.Context, request translator.Request) (string, error) {
				mu.Lock()
				defer mu.Unlock()
				contexts[request.Source] = request.RuntimeContext
				return "Texte", nil
			}, &logs)

			response, _ := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}})
			if len(response.BatchItemFailures) != 0 || len(store.outcomes[0].Decisions) != 2 {
				t.Fatalf("the chunk must be translated whatever the search does: %+v", store.outcomes)
			}
			if store.exampleReads != tc.reads {
				t.Fatalf("searched %d times, want %d", store.exampleReads, tc.reads)
			}
			if got := strings.Contains(contexts["Hello"], `"Hello there" -> "Bonjour à tous"`); got != tc.wantShown {
				t.Fatalf("shown %v, want %v: %q", got, tc.wantShown, contexts["Hello"])
			}
			if strings.Contains(contexts["Goodbye"], "Approved translations") {
				t.Fatalf("a string without examples got some: %q", contexts["Goodbye"])
			}
			if got := store.savedExamples == 1; got != tc.wantShown {
				t.Fatalf("kept %d examples, want what the model saw", store.savedExamples)
			}
			if strings.Contains(logs.String(), "Hello there") {
				t.Fatalf("customer text in the logs: %s", logs.String())
			}
		})
	}
}
