package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"maps"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/projecttm"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/reportcapture"
	"github.com/hyperlocalise/hyperlocalise/internal/storedfile"
)

type fakeStore struct {
	run       runState
	found     bool
	locked    bool
	loadErr   error
	progress  map[string]localeProgress
	persist   map[string][]persistRow
	reads     []string
	render    map[string][]renderRow
	renderErr error
	tokens    map[string]tokenCount
	events    []outcomeEvent
	marked    []string
	// unsaved are the strings to save while the job is translating, and saved how many already are.
	unsaved map[string][]persistRow
	saved   int
}

func (s *fakeStore) Lock(context.Context, string) (func(), bool, error) {
	if s.locked {
		return nil, false, nil
	}
	return func() {}, true, nil
}

func (s *fakeStore) LoadRun(context.Context, string) (runState, bool, error) {
	return s.run, s.found, s.loadErr
}

func (s *fakeStore) MarkRun(_ context.Context, _, _ string, status string) error {
	s.marked = append(s.marked, status)
	return nil
}

func (s *fakeStore) LocaleProgress(context.Context, string) (map[string]localeProgress, error) {
	return s.progress, nil
}

func (s *fakeStore) FinishedStrings(_ context.Context, _, locale string) ([]persistRow, error) {
	s.reads = append(s.reads, locale)
	return s.persist[locale], nil
}

func (s *fakeStore) UnsavedLocales(context.Context, string) ([]string, error) {
	return slices.Sorted(maps.Keys(s.unsaved)), nil
}

func (s *fakeStore) UnsavedStrings(_ context.Context, _, locale string, limit int) ([]persistRow, error) {
	return s.unsaved[locale][:min(limit, len(s.unsaved[locale]))], nil
}

func (s *fakeStore) MarkSaved(_ context.Context, _ runState, locale string, keys, _ []string) error {
	if s.unsaved[locale] = s.unsaved[locale][len(keys):]; len(s.unsaved[locale]) == 0 {
		delete(s.unsaved, locale)
	}
	return nil
}

func (s *fakeStore) SavedCount(context.Context, string) (int, error) { return s.saved, nil }

func (s *fakeStore) RenderEntries(_ context.Context, _ runState, locale string) ([]renderRow, error) {
	return s.render[locale], s.renderErr
}

func (s *fakeStore) TokenUsage(context.Context, string) (map[string]tokenCount, error) {
	return s.tokens, nil
}

func (s *fakeStore) OutcomeEvents(context.Context, string, string) ([]outcomeEvent, error) {
	return s.events, nil
}

type fakeResults struct {
	project []projecttm.PersistInput
	memory  []projecttm.MemoryPersistInput
	capture []reportcapture.FileCompletionsInput
	matched int
	found   bool
	unsaved []string
}

func (r *fakeResults) PersistProject(_ context.Context, in projecttm.PersistInput) (projecttm.PersistResult, error) {
	r.project = append(r.project, in)
	return projecttm.PersistResult{FileFound: r.found, MatchedKeyCount: r.matched, UnsavedKeys: r.unsaved}, nil
}

func (r *fakeResults) PersistMemory(_ context.Context, in projecttm.MemoryPersistInput) (int, error) {
	r.memory = append(r.memory, in)
	return len(in.Strings), nil
}

func (r *fakeResults) CaptureCompletions(_ context.Context, in reportcapture.FileCompletionsInput) error {
	r.capture = append(r.capture, in)
	return errors.New("reports unavailable")
}

type fakeFiles struct {
	source   sourceFile
	loadErr  error
	storeErr error
	stored   []storedfile.JobOutputInput
}

func (f *fakeFiles) LoadSource(context.Context, string, string) (sourceFile, error) {
	return f.source, f.loadErr
}

func (f *fakeFiles) SourceHash(context.Context, string, string) (string, error) {
	return f.source.SHA256, f.loadErr
}

func (f *fakeFiles) StoreOutput(_ context.Context, in storedfile.JobOutputInput) (string, error) {
	if f.storeErr != nil {
		return "", f.storeErr
	}
	f.stored = append(f.stored, in)
	return storedfile.JobOutputID(in.JobID, in.RunID, in.Locale), nil
}

type fakeJobs struct {
	cancelled   bool
	owns        bool
	completeErr error
	completed   []joblifecycle.CompleteInput
	failed      []joblifecycle.FailInput
	events      []joblifecycle.Event
}

func (j *fakeJobs) IsCancelled(context.Context, string) (bool, error) { return j.cancelled, nil }
func (j *fakeJobs) StillOwns(context.Context, string, string) (bool, error) {
	return j.owns, nil
}

func (j *fakeJobs) Complete(_ context.Context, in joblifecycle.CompleteInput) error {
	if j.completeErr != nil {
		return j.completeErr
	}
	j.completed = append(j.completed, in)
	return nil
}

func (j *fakeJobs) Fail(_ context.Context, in joblifecycle.FailInput) error {
	j.failed = append(j.failed, in)
	return nil
}

func (j *fakeJobs) RecordEvents(_ context.Context, in joblifecycle.RecordEventsInput) error {
	j.events = append(j.events, in.Events...)
	return nil
}

type harness struct {
	handler *finishHandler
	store   *fakeStore
	results *fakeResults
	files   *fakeFiles
	jobs    *fakeJobs
}

const sourceJSON = `{"a":"Hello","b":"Goodbye"}`

// failedStrings is a locale of total strings where count failed for cause, and nothing of it was
// reported yet.
func failedStrings(total int, cause string, count int) localeProgress {
	return localeProgress{Total: total, Settled: total - count, Failures: joblifecycle.FailureCounts{cause: count}}
}

func newHarness() *harness {
	h := &harness{
		store: &fakeStore{
			found: true,
			run: runState{
				JobID: "job_1", RunID: "ftp_1", Status: pipeline.RunFinishing, OrganizationID: "org_1",
				Model: "openai/gpt-test", SourceLocale: "en-US",
				Plan: pipeline.RunPlan{
					ProjectID: "proj_1", SourceFileID: "file_src", SourceFilename: "messages.json", FileFormat: "json",
					TargetLocales: []string{"fr-FR", "de-DE"}, InputTokens: 5, OutputTokens: 1,
				},
				JobStatus: "running", JobRunID: "ftp_1", JobProjectID: "proj_1",
			},
			progress: map[string]localeProgress{},
			persist: map[string][]persistRow{
				"fr-FR": {
					{Key: "a", SourceText: "Hello", Text: "Bonjour", Status: "accepted", Origin: "model"},
					{Key: "b", SourceText: "Goodbye", Text: "Au revoir", Status: "prefilled", Origin: "memory", Approved: true},
				},
				"de-DE": {
					{Key: "a", SourceText: "Hello", Text: "Hallo", Status: "review", Origin: "model"},
				},
			},
			render: map[string][]renderRow{
				"fr-FR": {{Key: "a", Value: "Bonjour", SourceText: "Hello"}, {Key: "b", Value: "Au revoir", SourceText: "Goodbye"}},
				"de-DE": {{Key: "a", Value: "Hallo", SourceText: "Hello"}, {Key: "b", Value: "Goodbye", SourceText: "Goodbye"}},
			},
			tokens: map[string]tokenCount{"fr-FR": {Input: 60, Output: 30}, "de-DE": {Input: 40, Output: 10}},
		},
		results: &fakeResults{found: true, matched: 2},
		files:   &fakeFiles{source: sourceFile{Filename: "messages.json", ContentType: "application/json", SHA256: "abc", Content: []byte(sourceJSON)}},
		jobs:    &fakeJobs{owns: true},
	}
	h.handler = &finishHandler{
		logger:      slog.New(slog.NewJSONHandler(io.Discard, nil)),
		store:       h.store,
		results:     h.results,
		files:       h.files,
		jobs:        h.jobs,
		maxReceives: defaultMaxReceives,
		now:         time.Now,
	}
	return h
}

func finishRecord(body string, receives string) events.SQSMessage {
	return events.SQSMessage{MessageId: "m1", Body: body, Attributes: map[string]string{"ApproximateReceiveCount": receives}}
}

// deliver handles one message and reports whether SQS should deliver it again.
func deliver(handler *finishHandler, record events.SQSMessage) bool {
	response, err := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record}})
	return err != nil || len(response.BatchItemFailures) > 0
}

const finishBody = `{"version":1,"jobId":"job_1","runId":"ftp_1"}`

func TestFinishBillsEachModelApart(t *testing.T) {
	h := newHarness()
	h.store.run.Plan.LocaleModels = map[string]string{"de-DE": "anthropic/claude-sonnet-4.6"}
	if retry := deliver(h.handler, finishRecord(finishBody, "1")); retry || len(h.jobs.completed) != 1 {
		t.Fatalf("retry %v, completed %d", retry, len(h.jobs.completed))
	}
	done := h.jobs.completed[0]
	if usage := *done.TokenUsage; usage.ModelID != "openai/gpt-test" || usage.InputTokens != 65 || usage.OutputTokens != 31 || usage.TotalTokens != 96 {
		t.Fatalf("own model: %+v", usage)
	}
	if len(done.OtherModelUsage) != 1 {
		t.Fatalf("other models: %+v", done.OtherModelUsage)
	}
	if usage := done.OtherModelUsage[0]; usage.ModelID != "anthropic/claude-sonnet-4.6" || usage.InputTokens != 40 || usage.TotalTokens != 50 || usage.CredentialSource != joblifecycle.CredentialSourceGateway {
		t.Fatalf("other model: %+v", usage)
	}
}

func TestFinishCompletesWithRenderedOutputs(t *testing.T) {
	h := newHarness()
	if retry := deliver(h.handler, finishRecord(finishBody, "1")); retry {
		t.Fatal("unexpected retry")
	}
	if len(h.files.stored) != 2 {
		t.Fatalf("stored %d outputs", len(h.files.stored))
	}
	fr := h.files.stored[0]
	if fr.Filename != "messages-fr-FR.json" || fr.RunID != "ftp_1" || fr.ContentType != "application/json" ||
		!strings.Contains(string(fr.Content), `"Bonjour"`) || !strings.Contains(string(fr.Content), `"Au revoir"`) {
		t.Fatalf("fr output: %+v %s", fr, fr.Content)
	}
	if len(h.jobs.completed) != 1 || len(h.jobs.failed) != 0 {
		t.Fatalf("complete %d fail %d", len(h.jobs.completed), len(h.jobs.failed))
	}
	done := h.jobs.completed[0]
	usage := done.TokenUsage
	if usage.InputTokens != 105 || usage.OutputTokens != 41 || usage.TotalTokens != 146 || usage.ModelID != "openai/gpt-test" || done.BYOK != nil {
		t.Fatalf("usage: %+v", usage)
	}
	if len(done.FailedLocales) != 0 || done.Code != "" {
		t.Fatalf("leftover details on a clean job: %+v", done)
	}
	if !slices.Equal(h.store.marked, []string{pipeline.RunDone}) {
		t.Fatalf("run marked %v", h.store.marked)
	}
	if len(h.jobs.events) != 2 || h.jobs.events[0].Type != joblifecycle.EventLocaleCompleted {
		t.Fatalf("events: %+v", h.jobs.events)
	}
	// A job file not in the project saves nothing there; Reports still hear of it.
	if len(h.results.project) != 0 || len(h.results.memory) != 0 || len(h.results.capture) != 2 {
		t.Fatalf("results: %d %d %d", len(h.results.project), len(h.results.memory), len(h.results.capture))
	}
	if !slices.Equal(h.results.capture[0].MemoryKeys, []string{"b"}) {
		t.Fatalf("memory keys: %v", h.results.capture[0].MemoryKeys)
	}
}

func TestFinishSavesProjectFileAndKeepsReviewOutOfMemory(t *testing.T) {
	h := newHarness()
	h.store.run.Plan.RepositorySourcePath = "locales/en.json"
	deliver(h.handler, finishRecord(finishBody, "1"))
	if len(h.results.project) != 2 || len(h.jobs.completed) != 1 {
		t.Fatalf("project saves %d, completed %d", len(h.results.project), len(h.jobs.completed))
	}
	fr := h.results.project[0]
	if !slices.Equal(fr.ApprovedKeys, []string{"b"}) || !slices.Equal(fr.MemoryKeys, []string{"b"}) {
		t.Fatalf("fr save: %+v", fr)
	}
	// de-DE's only string is saved for review, so nothing goes to the memory.
	if len(h.results.memory) != 1 || h.results.memory[0].TargetLocale != "fr-FR" || h.results.memory[0].SourceFileHash != "abc" {
		t.Fatalf("memory: %+v", h.results.memory)
	}
}

func TestFinishFailsWhenNoTranslationMatchesTheProjectFile(t *testing.T) {
	h := newHarness()
	h.store.run.Plan.RepositorySourcePath = "locales/en.json"
	h.results.matched = 0
	deliver(h.handler, finishRecord(finishBody, "1"))
	if len(h.jobs.failed) != 1 || h.jobs.failed[0].Code != joblifecycle.CodeProjectWriteBackFailed ||
		h.jobs.failed[0].Message != projectWriteBackFailedMessage {
		t.Fatalf("fail: %+v", h.jobs.failed)
	}
	if len(h.files.stored) != 0 || len(h.jobs.completed) != 0 || len(h.results.memory) != 0 {
		t.Fatal("nothing is stored for a file the project does not match")
	}
	if !slices.Equal(h.store.marked, []string{pipeline.RunFailed}) {
		t.Fatalf("run marked %v", h.store.marked)
	}
}

func TestFinishCompletesWithoutAFailedLocale(t *testing.T) {
	h := newHarness()
	h.store.progress = map[string]localeProgress{"de-DE": failedStrings(2, "model_timeout", 1)}
	deliver(h.handler, finishRecord(finishBody, "1"))

	if len(h.files.stored) != 1 || h.files.stored[0].Locale != "fr-FR" {
		t.Fatalf("stored: %+v", h.files.stored)
	}
	done := h.jobs.completed[0]
	if !slices.Equal(done.FailedLocales, []string{"de-DE"}) ||
		done.Code != joblifecycle.CodeLocaleTranslationFailed ||
		done.Message != joblifecycle.CauseMessage("model_timeout") {
		t.Fatalf("complete: %+v", done)
	}
	if done.Cause != "model_timeout" || done.FailureCounts["model_timeout"] != 1 {
		t.Fatalf("cause: %q %v", done.Cause, done.FailureCounts)
	}
	// The failed locale's last count comes before its failure.
	last, failed := h.jobs.events[1], h.jobs.events[2]
	if last.Type != joblifecycle.EventLocaleProgress || last.Locale != "de-DE" ||
		last.Payload != (joblifecycle.LocaleProgress{TranslatedCount: 1, TotalCount: 2}) {
		t.Fatalf("progress: %+v", h.jobs.events)
	}
	if failed.Type != joblifecycle.EventLocaleFailed || failed.Locale != "de-DE" || failed.Payload.(map[string]any)["cause"] != "model_timeout" {
		t.Fatalf("events: %+v", h.jobs.events)
	}
}

func TestFinishMakesAnIncompleteFileWhenFewStringsFailed(t *testing.T) {
	h := newHarness()
	h.store.progress = map[string]localeProgress{"de-DE": failedStrings(20, "model_timeout", 1)}
	deliver(h.handler, finishRecord(finishBody, "1"))

	done := h.jobs.completed[0]
	if len(done.OutputFiles) != 1 || done.OutputFiles[0].Locale != "fr-FR" {
		t.Fatalf("an incomplete file must not be an output file: %+v", done.OutputFiles)
	}
	want := joblifecycle.IncompleteFile{
		OutputFile: joblifecycle.OutputFile{
			FileID: storedfile.JobOutputID("job_1", "ftp_1", "de-DE"), Locale: "de-DE", Filename: "messages-de-DE.json",
		},
		FailedCount: 1, TotalCount: 20,
	}
	if !slices.Equal(done.IncompleteFiles, []joblifecycle.IncompleteFile{want}) ||
		!slices.Equal(done.FailedLocales, []string{"de-DE"}) || done.Cause != "model_timeout" {
		t.Fatalf("complete: %+v", done)
	}
	if got := string(h.files.stored[1].Content); !strings.Contains(got, "Hallo") || !strings.Contains(got, "Goodbye") {
		t.Fatalf("file: %s", got)
	}
	last := h.jobs.events[len(h.jobs.events)-1]
	payload := last.Payload.(map[string]any)
	if last.Type != joblifecycle.EventLocaleFailed || payload["fileId"] != want.FileID || payload["failedCount"] != 1 || payload["totalCount"] != 20 {
		t.Fatalf("event: %+v", last)
	}
}

func TestFinishMakesNoFileAboveTheLimit(t *testing.T) {
	h := newHarness()
	h.store.progress = map[string]localeProgress{"de-DE": failedStrings(100, "model_timeout", 6)}
	deliver(h.handler, finishRecord(finishBody, "1"))
	if done := h.jobs.completed[0]; len(done.IncompleteFiles) != 0 || len(h.files.stored) != 1 {
		t.Fatalf("complete: %+v", done)
	}
}

func TestFinishSucceedsWithOnlyIncompleteFiles(t *testing.T) {
	h := newHarness()
	h.store.progress = map[string]localeProgress{
		"fr-FR": failedStrings(20, "model_timeout", 1), "de-DE": failedStrings(20, "model_timeout", 1),
	}
	deliver(h.handler, finishRecord(finishBody, "1"))
	if len(h.jobs.failed) != 0 || len(h.jobs.completed) != 1 {
		t.Fatalf("complete %d fail %d", len(h.jobs.completed), len(h.jobs.failed))
	}
	if done := h.jobs.completed[0]; len(done.OutputFiles) != 0 || len(done.IncompleteFiles) != 2 {
		t.Fatalf("complete: %+v", done)
	}
}

func TestFinishKeepsWhyStringsFailedWhenAnIncompleteFileCannotBeWritten(t *testing.T) {
	h := newHarness()
	h.files.source.Content = []byte(`{not json`)
	h.store.progress = map[string]localeProgress{
		"fr-FR": failedStrings(20, "model_timeout", 1), "de-DE": failedStrings(20, "model_timeout", 1),
	}
	deliver(h.handler, finishRecord(finishBody, "1"))
	if len(h.jobs.failed) != 1 || h.jobs.failed[0].Cause != "model_timeout" {
		t.Fatalf("fail: %+v", h.jobs.failed)
	}
}

func TestFinishCountsPrepareFailedLocales(t *testing.T) {
	h := newHarness()
	h.store.run.Plan.FailedLocales = []string{"fr-FR"}
	deliver(h.handler, finishRecord(finishBody, "1"))
	done := h.jobs.completed[0]
	if len(done.OutputFiles) != 1 || done.OutputFiles[0].Locale != "de-DE" || !slices.Equal(done.FailedLocales, []string{"fr-FR"}) ||
		done.Cause != joblifecycle.CausePrepareFailed {
		t.Fatalf("complete: %+v", done)
	}
}

func TestFinishFailsTheJobWhenEveryLocaleFails(t *testing.T) {
	h := newHarness()
	h.store.progress = map[string]localeProgress{
		"fr-FR": failedStrings(2, "model_timeout", 2), "de-DE": failedStrings(2, "content_filtered", 1),
	}
	deliver(h.handler, finishRecord(finishBody, "1"))
	if len(h.jobs.completed) != 0 || len(h.jobs.failed) != 1 {
		t.Fatalf("complete %d fail %d", len(h.jobs.completed), len(h.jobs.failed))
	}
	failed := h.jobs.failed[0]
	if failed.Code != joblifecycle.CodeFileTranslationFailed ||
		!slices.Equal(failed.FailedLocales, []string{"fr-FR", "de-DE"}) ||
		failed.Message != joblifecycle.CauseMessage("model_timeout") {
		t.Fatalf("fail: %+v", failed)
	}
	if failed.Cause != "model_timeout" || failed.FailureCounts["model_timeout"] != 2 || failed.FailureCounts["content_filtered"] != 1 {
		t.Fatalf("cause: %q %v", failed.Cause, failed.FailureCounts)
	}
	if !slices.Equal(h.store.marked, []string{pipeline.RunFailed}) {
		t.Fatalf("run marked %v", h.store.marked)
	}
}

func TestFinishFailsALocaleWhoseFileCannotBeWritten(t *testing.T) {
	h := newHarness()
	h.files.source.Content = []byte(`{not json`)
	deliver(h.handler, finishRecord(finishBody, "1"))
	if len(h.jobs.failed) != 1 || h.jobs.failed[0].Code != joblifecycle.CodeFileTranslationFailed ||
		h.jobs.failed[0].Cause != joblifecycle.CodeOutputAssemblyFailed ||
		h.jobs.failed[0].Message != joblifecycle.CauseMessage(joblifecycle.CodeOutputAssemblyFailed) {
		t.Fatalf("fail: %+v", h.jobs.failed)
	}
}

func TestFinishSkipsMessagesItMustNotAct(t *testing.T) {
	cases := map[string]func(h *harness){
		"other run":   func(h *harness) { h.store.run.RunID = "ftp_other" },
		"missing run": func(h *harness) { h.store.found = false },
		"done run":    func(h *harness) { h.store.run.Status = pipeline.RunDone },
		"translating": func(h *harness) { h.store.run.Status = pipeline.RunTranslating },
		"locked":      func(h *harness) { h.store.locked = true },
		"retried job": func(h *harness) { h.store.run.JobRunID = "wrun_other" },
	}
	for name, setup := range cases {
		t.Run(name, func(t *testing.T) {
			h := newHarness()
			setup(h)
			if retry := deliver(h.handler, finishRecord(finishBody, "1")); retry {
				t.Fatal("unexpected retry")
			}
			if len(h.jobs.completed)+len(h.jobs.failed)+len(h.files.stored)+len(h.store.marked) != 0 {
				t.Fatalf("wrote something: %+v %+v %v", h.jobs.completed, h.jobs.failed, h.store.marked)
			}
		})
	}
	h := newHarness()
	if retry := deliver(h.handler, finishRecord(`{"version":2}`, "1")); retry {
		t.Fatal("an unreadable message is dropped")
	}
}

func TestFinishClosesTheRunOfACancelledJob(t *testing.T) {
	h := newHarness()
	h.jobs.cancelled = true
	deliver(h.handler, finishRecord(finishBody, "1"))
	if !slices.Equal(h.store.marked, []string{pipeline.RunCancelled}) || len(h.jobs.completed) != 0 {
		t.Fatalf("run marked %v", h.store.marked)
	}
}

func TestFinishClosesARunWhoseJobAlreadySucceeded(t *testing.T) {
	h := newHarness()
	h.store.run.JobStatus = "succeeded"
	deliver(h.handler, finishRecord(finishBody, "1"))
	if !slices.Equal(h.store.marked, []string{pipeline.RunDone}) || len(h.jobs.completed) != 0 || len(h.files.stored) != 0 {
		t.Fatalf("rerun wrote: %v %d", h.store.marked, len(h.jobs.completed))
	}
}

func TestFinishLeavesOutEventsAlreadyRecorded(t *testing.T) {
	h := newHarness()
	h.store.events = []outcomeEvent{{Type: joblifecycle.EventLocaleCompleted, Locale: "fr-FR"}}
	deliver(h.handler, finishRecord(finishBody, "1"))
	if len(h.jobs.events) != 1 || h.jobs.events[0].Locale != "de-DE" {
		t.Fatalf("events: %+v", h.jobs.events)
	}
}

func TestFinishRetriesThenFailsTheJobOnTheLastDelivery(t *testing.T) {
	h := newHarness()
	h.files.storeErr = errors.New("storage down")
	if retry := deliver(h.handler, finishRecord(finishBody, "1")); !retry {
		t.Fatal("a transient failure is retried")
	}
	if len(h.jobs.failed)+len(h.store.marked) != 0 {
		t.Fatal("nothing is failed before the last delivery")
	}
	if retry := deliver(h.handler, finishRecord(finishBody, "3")); retry {
		t.Fatal("the last delivery is not retried")
	}
	if len(h.jobs.failed) != 1 || h.jobs.failed[0].Code != codeFinishFailed ||
		!slices.Equal(h.jobs.failed[0].FailedLocales, []string{"fr-FR", "de-DE"}) {
		t.Fatalf("fail: %+v", h.jobs.failed)
	}
	if !slices.Equal(h.store.marked, []string{pipeline.RunFailed}) {
		t.Fatalf("run marked %v", h.store.marked)
	}
}

func TestFinishDoesNotFailAJobItAlreadyCompleted(t *testing.T) {
	h := newHarness()
	h.store.loadErr = nil
	failing := &failingMarkStore{fakeStore: h.store}
	h.handler.store = failing
	if retry := deliver(h.handler, finishRecord(finishBody, "3")); retry {
		t.Fatal("the last delivery is not retried")
	}
	if len(h.jobs.completed) != 1 || len(h.jobs.failed) != 0 {
		t.Fatalf("complete %d fail %d", len(h.jobs.completed), len(h.jobs.failed))
	}
}

type failingMarkStore struct {
	*fakeStore
}

func (s *failingMarkStore) MarkRun(context.Context, string, string, string) error {
	return errors.New("database down")
}

func TestFinishFailsAJobWhoseSourceIsGone(t *testing.T) {
	h := newHarness()
	h.files.loadErr = errSourceNotFound
	deliver(h.handler, finishRecord(finishBody, "1"))
	if len(h.jobs.failed) != 1 || h.jobs.failed[0].Code != joblifecycle.CodeSourceFileNotFound ||
		h.jobs.failed[0].Message != "source file file_src not found" {
		t.Fatalf("fail: %+v", h.jobs.failed)
	}
}

func TestFinishSkipsAJobAnotherRunTookOver(t *testing.T) {
	h := newHarness()
	h.jobs.completeErr = joblifecycle.ErrNotOwned
	if retry := deliver(h.handler, finishRecord(finishBody, "1")); retry {
		t.Fatal("not retried")
	}
	if len(h.store.marked) != 0 {
		t.Fatalf("run marked %v", h.store.marked)
	}
}

func TestFinishLogsOneLineWithCustomerIDs(t *testing.T) {
	for _, tc := range []struct {
		name     string
		receives string
		err      error
		want     map[string]any
	}{
		{"completed", "1", nil, map[string]any{"event": "file_translation.finish.completed", "level": "INFO", "job_outcome": "succeeded", "retry": false}},
		{"retried", "1", errors.New("Secret text"), map[string]any{"event": "file_translation.finish.failed", "level": "WARN", "error_code": "internal", "retry": true}},
		{"given up", "2", errors.New("Secret text"), map[string]any{"event": "file_translation.finish.failed", "level": "ERROR", "job_outcome": "failed", "code": codeFinishFailed, "retry": false}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h := newHarness()
			var logs bytes.Buffer
			h.handler.logger = slog.New(slog.NewJSONHandler(&logs, nil))
			h.store.renderErr = tc.err
			h.store.run.Plan.RepositorySourceFileID = "source-1"
			deliver(h.handler, finishRecord(finishBody, tc.receives))

			lines := strings.Split(strings.TrimSpace(logs.String()), "\n")
			var entry map[string]any
			if err := json.Unmarshal([]byte(lines[len(lines)-1]), &entry); err != nil {
				t.Fatal(err)
			}
			tc.want["organization_id"] = h.store.run.OrganizationID
			tc.want["project_id"] = projectIDOf(h.store.run)
			tc.want["stored_file_id"] = h.store.run.Plan.SourceFileID
			tc.want["source_file_id"] = "source-1"
			tc.want["job_id"] = "job_1"
			tc.want["run_id"] = "ftp_1"
			for key, want := range tc.want {
				if want == "" || entry[key] != want {
					t.Errorf("%s = %v, want %v", key, entry[key], want)
				}
			}
			if strings.Contains(logs.String(), "Secret") || strings.Contains(logs.String(), "Bonjour") {
				t.Fatalf("logs must not carry text: %s", logs.String())
			}
		})
	}
}

func TestOutputFilename(t *testing.T) {
	cases := map[string]string{
		"messages.json":       "messages-fr-FR.json",
		"my file (1).en.json": "my file (1).en-fr-FR.json",
		"Crème brûlée.json":   "Crème brûlée-fr-FR.json",
		"日本語.json":            "日本語-fr-FR.json",
		"a/b:c.json":          "a_b_c-fr-FR.json",
		"Localizable":         "Localizable-fr-FR",
	}
	for source, want := range cases {
		if got := outputFilename(source, "fr-FR"); got != want {
			t.Errorf("%s: got %s, want %s", source, got, want)
		}
	}
}

func TestFailureReason(t *testing.T) {
	locale := joblifecycle.NewWorkflowError(joblifecycle.CodeLocaleTranslationFailed, localeTranslationFailedMessage)
	assembly := joblifecycle.NewWorkflowError(joblifecycle.CodeOutputAssemblyFailed, outputAssemblyFailedMessage)
	if got := failureReason(locale, detectionFor("yaml", "a.yml")); got != "translating the yaml file failed. This is usually temporary — try again." {
		t.Errorf("locale: %s", got)
	}
	if got := failureReason(locale, detectionFor("", "a.yml")); got != "translating the yml file failed. This is usually temporary — try again." {
		t.Errorf("by extension: %s", got)
	}
	if got := failureReason(locale, detectionFor("", "a.zzz")); !strings.HasPrefix(got, "the detected file format (zzz)") {
		t.Errorf("unknown: %s", got)
	}
	if got := failureReason(assembly, detectionFor("json", "a.json")); got != genericFailureReason {
		t.Errorf("assembly: %s", got)
	}
	if message, code := leftoverDetails(nil, detectionFor("json", "a.json")); code != joblifecycle.CodeLeftoverLocales || message != joblifecycle.LeftoverLocalesMessage {
		t.Errorf("leftover: %s %s", message, code)
	}
}

func TestRenderLocaleJoinsSpans(t *testing.T) {
	source := []byte(`{"intro":"Hello. Goodbye.","b":"Keep"}`)
	content, unmatched, err := renderLocale("messages.json", source, "en-US", "fr-FR", []renderRow{
		{Key: "intro#srx.0", Value: "Bonjour.", SourceText: "Hello."},
		{Key: "intro#srx.1", Value: " Au revoir.", SourceText: " Goodbye."},
		{Key: "zzz", Value: "x", SourceText: "x"},
	})
	if err != nil || unmatched != 1 || !strings.Contains(string(content), `"Bonjour. Au revoir."`) || !strings.Contains(string(content), `"Keep"`) {
		t.Fatalf("render: %s %d %v", content, unmatched, err)
	}
}

func TestRenderLocaleWritesTradosStatuses(t *testing.T) {
	source := []byte(`<xliff xmlns:sdl="http://sdl.com/FileTypes/SdlXliff/1.0" xmlns="urn:oasis:names:tc:xliff:document:1.2" version="1.2"><file source-language="en-US" target-language="fr-FR"><body><trans-unit id="a"><source>One. Two. Three.</source><seg-source><mrk mtype="seg" mid="1">One.</mrk> <mrk mtype="seg" mid="2">Two.</mrk> <mrk mtype="seg" mid="3">Three.</mrk></seg-source><sdl:seg-defs><sdl:seg id="1"/><sdl:seg id="2"/><sdl:seg id="3"/></sdl:seg-defs></trans-unit></body></file></xliff>`)
	content, unmatched, err := renderLocale("a.sdlxliff", source, "en", "fr", []renderRow{
		{Key: "a#segment=1", Value: "Un.", SourceText: "One.", Approved: true},
		{Key: "a#segment=2", Value: "Deux.", SourceText: "Two."},
		{Key: "a#segment=3", Value: "Three.", SourceText: "Three.", Held: true},
	})
	if err != nil || unmatched != 0 {
		t.Fatalf("render: %d %v", unmatched, err)
	}
	for _, want := range []string{
		`<target><mrk mtype="seg" mid="1">Un.</mrk> <mrk mtype="seg" mid="2">Deux.</mrk> <mrk mtype="seg" mid="3"></mrk></target>`,
		`<sdl:seg id="1" conf="Translated"`, `<sdl:seg id="2" conf="Draft"`, `<sdl:seg id="3"/>`,
	} {
		if !strings.Contains(string(content), want) {
			t.Errorf("missing %s in %s", want, content)
		}
	}
}
