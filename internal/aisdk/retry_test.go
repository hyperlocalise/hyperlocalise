package aisdk

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

const wholeDecision = `{"answers":{"passed":{"type":"boolean","probability":0.9}}}`

// decideAgainst sends one decision to a server that answers each try with the next handler, and
// returns when each try arrived.
func decideAgainst(t *testing.T, ctx context.Context, answers ...http.HandlerFunc) (*DecideResult, []time.Time, error) {
	t.Helper()
	var tries []time.Time
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.Copy(io.Discard, r.Body)
		tries = append(tries, time.Now())
		answers[min(len(tries), len(answers))-1](w, r)
	}))
	defer server.Close()
	client, err := NewClient(WithBaseURL(server.URL), WithAPIKey("vck_test_key"))
	if err != nil {
		t.Fatal(err)
	}
	result, err := client.ExperimentalDecide(ctx, DecideRequest{
		State:     "The build passed.",
		Questions: map[string]Question{"passed": BooleanQuestion("Did the build pass?", nil)},
	})
	return result, tries, err
}

func wholeDecisionAnswer(w http.ResponseWriter, _ *http.Request) {
	_, _ = io.WriteString(w, wholeDecision)
}

func busyAnswer(retryAfter string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		if retryAfter != "" {
			w.Header().Set("Retry-After", retryAfter)
		}
		w.WriteHeader(http.StatusTooManyRequests)
	}
}

// A gateway that is busy refuses a request that comes back at once, so every try would be spent
// within milliseconds.
func TestDecideWaitsBeforeItAsksABusyGatewayAgain(t *testing.T) {
	for _, tc := range []struct {
		name, retryAfter string
		waits            []time.Duration
	}{
		{"longer each time", "", []time.Duration{retryBaseDelay, 2 * retryBaseDelay}},
		{"as long as the gateway asks", "1", []time.Duration{time.Second}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var answers []http.HandlerFunc
			for range tc.waits {
				answers = append(answers, busyAnswer(tc.retryAfter))
			}
			result, tries, err := decideAgainst(t, t.Context(), append(answers, wholeDecisionAnswer)...)
			if err != nil || *result.Answers["passed"].Probability != 0.9 || len(tries) != len(tc.waits)+1 {
				t.Fatalf("%d tries, err %v", len(tries), err)
			}
			for i, want := range tc.waits {
				if waited := tries[i+1].Sub(tries[i]); waited < want {
					t.Fatalf("waited %s before try %d, want %s", waited, i+2, want)
				}
			}
		})
	}
}

func TestDecideStopsWaitingWhenTimeIsUp(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 200*time.Millisecond)
	defer cancel()
	started := time.Now()
	_, tries, err := decideAgainst(t, ctx, busyAnswer("5"))
	if err == nil || len(tries) != 1 || time.Since(started) > 3*time.Second {
		t.Fatalf("%d tries in %s, err %v", len(tries), time.Since(started), err)
	}
}

func TestDecideAsksAgainWhenTheAnswerIsCutOff(t *testing.T) {
	result, tries, err := decideAgainst(t, t.Context(), func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Length", "500")
		_, _ = io.WriteString(w, wholeDecision[:20])
		panic(http.ErrAbortHandler)
	}, wholeDecisionAnswer)
	if err != nil || result == nil || len(tries) != 2 {
		t.Fatalf("%d tries, err %v", len(tries), err)
	}
}

func TestRetryAfterIsBounded(t *testing.T) {
	for raw, want := range map[string]time.Duration{"": 0, "2": 2 * time.Second, "999": maxRetryAfter, "-1": 0, "soon": 0} {
		if got := parseRetryAfter(http.Header{"Retry-After": []string{raw}}); got != want {
			t.Errorf("Retry-After %q: got %s, want %s", raw, got, want)
		}
	}
}
