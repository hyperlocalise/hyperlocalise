package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"testing"

	"github.com/aws/aws-lambda-go/events"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
	"github.com/stretchr/testify/require"
)

func TestHandleLogsOneLinePerFailedRun(t *testing.T) {
	var logs bytes.Buffer
	handler := &memoryInterchangeHandler{logger: slog.New(slog.NewJSONHandler(&logs, nil)), database: &databaseConnection{pool: unreachablePool(t)}}
	_, err := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{
		{MessageId: "m1", Body: `{"schemaVersion":1,"attemptId":"11111111-1111-4111-8111-111111111111","operation":"import"}`},
	}})
	require.NoError(t, err)

	var entry map[string]any
	require.NoError(t, json.Unmarshal(logs.Bytes(), &entry), "expected one line, got %s", logs.String())
	require.Equal(t, "memory_interchange_run_failed", entry["event"])
	require.Equal(t, "11111111-1111-4111-8111-111111111111", entry["attempt_id"])
	require.Equal(t, "import", entry["operation"])
	require.Equal(t, true, entry["retry"])
	require.NotEmpty(t, entry["error"])
}

func TestRunFailureLogsACodeForFileErrors(t *testing.T) {
	var logs bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logs, nil))
	cause := fmt.Errorf("run: %w", permanentMemoryInterchangeFailure("unreadable_file", errors.New(`element <Secret Term> closed by </b>`)))
	retry := lambdalog.Message(context.Background(), logger, events.SQSMessage{}, func(context.Context) lambdalog.Result { return runFailure(cause) })

	require.Equal(t, true, retry)
	require.Contains(t, logs.String(), `"error_code":"unreadable_file"`)
	require.Contains(t, logs.String(), `"level":"WARN"`)
	require.NotContains(t, logs.String(), "Secret Term")

	logs.Reset()
	interrupted := fmt.Errorf("interrupted: %w (%w)", context.DeadlineExceeded, errors.New("Secret Term"))
	require.True(t, lambdalog.Message(context.Background(), logger, events.SQSMessage{}, func(context.Context) lambdalog.Result { return runFailure(interrupted) }))
	require.Contains(t, logs.String(), `"error_code":"timeout"`)
	require.NotContains(t, logs.String(), "Secret Term")
}
