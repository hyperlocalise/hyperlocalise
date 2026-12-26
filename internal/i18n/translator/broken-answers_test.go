package translator

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/openai/openai-go/v4/option"
)

const wholeAnswer = `{"id":"c1","object":"chat.completion","created":1,"model":"m","choices":[{"index":0,"finish_reason":"stop","message":{"role":"assistant","content":"Bonjour"}}]}`

// These answers break on the way, so they go through the real client and a real connection. None
// of them may come back as a translation, and all of them are worth asking again.
func TestBrokenAnswersAreFailuresToTryAgain(t *testing.T) {
	answer := func(status int, body string) http.HandlerFunc {
		return func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(status)
			_, _ = w.Write([]byte(body))
		}
	}
	cases := []struct {
		name   string
		handle http.HandlerFunc
		want   FailureCode
	}{
		{"service unavailable", answer(503, `{"error":{"message":"down"}}`), FailureUnavailable},
		{"overloaded", answer(529, `{"error":{"message":"overloaded"}}`), FailureUnavailable},
		{"half an answer that ends normally", answer(200, wholeAnswer[:len(wholeAnswer)-30]), FailureUnavailable},
		{"an empty answer", answer(200, ""), FailureUnavailable},
		{"connection cut halfway through the answer", func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Content-Length", fmt.Sprint(len(wholeAnswer)))
			_, _ = w.Write([]byte(wholeAnswer[:len(wholeAnswer)/2]))
			panic(http.ErrAbortHandler)
		}, FailureUnavailable},
		{"connection cut before the answer", func(http.ResponseWriter, *http.Request) {
			panic(http.ErrAbortHandler)
		}, FailureUnavailable},
		{"no answer in time", func(_ http.ResponseWriter, r *http.Request) {
			<-r.Context().Done()
		}, FailureTimeout},
		{"an answer that stops coming", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(wholeAnswer[:len(wholeAnswer)/2]))
			_ = http.NewResponseController(w).Flush()
			<-r.Context().Done()
		}, FailureTimeout},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				// The server notices that the client went away only once the request is read.
				_, _ = io.Copy(io.Discard, r.Body)
				tc.handle(w, r)
			}))
			defer server.Close()
			ctx, cancel := context.WithTimeout(t.Context(), 500*time.Millisecond)
			defer cancel()
			text, err := translateWithOpenAICompatibleClient(ctx, "test", Request{Model: "m"},
				option.WithBaseURL(server.URL), option.WithAPIKey("k"), option.WithMaxRetries(0))
			if err == nil {
				t.Fatalf("got the translation %q", text)
			}
			if got := ClassifyFailure(fmt.Errorf("translate: %w", err)); got.Code != tc.want || !got.Transient() {
				t.Fatalf("%v: got %+v, want %s", err, got, tc.want)
			}
		})
	}
}
