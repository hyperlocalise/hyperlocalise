package translator

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"syscall"
	"testing"

	"github.com/openai/openai-go/v4"
	"github.com/openai/openai-go/v4/option"
)

func TestClassifyFailureReadsTheProvidersAnswer(t *testing.T) {
	cases := []struct {
		name      string
		status    int
		body      string
		want      FailureCode
		transient bool
		permanent bool
	}{
		{"rate limited", 429, `{"error":{"message":"slow down"}}`, FailureRateLimited, true, false},
		{"quota on a 429", 429, `{"error":{"message":"pay up","code":"insufficient_quota"}}`, FailureQuotaExhausted, false, true},
		{"outage", 500, `{"error":{"message":"oops"}}`, FailureUnavailable, true, false},
		{"bad gateway", 502, `not json`, FailureUnavailable, true, false},
		{"gateway timeout", 504, `{}`, FailureTimeout, true, false},
		{"bad key", 401, `{"error":{"message":"bad key"}}`, FailureAuth, false, true},
		{"no credit", 402, `{"error":{"message":"no credit"}}`, FailureQuotaExhausted, false, true},
		{"unknown model", 404, `{"error":{"message":"no model"}}`, FailureModelNotFound, false, true},
		{"too long", 400, `{"error":{"message":"long","code":"context_length_exceeded"}}`, FailureInputTooLong, false, true},
		{"filtered", 400, `{"error":{"message":"no","code":"content_filter"}}`, FailureContentFiltered, false, true},
		{"invalid Gemini key", 400, `{"error":{"message":"API key not valid. Please pass a valid API key."}}`, FailureAuth, false, true},
		{"rejected", 400, `{"error":{"message":"bad"}}`, FailureRequestRejected, false, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.Header().Set("X-Request-Id", "req_1")
				w.WriteHeader(tc.status)
				_, _ = w.Write([]byte(tc.body))
			}))
			defer server.Close()
			_, err := translateWithOpenAICompatibleClient(context.Background(), "test", Request{Model: "m"},
				option.WithBaseURL(server.URL), option.WithAPIKey("k"), option.WithMaxRetries(0))
			got := ClassifyFailure(fmt.Errorf("translate: %w", err))
			if got.Code != tc.want || got.HTTPStatus != tc.status || got.RequestID != "req_1" {
				t.Fatalf("got %+v, want %s", got, tc.want)
			}
			if got.Transient() != tc.transient || got.Permanent() != tc.permanent {
				t.Fatalf("transient %v permanent %v", got.Transient(), got.Permanent())
			}
		})
	}
}

func TestClassifyFailureReadsUnusableCompletions(t *testing.T) {
	cases := []struct {
		name   string
		choice openai.ChatCompletionChoice
		want   FailureCode
		status int
	}{
		{"truncated", openai.ChatCompletionChoice{FinishReason: "length"}, FailureTruncated, 0},
		{"filtered", openai.ChatCompletionChoice{FinishReason: "content_filter"}, FailureContentFiltered, 0},
		{"failed", openai.ChatCompletionChoice{FinishReason: "error"}, FailureUnavailable, 0},
		{"empty", openai.ChatCompletionChoice{FinishReason: "stop"}, FailureEmptyAnswer, 0},
		{"choice status", choiceWithProviderError("stop", "half", `{"code":429,"message":"busy"}`), FailureRateLimited, 429},
		{"choice status as text", choiceWithProviderError("stop", "half", `{"code":"503","message":"down"}`), FailureUnavailable, 503},
		{"choice code", choiceWithProviderError("stop", "half", `{"code":"content_filter"}`), FailureContentFiltered, 0},
		{"choice without a code", choiceWithProviderError("stop", "half", `{"message":"blew up"}`), FailureUnavailable, 0},
		{"choice not json", choiceWithProviderError("stop", "half", `blew up`), FailureUnavailable, 0},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := responseText(&openai.ChatCompletion{Choices: []openai.ChatCompletionChoice{tc.choice}})
			if got := ClassifyFailure(fmt.Errorf("response: %w", err)); got.Code != tc.want || got.HTTPStatus != tc.status {
				t.Fatalf("got %+v, want %s %d", got, tc.want, tc.status)
			}
		})
	}
}

func TestClassifyFailureReadsConnectionErrors(t *testing.T) {
	cases := []struct {
		err  error
		want FailureCode
	}{
		{context.DeadlineExceeded, FailureTimeout},
		{&url.Error{Op: "Post", URL: "https://x", Err: context.DeadlineExceeded}, FailureTimeout},
		{&url.Error{Op: "Post", URL: "https://x", Err: syscall.ECONNRESET}, FailureUnavailable},
		{errors.New("something else"), FailureUnknown},
	}
	for _, tc := range cases {
		if got := ClassifyFailure(tc.err); got.Code != tc.want {
			t.Errorf("%v: got %s, want %s", tc.err, got.Code, tc.want)
		}
	}
}

func TestFailureHoldsNoProviderText(t *testing.T) {
	_, err := responseText(&openai.ChatCompletion{Choices: []openai.ChatCompletionChoice{
		choiceWithProviderError("stop", "", `{"code":500,"message":"could not translate: SECRET"}`),
	}})
	if got := fmt.Sprintf("%+v", ClassifyFailure(err)); strings.Contains(got, "SECRET") {
		t.Fatalf("a failure is logged and stored, so it must not quote the provider: %s", got)
	}
}
