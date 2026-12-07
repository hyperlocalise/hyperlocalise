package evalsvc

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/aiqa"
	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/evalset"
	"github.com/hyperlocalise/hyperlocalise/internal/aisdk"
)

// recordedDecisionService runs the decision judge against a recorded Gemini
// Decisions response served over HTTP.
func recordedDecisionService(t *testing.T, dataset *evalset.Dataset) (*testService, *atomic.Int32, *aiqa.ProviderConfig) {
	t.Helper()
	fixture, err := os.ReadFile("testdata/decision_rubric_response.json")
	if err != nil {
		t.Fatal(err)
	}
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		var body struct {
			Questions map[string]any `json:"questions"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		if len(body.Questions) != 5 {
			t.Errorf("questions per case = %d, want 5", len(body.Questions))
		}
		_, _ = w.Write(fixture)
	}))
	t.Cleanup(srv.Close)
	client, err := aisdk.NewGoogleClient(aisdk.WithBaseURL(srv.URL), aisdk.WithAPIKey("k"))
	if err != nil {
		t.Fatal(err)
	}

	svc := newTestService()
	if dataset != nil {
		svc.loadEvalset = func(string) (*evalset.Dataset, error) { return dataset, nil }
	}
	var got aiqa.ProviderConfig
	svc.newDecider = func(cfg aiqa.ProviderConfig) (aiqa.Resolved, error) {
		got = cfg
		return aiqa.Resolved{Decider: client, Provider: aiqa.ProviderGemini, Model: aiqa.NormalizeModel(cfg.Model)}, nil
	}
	return svc, &calls, &got
}

func TestDecisionJudgeScoresEachCaseWithOneCall(t *testing.T) {
	svc, calls, got := recordedDecisionService(t, nil)
	report, err := svc.Run(context.Background(), Input{
		EvalSetPath:    "unused.yaml",
		Judge:          "decision",
		EvalProvider:   "gemini",
		JudgeRationale: true,
	})
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	if calls.Load() != 2 {
		t.Errorf("decision calls = %d, want one per case (2)", calls.Load())
	}
	if got.Provider != "gemini" || got.Model != aisdk.GeminiDecisionModelID {
		t.Errorf("provider config = %+v", got)
	}
	for _, run := range report.Runs {
		result, ok := run.JudgeResults[decisionJudgeName]
		if !ok || result.Score == nil || *result.Score != 0.876 {
			t.Fatalf("judge result = %+v", run.JudgeResults)
		}
		if !strings.HasPrefix(result.Rationale, "Decision rubric: terminology 3.0/5") {
			t.Errorf("rationale = %q", result.Rationale)
		}
		rubric, _ := result.Details["rubric"].(map[string]float64)
		if rubric["accuracy"] != 4.8 {
			t.Errorf("rubric = %#v", result.Details["rubric"])
		}
	}
	llm := report.LLMEvaluation
	if llm == nil || llm.Mode != "decision" || llm.Model != aisdk.GeminiDecisionModelID || llm.Prompt != "" {
		t.Fatalf("llm evaluation = %+v", llm)
	}
	if llm.DecisionInputTokens != 1224 {
		t.Errorf("input tokens = %d, want 1224", llm.DecisionInputTokens)
	}
	if llm.EstimatedCostUSD != 0.000122 {
		t.Errorf("cost = %v, want 0.000122", llm.EstimatedCostUSD)
	}
	if llm.AggregateScore == nil || *llm.AggregateScore != 0.876 {
		t.Errorf("aggregate = %v", llm.AggregateScore)
	}
}

func TestDecisionJudgeFromDatasetModeSatisfiesLLMRubricAssertions(t *testing.T) {
	threshold := 0.8
	dataset := &evalset.Dataset{
		Judge: evalset.Judge{Mode: "decision", Model: "gemini-decision-1"},
		Cases: []evalset.Case{{
			ID: "a", Source: "hello", TargetLocale: "fr",
			Assertions: []evalset.Assertion{
				{Type: "judge.translation_quality", Threshold: &threshold},
				{Type: "judge.factuality"},
			},
		}},
	}
	svc, calls, _ := recordedDecisionService(t, dataset)
	report, err := svc.Run(context.Background(), Input{EvalSetPath: "unused.yaml"})
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	if calls.Load() != 1 {
		t.Errorf("calls = %d", calls.Load())
	}
	results := report.Runs[0].AssertionResults
	if len(results) != 2 {
		t.Fatalf("assertion results = %+v", results)
	}
	if !results[0].Passed || results[0].Score == nil || *results[0].Score != 0.876 {
		t.Errorf("llm-rubric assertion = %+v", results[0])
	}
	if !strings.Contains(results[1].Error, "needs the LLM judge") {
		t.Errorf("factuality assertion = %+v", results[1])
	}
}

func TestDecisionJudgeValidation(t *testing.T) {
	cases := []struct {
		name string
		in   Input
		want string
	}{
		{"unknown mode", Input{EvalSetPath: "x", Judge: "rubric"}, "unsupported --eval-judge"},
		{"llm provider", Input{EvalSetPath: "x", Judge: "decision", EvalProvider: "openai"}, "--eval-provider"},
		{"prompt", Input{EvalSetPath: "x", Judge: "decision", EvalPrompt: "be strict"}, "--eval-prompt"},
		{"assertion", Input{EvalSetPath: "x", Judge: "decision", Assertions: []string{"factuality"}}, "needs the LLM judge"},
		{"rationale without decision", Input{EvalSetPath: "x", JudgeRationale: true}, "--eval-rationale"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := tc.in.Validate()
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("err = %v, want %q", err, tc.want)
			}
		})
	}
	if err := (Input{EvalSetPath: "x", Judge: "decision", Assertions: []string{"llm-rubric"}}).Validate(); err != nil {
		t.Errorf("llm-rubric with decision: %v", err)
	}
}

func TestDecisionJudgeDoesNotInheritLLMJudgeProvider(t *testing.T) {
	dataset := &evalset.Dataset{Judge: evalset.Judge{Provider: "openai", Model: "gpt-5.4"}}
	in := normalizeEvalInput(Input{Judge: "decision"}, dataset)
	if in.EvalProvider != aiqa.ProviderAuto || in.EvalModel != aisdk.GeminiDecisionModelID {
		t.Errorf("normalized = %+v", in)
	}
}
