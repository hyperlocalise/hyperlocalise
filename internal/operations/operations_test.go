package operations

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestAsked(t *testing.T) {
	for header, want := range map[string]bool{
		"":                               false,
		"return=minimal":                 false,
		"respond-async":                  true,
		"Respond-Async; wait=5":          true,
		"return=minimal, respond-async":  true,
		"respond-asynchronously, wait=1": false,
	} {
		require.Equal(t, want, Asked(&http.Request{Header: http.Header{"Prefer": {header}}}), header)
	}
	require.True(t, Asked(&http.Request{Header: http.Header{"Prefer": {"wait=1", "respond-async"}}}))
}

func TestRetryAfterGrowsWithTheOperation(t *testing.T) {
	now := time.Now()
	for age, want := range map[time.Duration]string{
		0: "1", -time.Minute: "1", 4 * time.Second: "1", 20 * time.Second: "4", time.Hour: "10",
	} {
		require.Equal(t, want, retryAfter(Operation{CreatedAt: now.Add(-age)}, now), age)
	}
	require.Empty(t, retryAfter(Operation{CreatedAt: now, CompletedAt: &now}, now))
	require.NotContains(t, PollHeaders(Operation{CompletedAt: &now}), "Retry-After")
}

func TestValidIdempotencyKey(t *testing.T) {
	for _, key := range []string{"a", "a b", strings.Repeat("k", 255)} {
		require.True(t, ValidIdempotencyKey(key), key)
	}
	for _, key := range []string{"", "é", "a\n", strings.Repeat("k", 256)} {
		require.False(t, ValidIdempotencyKey(key), key)
	}
}

type fakeQueue struct{ group, body string }

func (q *fakeQueue) Send(_ context.Context, group string, bodies []string) error {
	q.group, q.body = group, bodies[0]
	return nil
}

func TestMessages(t *testing.T) {
	id := "11111111-1111-4111-8111-111111111111"
	queue := &fakeQueue{}
	require.NoError(t, QueuePublisher{Queue: queue}.Publish(t.Context(), "org", id))
	require.Equal(t, "org", queue.group)
	got, err := Decode(queue.body)
	require.NoError(t, err)
	require.Equal(t, id, got)

	for _, body := range []string{"", "{}", `{"schemaVersion":2,"operationId":"` + id + `"}`, `{"schemaVersion":1,"operationId":"x"}`} {
		_, err := Decode(body)
		require.Error(t, err, body)
	}
}

// Clients of two APIs read this body, so a change here must be on purpose.
func TestOperationJSON(t *testing.T) {
	at := time.Date(2026, 12, 27, 1, 2, 3, 0, time.UTC)
	queued, err := json.Marshal(Operation{
		ID: "op", OrganizationID: "org", ProjectID: "project", Type: "test", Status: StatusQueued, CreatedAt: at,
	})
	require.NoError(t, err)
	require.JSONEq(t, `{"id":"op","type":"test","status":"queued","progress":null,"result":null,"error":null,
		"cancelRequested":false,"createdAt":"2026-12-27T01:02:03Z","startedAt":null,"completedAt":null}`, string(queued))

	failed, err := json.Marshal(Operation{
		ID: "op", Type: "test", Status: StatusFailed, Failure: &Failure{Code: "busy", Message: "Busy.", Retryable: true},
		CancelRequested: true, CreatedAt: at, StartedAt: &at, CompletedAt: &at,
	})
	require.NoError(t, err)
	require.JSONEq(t, `{"id":"op","type":"test","status":"failed","progress":null,"result":null,
		"error":{"code":"busy","message":"Busy.","retryable":true},"cancelRequested":true,
		"createdAt":"2026-12-27T01:02:03Z","startedAt":"2026-12-27T01:02:03Z","completedAt":"2026-12-27T01:02:03Z"}`, string(failed))
}
