package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"strings"
	"testing"

	"github.com/aws/aws-lambda-go/events"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/projecttm"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/stretchr/testify/require"
)

type fakePreparer struct {
	outcome    prepareOutcome
	err        error
	finals     []bool
	failed     []string
	markedSent [][]string
}

func (f *fakePreparer) Prepare(_ context.Context, _ pipeline.PrepareMessage, final bool) (prepareOutcome, error) {
	f.finals = append(f.finals, final)
	return f.outcome, f.err
}

func (f *fakePreparer) FailRun(_ context.Context, _ pipeline.PrepareMessage, code, _ string) error {
	f.failed = append(f.failed, code)
	return nil
}

func (f *fakePreparer) MarkChunksSent(_ context.Context, ids []string) error {
	f.markedSent = append(f.markedSent, ids)
	return nil
}

type fakeQueue struct {
	groups []string
	bodies []string
	err    error
}

func (q *fakeQueue) Send(_ context.Context, groupID string, bodies []string) error {
	if q.err != nil {
		return q.err
	}
	q.groups = append(q.groups, groupID)
	q.bodies = append(q.bodies, bodies...)
	return nil
}

func newTestHandler(prep *fakePreparer) (*prepareHandler, *fakeQueue, *fakeQueue) {
	chunks, finish := &fakeQueue{}, &fakeQueue{}
	return &prepareHandler{
		logger:      slog.New(slog.NewTextHandler(io.Discard, nil)),
		prepare:     prep,
		chunks:      chunks,
		finish:      finish,
		maxReceives: defaultMaxReceives,
	}, chunks, finish
}

func record(t *testing.T, receiveCount int) events.SQSMessage {
	t.Helper()
	body, err := pipeline.Encode(pipeline.PrepareMessage{Version: 1, JobID: "job_1", RunID: "run_1"})
	require.NoError(t, err)
	return events.SQSMessage{MessageId: "m1", Body: body, Attributes: map[string]string{"ApproximateReceiveCount": fmt.Sprint(receiveCount)}}
}

func TestHandlerSendsChunksInBatchesAndMarksThemSent(t *testing.T) {
	ids := make([]string, 150)
	for i := range ids {
		ids[i] = fmt.Sprintf("chunk-%03d", i)
	}
	prep := &fakePreparer{outcome: prepareOutcome{Status: outcomePrepared, OrganizationID: "org_1", ChunkIDs: ids}}
	handler, chunks, finish := newTestHandler(prep)

	response, err := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(t, 1)}})
	require.NoError(t, err)
	require.Empty(t, response.BatchItemFailures)
	require.Len(t, chunks.bodies, 150)
	require.Equal(t, []string{"org_1", "org_1"}, chunks.groups)
	require.Contains(t, chunks.bodies[0], `"workflowRunId":"run_1"`)
	require.Contains(t, chunks.bodies[0], `"chunk-000"`)
	require.Len(t, prep.markedSent, 2)
	require.Len(t, prep.markedSent[0], sendBatchSize)
	require.Empty(t, finish.bodies)
	require.Equal(t, []bool{false}, prep.finals)
}

func TestHandlerSendsFinishWhenRequested(t *testing.T) {
	prep := &fakePreparer{outcome: prepareOutcome{Status: outcomePrepared, OrganizationID: "org_1", FinishRequested: true}}
	handler, chunks, finish := newTestHandler(prep)
	response, err := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(t, 1)}})
	require.NoError(t, err)
	require.Empty(t, response.BatchItemFailures)
	require.Empty(t, chunks.bodies)
	require.Len(t, finish.bodies, 1)
	require.Equal(t, []string{"org_1"}, finish.groups)
}

func TestHandlerSucceedsWhenSendFailsAfterCommit(t *testing.T) {
	prep := &fakePreparer{outcome: prepareOutcome{Status: outcomePrepared, OrganizationID: "org_1", ChunkIDs: []string{"c1"}}}
	handler, chunks, _ := newTestHandler(prep)
	chunks.err = errors.New("sqs down")
	response, err := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(t, 1)}})
	require.NoError(t, err)
	require.Empty(t, response.BatchItemFailures)
	require.Empty(t, prep.markedSent)
}

func TestHandlerRetriesTransientErrorsUntilTheLastReceive(t *testing.T) {
	prep := &fakePreparer{err: &stageError{Stage: "read_source", Code: "source_file_unavailable", Message: "x", Err: errors.New("boom")}}
	handler, _, _ := newTestHandler(prep)

	response, err := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(t, 1)}})
	require.NoError(t, err)
	require.Equal(t, []batchItemFailure{{ItemIdentifier: "m1"}}, response.BatchItemFailures)
	require.Empty(t, prep.failed)

	response, err = handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(t, 3)}})
	require.NoError(t, err)
	require.Empty(t, response.BatchItemFailures)
	require.Equal(t, []string{"source_file_unavailable"}, prep.failed)
	require.Equal(t, []bool{false, true}, prep.finals)

	prep.err = errors.New("plain")
	_, err = handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(t, 4)}})
	require.NoError(t, err)
	require.Equal(t, codePrepareFailed, prep.failed[1])
}

func TestHandlerDropsUnreadableAndSkippedMessages(t *testing.T) {
	prep := &fakePreparer{outcome: prepareOutcome{Status: outcomeSkipped, Reason: "stale_run"}}
	handler, chunks, _ := newTestHandler(prep)
	response, err := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{
		{MessageId: "bad", Body: "{not json"},
		record(t, 1),
	}})
	require.NoError(t, err)
	require.Empty(t, response.BatchItemFailures)
	require.Len(t, prep.finals, 1)
	require.Empty(t, chunks.bodies)
}

func TestHandlerLogsOneLinePerMessage(t *testing.T) {
	boom := &stageError{Stage: "read_source", Code: "source_file_unavailable", Message: "x", Err: errors.New("Secret text")}
	for _, tc := range []struct {
		name    string
		prep    *fakePreparer
		receive int
		want    map[string]any
	}{
		{
			"completed", &fakePreparer{outcome: prepareOutcome{Status: outcomePrepared, ChunkIDs: []string{"c1"}}}, 1,
			map[string]any{"event": "file_translation.prepare.completed", "level": "INFO", "chunks_sent": 1.0, "retry": false},
		},
		{
			"refused", &fakePreparer{outcome: prepareOutcome{Status: outcomeFailed, Reason: "plan_limit"}}, 1,
			map[string]any{"event": "file_translation.prepare.failed", "level": "WARN", "error_code": "plan_limit", "retry": false},
		},
		{
			"retried", &fakePreparer{err: boom}, 1,
			map[string]any{"event": "file_translation.prepare.failed", "level": "WARN", "phase": "read_source", "retry": true},
		},
		{
			"given up", &fakePreparer{err: boom}, 2,
			map[string]any{"event": "file_translation.prepare.failed", "level": "ERROR", "job_failure_code": "source_file_unavailable", "retry": false},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var logs bytes.Buffer
			handler, _, _ := newTestHandler(tc.prep)
			handler.logger = slog.New(slog.NewJSONHandler(&logs, nil))
			_, err := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{record(t, tc.receive)}})
			require.NoError(t, err)

			var entry map[string]any
			require.NoError(t, json.Unmarshal(logs.Bytes(), &entry), "expected one line, got %s", logs.String())
			for key, want := range tc.want {
				require.Equal(t, want, entry[key], key)
			}
			require.Equal(t, "job_1", entry["job_id"])
			require.Equal(t, "run_1", entry["run_id"])
			require.NotContains(t, logs.String(), "Secret")
		})
	}
}

func TestParseFileJobInput(t *testing.T) {
	input, err := parseFileJobInput("file", []byte(`{"sourceFileId":"f","fileFormat":"json","sourceLocale":"en","targetLocales":["fr"],"metadata":{"context":"c","n":1}}`))
	require.NoError(t, err)
	require.Equal(t, map[string]string{"context": "c"}, input.Metadata)

	for _, payload := range []string{`{}`, `{"sourceFileId":"f","fileFormat":"docx","sourceLocale":"en","targetLocales":["fr"]}`, `nope`} {
		_, err := parseFileJobInput("file", []byte(payload))
		require.Error(t, err, payload)
	}
	_, err = parseFileJobInput("string", []byte(`{"sourceFileId":"f","fileFormat":"json","sourceLocale":"en","targetLocales":["fr"]}`))
	require.Error(t, err)
}

func TestExtractSourceEntriesKeepsJavaScriptOrder(t *testing.T) {
	entries, err := extractSourceEntries("a.json", []byte("{\"b\":\"B\",\"10\":\"Ten\",\"a\":\"A\",\"2\":\"Two\",\"blank\":\" \u00a0\"}"), translationfileparser.ImportOptions{})
	require.NoError(t, err)
	keys := make([]string, len(entries))
	for i, entry := range entries {
		keys[i] = entry.Key
	}
	require.Equal(t, []string{"2", "10", "a", "b"}, keys)
	require.Equal(t, projecttm.SourceEntry{Key: "2", SourceText: "Two"}, entries[0])
}

func TestExtractSourceEntriesNamesKeysAsTheProjectStoresThem(t *testing.T) {
	const catalog = "msgid \"\"\nmsgstr \"\"\n\"Language: en\\n\"\n\n" +
		"msgid \"Done\\n\"\nmsgstr \"\"\n\n" +
		"msgid \"Open\"\nmsgstr \"\"\n\nmsgid \"Open\\n\"\nmsgstr \"\"\n"
	entries, err := extractSourceEntries("en.po", []byte(catalog), translationfileparser.ImportOptions{})
	require.NoError(t, err)
	require.Equal(t, []projecttm.SourceEntry{
		{Key: "Done", SourceText: "Done\n"},
		{Key: "Open", SourceText: "Open"},
		{Key: "Open\n", SourceText: "Open\n"},
	}, entries)
}

func TestTextHelpers(t *testing.T) {
	require.Equal(t, "x", jsTrim("\u3000\ufeff x\u2028"))
	require.True(t, isArrayIndex("0"))
	require.False(t, isArrayIndex("01"))
	require.False(t, isArrayIndex("4294967295"))
	require.Equal(t, "my_file__1_.json", sandboxInputFilename("my file (1).json"))
	require.Equal(t, ".json", fileExtension("A.JSON"))
	require.Equal(t, "", fileExtension("README"))
	require.Equal(t, []string{"{x}", "%s"}, normalizePlaceholderPatterns([]any{"{x}", " ", 3, "{x}", "%s"}))
	require.Equal(t, "a\uFFFDb", jsonRoundTrip("a\xffb"))
}

func TestPlanHelpers(t *testing.T) {
	items := make([]pendingItem, 85)
	chunks := planChunks(items, chunkSize)
	require.Len(t, chunks, 3)
	require.Len(t, chunks[2], 5)
	require.Equal(t, 5, chunkOrdinal(2, 1, 2))
	require.Equal(t, 1, progressStep(10, 2))
	require.Equal(t, 7, progressStep(1000, 2))
	require.Equal(t, preparationConcurrency, preparationParallelism(10))
	require.Equal(t, largeFilePreparationParallel, preparationParallelism(largeFileStringCount))
}

func TestApplyEditedSourceText(t *testing.T) {
	content := []byte("{\n  // note\n  \"title\": \"Old\",\n  \"items\": [\"One\", \"Two\"],\n}\n")
	updated := applyEditedSourceText(content, map[string]editedSourceText{
		"title":    {SourceText: "New \"quoted\"", ImportedSourceText: "Old"},
		"items[0]": {SourceText: "Uno", ImportedSourceText: "One"},
		"items[1]": {SourceText: "Dos", ImportedSourceText: "Changed"},
	})
	text := string(updated)
	require.True(t, strings.Contains(text, `"title": "New \"quoted\""`), text)
	require.Contains(t, text, `"Uno"`)
	require.Contains(t, text, `"Two"`)
	require.Contains(t, text, "// note")
}

func TestGuidelineEventsWhenOff(t *testing.T) {
	events := guidelineContextEvents(false, nil)
	require.Len(t, events, 5)
	require.Equal(t, map[string]any{"step": "flag", "enabled": false}, events[0].Payload)
	require.Equal(t, "skipped", events[1].Payload.(map[string]any)["status"])
}

func TestJobContext(t *testing.T) {
	for name, tt := range map[string]struct {
		metadata map[string]string
		want     string
	}{
		"nothing":                      {map[string]string{"title": "Launch", "description": "  "}, ""},
		"description from New job":     {map[string]string{"description": "Checkout."}, "Checkout."},
		"context from the API":         {map[string]string{"context": "Formal."}, "Formal."},
		"both":                         {map[string]string{"description": "Checkout.", "context": "Formal."}, "Checkout.\n\nFormal."},
		"the same text in both places": {map[string]string{"description": "Checkout.", "context": " Checkout. "}, "Checkout."},
	} {
		t.Run(name, func(t *testing.T) { require.Equal(t, tt.want, jobContext(tt.metadata)) })
	}
}
