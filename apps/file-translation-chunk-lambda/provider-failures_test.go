package main

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	"github.com/stretchr/testify/require"
)

// brokenProvider is an AI provider that translates "Hello" and answers "Goodbye" with goodbye.
type brokenProvider struct {
	mu      sync.Mutex
	asked   map[string]int
	goodbye http.HandlerFunc
}

func writeCompletion(w http.ResponseWriter, finishReason, text string) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"id": "c1", "object": "chat.completion", "created": 1, "model": "m",
		"choices": []any{map[string]any{"index": 0, "finish_reason": finishReason, "message": map[string]any{"role": "assistant", "content": text}}},
	})
}

func (p *brokenProvider) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(r.Body)
	source := "Hello"
	if strings.Contains(string(body), "Goodbye") {
		source = "Goodbye"
	}
	p.mu.Lock()
	p.asked[source]++
	goodbye := p.goodbye
	p.mu.Unlock()
	if source == "Goodbye" {
		// The client asks again after this long instead of half a second and more.
		w.Header().Set("Retry-After-Ms", "1")
		goodbye(w, r)
		return
	}
	writeCompletion(w, "stop", "Bonjour")
}

// answerGoodbye changes how the provider answers, and forgets what it was asked.
func (p *brokenProvider) answerGoodbye(goodbye http.HandlerFunc) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.asked, p.goodbye = map[string]int{}, goodbye
}

func (p *brokenProvider) askedFor(source string) int {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.asked[source]
}

type storedSegment struct{ Status, Text, FailureCode string }

// One string of a chunk is translated and the other one meets a broken provider. The answer that
// arrived is kept, the next delivery asks only for the other string, and the last one gives up.
// Everything between the queue message and the database is real.
func TestChunkWithABrokenProvider(t *testing.T) {
	status := func(code int) http.HandlerFunc {
		return func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(code)
			_, _ = io.WriteString(w, `{"error":{"message":"could not translate Goodbye"}}`)
		}
	}
	for _, tc := range []struct {
		name    string
		goodbye http.HandlerFunc
		code    string
	}{
		{"rate limited", status(429), "model_rate_limited"},
		{"server error", status(500), "model_unavailable"},
		{"bad gateway", status(502), "model_unavailable"},
		{"service unavailable", status(503), "model_unavailable"},
		{"overloaded", status(529), "model_unavailable"},
		{"gateway timeout", status(504), "model_timeout"},
		{"no answer", func(_ http.ResponseWriter, r *http.Request) { <-r.Context().Done() }, "model_timeout"},
		{"connection cut halfway", func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Content-Length", "500")
			_, _ = io.WriteString(w, `{"id":"c1","choices":[{"index":0,"message":{"content":"Au re`)
			panic(http.ErrAbortHandler)
		}, "model_unavailable"},
		{"out of tokens", func(w http.ResponseWriter, _ *http.Request) { writeCompletion(w, "length", "Au re") }, "output_truncated"},
		{"failed partway", func(w http.ResponseWriter, _ *http.Request) { writeCompletion(w, "error", "Au re") }, "model_unavailable"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			pool := integrationPool(t)
			job := seedJob(t, pool)
			mustExec(t, pool, `update file_translation_segments set chunk_id = $2::uuid where job_id = $1`, job.jobID, job.chunkA)
			mustExec(t, pool, `delete from file_translation_chunks where id = $1::uuid`, job.chunkB)
			mustExec(t, pool, `update file_translation_runs set chunks_total = 1 where job_id = $1`, job.jobID)
			provider := &brokenProvider{asked: map[string]int{}, goodbye: tc.goodbye}
			server := httptest.NewServer(provider)
			t.Cleanup(server.Close)
			tool, err := translator.NewWithProviders(translator.NewAIGatewayProviderWithCredentials(server.URL, "k"))
			require.NoError(t, err)
			finish := &fakeQueue{}
			var logs bytes.Buffer
			deliver := func(count string) (again bool) {
				t.Helper()
				ctx := t.Context()
				if tc.code == "model_timeout" {
					// Stands for the 90 seconds a chunk has.
					var cancel context.CancelFunc
					ctx, cancel = context.WithTimeout(ctx, 700*time.Millisecond)
					defer cancel()
				}
				response, err := testHandler(&postgresStore{pool: pool}, finish, tool.Translate, &logs).Handle(ctx, events.SQSEvent{Records: []events.SQSMessage{
					record(`{"version":1,"jobId":"`+job.jobID+`","chunkId":"`+job.chunkA+`","workflowRunId":"`+job.runID+`"}`, count),
				}})
				require.NoError(t, err)
				return len(response.BatchItemFailures) > 0
			}
			segment := func(key string) storedSegment {
				t.Helper()
				var got storedSegment
				require.NoError(t, pool.QueryRow(t.Context(), `
					select status, coalesce(text, ''), coalesce(failure_code, '') from file_translation_segments where job_id = $1 and key = $2`,
					job.jobID, key).Scan(&got.Status, &got.Text, &got.FailureCode))
				return got
			}

			require.True(t, deliver("1"))
			require.Equal(t, storedSegment{Status: "accepted", Text: "Bonjour"}, segment("a"))
			require.Equal(t, storedSegment{Status: "pending", FailureCode: tc.code}, segment("b"))
			require.Empty(t, finish.bodies)

			provider.answerGoodbye(tc.goodbye)
			require.False(t, deliver("3"))
			require.Zero(t, provider.askedFor("Hello"), "a saved answer is not paid for twice")
			require.Positive(t, provider.askedFor("Goodbye"))
			require.Equal(t, storedSegment{Status: "accepted", Text: "Bonjour"}, segment("a"))
			require.Equal(t, storedSegment{Status: "failed", FailureCode: tc.code}, segment("b"))
			require.Len(t, finish.bodies, 1)
			require.NotContains(t, logs.String(), "Goodbye", "the provider's message can quote the text")
		})
	}
}

// The provider answers, but not with a translation. Asking again with the same words tends to get the
// same, so the string gets its corrections at once and then stays untranslated.
func TestChunkWithAnswersThatAreNotATranslation(t *testing.T) {
	for _, tc := range []struct{ name, answer, reason, code string }{
		{"empty", "", "empty_answer", "empty_answer"},
		{"text in another script", "Au revoir 再见", "wrong_script", "validation_failed"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			pool := integrationPool(t)
			job := seedJob(t, pool)
			provider := &brokenProvider{asked: map[string]int{}, goodbye: func(w http.ResponseWriter, _ *http.Request) { writeCompletion(w, "stop", tc.answer) }}
			server := httptest.NewServer(provider)
			t.Cleanup(server.Close)
			tool, err := translator.NewWithProviders(translator.NewAIGatewayProviderWithCredentials(server.URL, "k"))
			require.NoError(t, err)
			var logs bytes.Buffer
			response, err := testHandler(&postgresStore{pool: pool}, &fakeQueue{}, tool.Translate, &logs).Handle(t.Context(), events.SQSEvent{Records: []events.SQSMessage{
				record(`{"version":1,"jobId":"`+job.jobID+`","chunkId":"`+job.chunkB+`","workflowRunId":"`+job.runID+`"}`, "1"),
			}})
			require.NoError(t, err)
			require.Empty(t, response.BatchItemFailures, "another delivery would not help")
			require.Equal(t, 3, provider.askedFor("Goodbye"))
			var got storedSegment
			require.NoError(t, pool.QueryRow(t.Context(), `
				select status, coalesce(text, ''), coalesce(failure_code, '') from file_translation_segments where job_id = $1 and key = 'b'`, job.jobID).
				Scan(&got.Status, &got.Text, &got.FailureCode))
			require.Equal(t, storedSegment{Status: "failed", FailureCode: tc.code}, got)

			rejected := map[string]int{}
			for line := range strings.Lines(logs.String()) {
				var entry map[string]any
				require.NoError(t, json.Unmarshal([]byte(line), &entry))
				if entry["msg"] != "translation.answer_rejected" {
					if entry["model_calls"] != nil {
						require.EqualValues(t, 1, entry["model_calls"])
						require.EqualValues(t, 3, entry["model_answers"])
					}
					continue
				}
				rejected[entry["reason"].(string)]++
				require.Equal(t, "file_job", entry["flow"])
				require.Equal(t, "openai/test", entry["model"])
				require.Equal(t, "m", entry["response_model"], "what the provider said answered")
				require.Equal(t, "stop", entry["stop_reason"])
				require.EqualValues(t, rejected[tc.reason], entry["attempt"])
				require.Equal(t, rejected[tc.reason] == 3, entry["final"])
			}
			require.Equal(t, map[string]int{tc.reason: 3}, rejected)
			require.NotContains(t, logs.String(), "Au revoir")
		})
	}
}

// The provider is well again by the next delivery.
func TestChunkAfterTheProviderRecovers(t *testing.T) {
	pool := integrationPool(t)
	job := seedJob(t, pool)
	provider := &brokenProvider{asked: map[string]int{}, goodbye: func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(503) }}
	server := httptest.NewServer(provider)
	t.Cleanup(server.Close)
	tool, err := translator.NewWithProviders(translator.NewAIGatewayProviderWithCredentials(server.URL, "k"))
	require.NoError(t, err)
	deliver := func(count string) (again bool) {
		t.Helper()
		var logs bytes.Buffer
		response, err := testHandler(&postgresStore{pool: pool}, &fakeQueue{}, tool.Translate, &logs).Handle(t.Context(), events.SQSEvent{Records: []events.SQSMessage{
			record(`{"version":1,"jobId":"`+job.jobID+`","chunkId":"`+job.chunkB+`","workflowRunId":"`+job.runID+`"}`, count),
		}})
		require.NoError(t, err)
		return len(response.BatchItemFailures) > 0
	}
	require.True(t, deliver("1"))
	require.Equal(t, 15, provider.askedFor("Goodbye"), "five tries, and the client's own three in each")

	provider.answerGoodbye(func(w http.ResponseWriter, _ *http.Request) { writeCompletion(w, "stop", "Au revoir") })
	require.False(t, deliver("2"))
	var got storedSegment
	require.NoError(t, pool.QueryRow(t.Context(), `
		select status, text, coalesce(failure_code, '') from file_translation_segments where job_id = $1 and key = 'b'`, job.jobID).
		Scan(&got.Status, &got.Text, &got.FailureCode))
	require.Equal(t, storedSegment{Status: "accepted", Text: "Au revoir"}, got)
}
