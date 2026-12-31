package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/evals"
	"github.com/stretchr/testify/require"
)

type fakeWorker struct {
	chunkIDs []string
	refused  string
	err      error
	chunk    evals.ChunkResult
	swept    evals.Swept
	waiting  []evals.Message
	failed   []string
	finals   []bool
}

func (f *fakeWorker) Prepare(context.Context, string) ([]string, string, error) {
	return f.chunkIDs, f.refused, f.err
}

func (f *fakeWorker) FailPrepare(_ context.Context, runID string) error {
	f.failed = append(f.failed, runID)
	return nil
}

func (f *fakeWorker) Chunk(_ context.Context, _, _ string, final bool) (evals.ChunkResult, error) {
	f.finals = append(f.finals, final)
	return f.chunk, f.err
}

func (f *fakeWorker) Sweep(context.Context) (evals.Swept, error) { return f.swept, f.err }

func (f *fakeWorker) StartWaiting(context.Context) ([]evals.Message, error) { return f.waiting, nil }

type fakeQueue struct {
	sent map[string][]string
	err  error
}

func (q *fakeQueue) Send(_ context.Context, groupID string, bodies []string) error {
	if q.sent == nil {
		q.sent = map[string][]string{}
	}
	q.sent[groupID] = append(q.sent[groupID], bodies...)
	return q.err
}

// invoke handles one message, delivered for the receives-th time. It reports whether the message
// comes back, and whether soon.
func invoke(t *testing.T, worker *fakeWorker, queue *fakeQueue, message, receives string) (retried, soon bool) {
	t.Helper()
	handler := &evalHandler{
		logger: slog.New(slog.NewTextHandler(io.Discard, nil)), worker: worker, queue: queue, maxReceives: 3,
		retryAfter: func(_ context.Context, handle string, wait time.Duration) error {
			require.Equal(t, "handle", handle)
			require.Equal(t, retryWait, wait)
			soon = true
			return nil
		},
	}
	payload, err := json.Marshal(map[string]any{"Records": []map[string]any{{
		"messageId": "m", "receiptHandle": "handle", "body": message,
		"attributes": map[string]string{"ApproximateReceiveCount": receives},
	}}})
	require.NoError(t, err)
	response, err := handler.Handle(t.Context(), payload)
	require.NoError(t, err)
	return len(response.BatchItemFailures) == 1, soon
}

const (
	prepareMessage = `{"version":1,"kind":"prepare","runId":"r"}`
	chunkMessage   = `{"version":1,"kind":"chunk","runId":"r","chunkId":"c"}`
)

func TestPrepareSendsItsChunks(t *testing.T) {
	queue := &fakeQueue{}
	retried, _ := invoke(t, &fakeWorker{chunkIDs: []string{"a", "b"}}, queue, prepareMessage, "1")
	require.False(t, retried)
	require.Equal(t, map[string][]string{"r": {
		`{"version":1,"kind":"chunk","runId":"r","chunkId":"a"}`, `{"version":1,"kind":"chunk","runId":"r","chunkId":"b"}`,
	}}, queue.sent)

	// The chunks are saved, so the sweep sends what the queue refused.
	retried, _ = invoke(t, &fakeWorker{chunkIDs: []string{"a"}}, &fakeQueue{err: errors.New("down")}, prepareMessage, "1")
	require.False(t, retried)
}

func TestPrepareFailsTheRunOnlyOnItsLastDelivery(t *testing.T) {
	worker := &fakeWorker{err: errors.New("database")}
	retried, soon := invoke(t, worker, &fakeQueue{}, prepareMessage, "2")
	require.True(t, retried)
	require.True(t, soon)
	require.Empty(t, worker.failed)
	retried, _ = invoke(t, worker, &fakeQueue{}, prepareMessage, "3")
	require.False(t, retried)
	require.Equal(t, []string{"r"}, worker.failed)
}

func TestChunkComesBackUntilItSettles(t *testing.T) {
	worker := &fakeWorker{}
	retried, soon := invoke(t, worker, &fakeQueue{}, chunkMessage, "1")
	require.True(t, retried)
	require.True(t, soon)
	worker.chunk = evals.ChunkResult{Settled: true, Summary: &evals.Summary{}}
	retried, _ = invoke(t, worker, &fakeQueue{}, chunkMessage, "3")
	require.False(t, retried)
	require.Equal(t, []bool{false, true}, worker.finals)
}

func TestWaitingRunsStartWhenARunEnds(t *testing.T) {
	next := []evals.Message{{Kind: evals.KindPrepare, RunID: "next"}}
	started := map[string][]string{"next": {`{"version":1,"kind":"prepare","runId":"next"}`}}
	for name, c := range map[string]struct {
		worker            *fakeWorker
		message, receives string
		sent              map[string][]string
	}{
		"last chunk":    {&fakeWorker{chunk: evals.ChunkResult{Settled: true, Summary: &evals.Summary{}}}, chunkMessage, "1", started},
		"other chunk":   {&fakeWorker{chunk: evals.ChunkResult{Settled: true}}, chunkMessage, "1", nil},
		"refused":       {&fakeWorker{refused: "ai_disabled"}, prepareMessage, "1", started},
		"never started": {&fakeWorker{err: errors.New("database")}, prepareMessage, "3", started},
	} {
		t.Run(name, func(t *testing.T) {
			queue := &fakeQueue{}
			c.worker.waiting = next
			invoke(t, c.worker, queue, c.message, c.receives)
			require.Equal(t, c.sent, queue.sent)
		})
	}
}

func TestUnreadableMessageIsDropped(t *testing.T) {
	retried, _ := invoke(t, &fakeWorker{}, &fakeQueue{}, "nope", "1")
	require.False(t, retried)
}

func TestScheduleSweeps(t *testing.T) {
	queue := &fakeQueue{}
	worker := &fakeWorker{swept: evals.Swept{Resend: []evals.Message{{Kind: evals.KindChunk, RunID: "r", ChunkID: "c"}}}}
	handler := &evalHandler{logger: slog.New(slog.NewTextHandler(io.Discard, nil)), worker: worker, queue: queue, maxReceives: 3}
	_, err := handler.Handle(t.Context(), json.RawMessage(`{"source":"aws.events","detail-type":"Scheduled Event"}`))
	require.NoError(t, err)
	require.Equal(t, map[string][]string{"r": {chunkMessage}}, queue.sent)

	worker.err = errors.New("database")
	_, err = handler.Handle(t.Context(), json.RawMessage(`{}`))
	require.Error(t, err)
}
