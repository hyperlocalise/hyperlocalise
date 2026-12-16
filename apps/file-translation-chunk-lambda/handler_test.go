package main

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
)

type fakeStore struct {
	mu       sync.Mutex
	work     chunkWork
	found    bool
	items    []pendingString
	result   settleResult
	outcomes []chunkOutcome
}

func (s *fakeStore) LoadChunk(context.Context, string) (chunkWork, bool, error) {
	return s.work, s.found, nil
}

func (s *fakeStore) PendingStrings(context.Context, chunkWork) ([]pendingString, error) {
	return s.items, nil
}

func (s *fakeStore) Settle(_ context.Context, outcome chunkOutcome) (settleResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.outcomes = append(s.outcomes, outcome)
	return s.result, nil
}

type fakeSender struct {
	mu   sync.Mutex
	sent []chunkMessage
}

func (s *fakeSender) Send(_ context.Context, message chunkMessage) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sent = append(s.sent, message)
	return nil
}

func init() {
	sleepWithContext = func(context.Context, time.Duration) error { return nil }
}

func testWork() chunkWork {
	return chunkWork{
		JobID:           "job-1",
		ChunkID:         "11111111-1111-1111-1111-111111111111",
		Locale:          "fr-FR",
		Round:           1,
		Status:          "sent",
		SystemPrompt:    "system",
		WorkflowRunID:   "wrun-1",
		RunStatus:       "translating",
		JobStatus:       "running",
		JobWorkflowRun:  "wrun-1",
		Model:           "openai/gpt-test",
		SourceLocale:    "en-US",
		SourceExtension: ".json",
	}
}

func testHandler(store chunkStore, sender chunkSender, translate translateFunc, logs *bytes.Buffer) *chunkHandler {
	return &chunkHandler{
		logger:      slog.New(slog.NewJSONHandler(logs, nil)),
		store:       store,
		sender:      sender,
		translate:   translate,
		httpClient:  http.DefaultClient,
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

const validBody = `{"version":1,"jobId":"job-1","chunkId":"11111111-1111-1111-1111-111111111111","workflowRunId":"wrun-1"}`

func TestHandleTranslatesSettlesSendsNextAndResumes(t *testing.T) {
	var resumed atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		resumed.Add(1)
		w.WriteHeader(http.StatusAccepted)
	}))
	defer server.Close()

	store := &fakeStore{
		work:  testWork(),
		found: true,
		items: []pendingString{{Key: "a", SourceText: "Hello"}, {Key: "b", SourceText: "Goodbye"}},
		result: settleResult{
			Lease: true, Settled: true, ChunksSettled: 4, ChunksTotal: 4,
			NextChunkID: "22222222-2222-2222-2222-222222222222", ResumeURL: server.URL,
		},
	}
	sender := &fakeSender{}
	var logs bytes.Buffer
	var prompts sync.Map
	handler := testHandler(store, sender, func(_ context.Context, req translator.Request) (string, error) {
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
	if len(store.outcomes) != 1 || !store.outcomes[0].Final {
		t.Fatalf("expected one final settle, got %+v", store.outcomes)
	}
	if got := store.outcomes[0].Translated; got["a"] != "fr:Hello" || got["b"] != "fr:Goodbye" {
		t.Fatalf("unexpected answers %v", got)
	}
	if len(sender.sent) != 1 || sender.sent[0].ChunkID != "22222222-2222-2222-2222-222222222222" || sender.sent[0].WorkflowRunID != "wrun-1" {
		t.Fatalf("expected the next chunk to be sent, got %+v", sender.sent)
	}
	if resumed.Load() != 1 {
		t.Fatalf("expected the workflow to be resumed once, got %d", resumed.Load())
	}
	value, _ := prompts.Load("Hello")
	req := value.(translator.Request)
	if req.SystemPrompt != "system" || req.UserPrompt != "Translate from en-US to fr-FR.\n\nHello" || req.RuntimeContext != "Entry key: a" {
		t.Fatalf("unexpected request %+v", req)
	}
	if !strings.Contains(logs.String(), `"msg":"file_translation.chunk.completed"`) {
		t.Fatalf("expected a completed log line, got %s", logs.String())
	}
	if strings.Contains(logs.String(), "Hello") || strings.Contains(logs.String(), "fr:") {
		t.Fatalf("logs must not carry text: %s", logs.String())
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
	handler := testHandler(store, &fakeSender{}, func(_ context.Context, req translator.Request) (string, error) {
		if req.Source == "Goodbye" {
			return "", errors.New("status code 503")
		}
		return "Bonjour", nil
	}, &logs)

	response, _ := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}})
	if len(response.BatchItemFailures) != 1 {
		t.Fatalf("expected the message to be retried, got %v", response.BatchItemFailures)
	}
	outcome := store.outcomes[0]
	if outcome.Final || outcome.Translated["a"] != "Bonjour" || len(outcome.Translated) != 1 {
		t.Fatalf("expected the answer saved without settling, got %+v", outcome)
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
	handler := testHandler(store, &fakeSender{}, func(context.Context, translator.Request) (string, error) {
		return "", errors.New("status code 503")
	}, &logs)

	response, _ := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "3")}})
	if len(response.BatchItemFailures) != 0 {
		t.Fatalf("the last delivery must not be retried, got %v", response.BatchItemFailures)
	}
	if !store.outcomes[0].Final {
		t.Fatalf("expected the chunk to settle, got %+v", store.outcomes[0])
	}
	if !strings.Contains(logs.String(), `"error_code":"no_answers"`) {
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
	handler := testHandler(store, &fakeSender{}, func(context.Context, translator.Request) (string, error) {
		calls.Add(1)
		return "Bonjour", nil
	}, &logs)

	_, _ = handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}})
	outcome := store.outcomes[0]
	if len(outcome.Failed) != 1 || outcome.Failed[0] != "a" || !outcome.Final {
		t.Fatalf("expected the string to fail and the chunk to settle, got %+v", outcome)
	}
	if calls.Load() != translationValidationMaxAttempts {
		t.Fatalf("expected %d attempts, got %d", translationValidationMaxAttempts, calls.Load())
	}
}

func TestHandleSkipsMessagesFromAnotherRun(t *testing.T) {
	work := testWork()
	work.WorkflowRunID = "wrun-2"
	store := &fakeStore{work: work, found: true}
	var logs bytes.Buffer
	handler := testHandler(store, &fakeSender{}, func(context.Context, translator.Request) (string, error) {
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
	handler := testHandler(store, &fakeSender{}, nil, &logs)
	_, _ = handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(validBody, "1")}})
	if len(store.outcomes) != 0 || !strings.Contains(logs.String(), "stale_run") {
		t.Fatalf("expected a cancelled job to be skipped, got %s", logs.String())
	}
}

func TestHandleDropsUnreadableMessages(t *testing.T) {
	var logs bytes.Buffer
	handler := testHandler(&fakeStore{}, &fakeSender{}, nil, &logs)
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

func TestHoldsLease(t *testing.T) {
	if !holdsLease("w", "translating", "running", "w", "w") {
		t.Fatal("the owning run holds the lease")
	}
	if holdsLease("w", "reviewing", "running", "w", "w") {
		t.Fatal("a run that is not translating does not")
	}
	if holdsLease("w", "translating", "running", "other", "w") {
		t.Fatal("a job claimed by another run does not")
	}
}

func TestEntryKeyContextStripsControlCharacters(t *testing.T) {
	if got := entryKeyContext("  menu.\x00title "); got != "Entry key: menu.title" {
		t.Fatalf("got %q", got)
	}
	if got := entryKeyContext(" "); got != "" {
		t.Fatalf("got %q", got)
	}
}
