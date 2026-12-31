package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/interchangeruns"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/stretchr/testify/require"
)

type fakeWorker struct {
	worked  []string
	outcome operations.Outcome
	err     error
	sweeps  int
	runs    int
	files   int
}

func (f *fakeWorker) Work(_ context.Context, id string) (operations.Outcome, error) {
	f.worked = append(f.worked, id)
	return f.outcome, f.err
}

func (f *fakeWorker) Sweep(context.Context, operations.Publisher) (operations.Swept, error) {
	f.sweeps++
	return operations.Swept{Failed: 1}, f.err
}

func (f *fakeWorker) sweepRuns(context.Context) (interchangeruns.Swept, error) {
	f.runs++
	return interchangeruns.Swept{}, nil
}

func (f *fakeWorker) removeFiles(context.Context) (int, error) {
	f.files++
	return 0, nil
}

func newHandler(worker *fakeWorker) *operationHandler {
	return &operationHandler{logger: slog.New(slog.NewTextHandler(io.Discard, nil)), worker: worker, sweepRuns: worker.sweepRuns, removeFiles: worker.removeFiles}
}

func TestMessages(t *testing.T) {
	const id = "11111111-1111-4111-8111-111111111111"
	broken := errors.New("broken")
	for name, test := range map[string]struct {
		worker  fakeWorker
		body    string
		retried bool
	}{
		"succeeded":     {fakeWorker{outcome: operations.Outcome{Status: operations.StatusSucceeded}}, "", false},
		"cancelled":     {fakeWorker{outcome: operations.Outcome{Status: operations.StatusCancelled}}, "", false},
		"nothing to do": {fakeWorker{}, "", false},
		"refused":       {fakeWorker{outcome: operations.Outcome{Status: operations.StatusFailed, Code: "branch_name_taken"}}, "", false},
		"failed":        {fakeWorker{outcome: operations.Outcome{Status: operations.StatusFailed, Code: operations.CodeInternal, Err: broken}}, "", false},
		"to try again":  {fakeWorker{outcome: operations.Outcome{Status: operations.StatusQueued, Code: operations.CodeInternal, Err: broken}}, "", true},
		"database down": {fakeWorker{err: broken}, "", true},
		"unreadable":    {fakeWorker{}, "{}", false},
	} {
		t.Run(name, func(t *testing.T) {
			handler, soon := newHandler(&test.worker), false
			handler.retryAfter = func(_ context.Context, handle string, wait time.Duration) error {
				require.Equal(t, "handle", handle)
				require.Equal(t, retryWait, wait)
				soon = true
				return nil
			}
			body := test.body
			if body == "" {
				body = `{"schemaVersion":1,"operationId":"` + id + `"}`
			}
			payload, err := json.Marshal(map[string]any{"Records": []map[string]any{{
				"messageId": "m", "receiptHandle": "handle", "body": body,
				"attributes": map[string]string{"ApproximateReceiveCount": "9"},
			}}})
			require.NoError(t, err)
			response, err := handler.Handle(t.Context(), payload)
			require.NoError(t, err)
			require.Equal(t, test.retried, len(response.BatchItemFailures) == 1)
			require.Equal(t, test.retried, soon)
			if test.body == "" {
				require.Equal(t, []string{id}, test.worker.worked)
			} else {
				require.Empty(t, test.worker.worked)
			}
		})
	}
}

func TestScheduleSweeps(t *testing.T) {
	worker := &fakeWorker{}
	_, err := newHandler(worker).Handle(t.Context(), json.RawMessage(`{"source":"aws.scheduler"}`))
	require.NoError(t, err)
	require.Equal(t, 1, worker.sweeps)
	require.Equal(t, 1, worker.runs)
	require.Equal(t, 1, worker.files)
	worker.err = errors.New("broken")
	_, err = newHandler(worker).Handle(t.Context(), json.RawMessage(`{}`))
	require.Error(t, err)
	require.Equal(t, 2, worker.runs, "one sweep that fails does not stop the other")
	require.Equal(t, 2, worker.files)
	_, err = newHandler(worker).Handle(t.Context(), json.RawMessage(`[]`))
	require.Error(t, err)
}
