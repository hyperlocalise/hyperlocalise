package lambdalog

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/aws/aws-lambda-go/lambdacontext"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

type syncBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (b *syncBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.Write(p)
}

func (b *syncBuffer) lines(t *testing.T) []map[string]any {
	t.Helper()
	b.mu.Lock()
	defer b.mu.Unlock()
	var entries []map[string]any
	for _, raw := range strings.Split(strings.TrimSpace(b.buf.String()), "\n") {
		if raw == "" {
			continue
		}
		var entry map[string]any
		require.NoError(t, json.Unmarshal([]byte(raw), &entry))
		entries = append(entries, entry)
	}
	return entries
}

func testLogger() (*slog.Logger, *syncBuffer) {
	buf := &syncBuffer{}
	return slog.New(servicelog.NewHandler(slog.NewJSONHandler(buf, nil), servicelog.Resource{Name: "test-lambda"})), buf
}

func testRecord() events.SQSMessage {
	return events.SQSMessage{MessageId: "m1", Body: "12345", Attributes: map[string]string{
		"ApproximateReceiveCount": "2",
		"SentTimestamp":           fmt.Sprint(time.Now().Add(-time.Minute).UnixMilli()),
	}}
}

func TestMessageWritesOneLine(t *testing.T) {
	logger, buf := testLogger()
	firstRequestID = ""
	ctx := lambdacontext.NewContext(context.Background(), &lambdacontext.LambdaContext{AwsRequestID: "req-1"})

	retry := Message(ctx, logger, testRecord(), func(ctx context.Context) Result {
		servicelog.Identify(ctx, "organization_id", "org_1", "project_id", "project_1")
		servicelog.NoteContext(ctx, "created", 3)
		return Completed("import_completed", "format", "csv")
	})

	require.False(t, retry)
	entries := buf.lines(t)
	require.Len(t, entries, 1)
	entry := entries[0]
	require.Regexp(t, `^import_completed \d+ms$`, entry["msg"])
	require.Equal(t, "INFO", entry["level"])
	for key, want := range map[string]any{
		"event": "import_completed", "outcome": "completed", "retry": false, "request_id": "req-1", "cold_start": true,
		"message_id": "m1", "receive_count": 2.0, "body_bytes": 5.0, "organization_id": "org_1",
		"project_id": "project_1", "created": 3.0, "format": "csv", "dd.service": "test-lambda",
	} {
		require.Equal(t, want, entry[key], key)
	}
	require.GreaterOrEqual(t, entry["queue_wait_ms"], 60_000.0)
	require.Contains(t, entry, "duration_ms")

	later := lambdacontext.NewContext(context.Background(), &lambdacontext.LambdaContext{AwsRequestID: "req-2"})
	Invocation(later, logger, func(context.Context) Result { return Completed("done") })
	require.Equal(t, false, buf.lines(t)[1]["cold_start"])
}

func TestMessageLevelsAndRetries(t *testing.T) {
	cause := errors.New("connection refused: db")
	for _, tc := range []struct {
		name    string
		result  Result
		level   string
		outcome string
		retry   bool
	}{
		{"skipped", Skipped("e", "duplicate"), "INFO", "skipped", false},
		{"rejected", Rejected("e", "invalid_message"), "ERROR", "rejected", false},
		{"refused", Refused("e", "check", "plan_limit"), "WARN", "failed", false},
		{"failed for good", Failed("e", "save", cause), "ERROR", "failed", false},
		{"failed, may be retried", Failed("e", "save", cause).Again(), "ERROR", "failed", true},
		{"failed, will be retried", Failed("e", "save", cause).AgainUnless(false), "WARN", "failed", true},
		{"failed on the last delivery", Failed("e", "save", cause).AgainUnless(true), "ERROR", "failed", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			logger, buf := testLogger()
			require.Equal(t, tc.retry, Message(context.Background(), logger, testRecord(), func(context.Context) Result { return tc.result }))
			entries := buf.lines(t)
			require.Len(t, entries, 1)
			require.Equal(t, tc.level, entries[0]["level"])
			require.Equal(t, tc.outcome, entries[0]["outcome"])
			require.Equal(t, tc.retry, entries[0]["retry"])
			require.NotContains(t, entries[0], "request_id")
		})
	}
}

func TestFailuresNameTheirCause(t *testing.T) {
	logger, buf := testLogger()
	cause := fmt.Errorf("save secret text: %w", &pgconn.PgError{Code: "23505", TableName: "jobs", Detail: "Key (name)=(secret text)"})
	Invocation(context.Background(), logger, func(context.Context) Result { return FailedCode("job_failed", "save", "database", cause) })
	BatchFailed(context.Background(), logger, "batch_failed", "connect_database", errors.New("dial tcp: timeout"), 4)

	entries := buf.lines(t)
	require.Equal(t, "database", entries[0]["error_code"])
	require.Equal(t, "23505", entries[0]["pg_code"])
	require.Equal(t, "jobs", entries[0]["pg_table"])
	require.NotContains(t, fmt.Sprint(entries[0]), "secret text")
	require.Contains(t, entries[0]["msg"], "phase=save error_code=database")
	require.Equal(t, "dial tcp: timeout", entries[1]["error"])
	require.EqualValues(t, 4, entries[1]["record_count"])
}

func TestPanicIsLoggedAndPassedOn(t *testing.T) {
	logger, buf := testLogger()
	require.PanicsWithValue(t, "boom", func() {
		Message(context.Background(), logger, testRecord(), func(ctx context.Context) Result {
			servicelog.Identify(ctx, "organization_id", "org_1")
			panic("boom")
		})
	})
	entries := buf.lines(t)
	require.Len(t, entries, 1)
	require.Equal(t, "ERROR", entries[0]["level"])
	require.Equal(t, "panicked", entries[0]["outcome"])
	require.Equal(t, "boom", entries[0]["panic"])
	require.Equal(t, "org_1", entries[0]["organization_id"])
	require.Contains(t, entries[0]["stack"], "lambdalog_test.go")
}

func TestWorkStillRunningNearTheDeadlineIsLogged(t *testing.T) {
	logger, buf := testLogger()
	ctx, cancel := context.WithTimeout(context.Background(), timeoutMargin+10*time.Millisecond)
	defer cancel()
	Message(ctx, logger, testRecord(), func(ctx context.Context) Result {
		servicelog.Identify(ctx, "job_id", "job_1")
		require.Eventually(t, func() bool { return len(buf.lines(t)) == 1 }, 2*time.Second, 5*time.Millisecond)
		return Completed("done")
	})
	entries := buf.lines(t)
	require.Len(t, entries, 2)
	require.Equal(t, "timing_out", entries[0]["outcome"])
	require.Equal(t, "ERROR", entries[0]["level"])
	require.Equal(t, "job_1", entries[0]["job_id"])
	require.Equal(t, "completed", entries[1]["outcome"])
}

func TestReceiveCount(t *testing.T) {
	require.Equal(t, 2, ReceiveCount(testRecord()))
	require.Equal(t, 1, ReceiveCount(events.SQSMessage{}))
	require.Equal(t, 1, ReceiveCount(events.SQSMessage{Attributes: map[string]string{"ApproximateReceiveCount": "0"}}))
}
