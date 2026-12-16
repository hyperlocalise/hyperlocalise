package aiqa

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/aisdk"
)

// fixtureServer replays a recorded decision response and captures requests.
func fixtureServer(t *testing.T, fixture string, capture func(body map[string]any)) *httptest.Server {
	t.Helper()
	raw, err := os.ReadFile("testdata/" + fixture)
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Errorf("decode request: %v", err)
		}
		if capture != nil {
			capture(body)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(raw)
	}))
	t.Cleanup(srv.Close)
	return srv
}

func TestRunFlagsSegmentsFromRecordedGatewayResponse(t *testing.T) {
	var questions map[string]any
	var state map[string]any
	srv := fixtureServer(t, "check_gateway_response.json", func(body map[string]any) {
		questions, _ = body["questions"].(map[string]any)
		parts, _ := body["stateParts"].([]any)
		if len(parts) == 1 {
			part, _ := parts[0].(map[string]any)
			state, _ = part["value"].(map[string]any)
		}
	})
	client, err := aisdk.NewClient(aisdk.WithBaseURL(srv.URL), aisdk.WithAPIKey("k"))
	if err != nil {
		t.Fatal(err)
	}

	segments := []Segment{
		{ID: "a", Key: "home.title", SourceLocale: "en", TargetLocale: "fr-FR", Source: "Welcome back", Target: "Bon retour"},
		{ID: "b", Key: "cart.empty", SourceLocale: "en", TargetLocale: "fr-FR", Source: "Your cart is empty. Add items to continue.", Target: "Votre panier est plein."},
		{ID: "c", Key: "cta.buy", SourceLocale: "en", TargetLocale: "fr-FR", Source: "Buy now", Target: "Buy now"},
	}
	result, err := Run(context.Background(), client, segments, CheckOptions{
		Model:    "gemini-decision-1",
		Glossary: []GlossaryTerm{{Source: "cart", Target: "panier", Locale: "fr-FR"}, {Source: "cart", Target: "Warenkorb", Locale: "de-DE"}},
	})
	if err != nil {
		t.Fatalf("Run: %v", err)
	}

	if len(questions) != 18 {
		t.Errorf("questions = %d, want 18", len(questions))
	}
	if q, _ := questions["s2_quality"].(map[string]any); q["type"] != "score" {
		t.Errorf("s2_quality = %#v", q)
	}
	if state["targetLocale"] != "fr-FR" {
		t.Errorf("state targetLocale = %v", state["targetLocale"])
	}
	if glossary, _ := state["glossary"].([]any); len(glossary) != 1 {
		t.Errorf("glossary in state = %v, want only the fr-FR term", state["glossary"])
	}

	got := map[string]Finding{}
	for _, finding := range result.Findings {
		got[finding.SegmentID+"/"+string(finding.Check)] = finding
	}
	want := []string{"b/mistranslation", "b/omission", "b/quality", "c/untranslated"}
	if len(got) != len(want) {
		t.Fatalf("findings = %+v, want %v", result.Findings, want)
	}
	for _, key := range want {
		if _, ok := got[key]; !ok {
			t.Errorf("missing finding %s", key)
		}
	}
	if p := got["b/mistranslation"].Probability; p != 0.91 {
		t.Errorf("mistranslation probability = %v", p)
	}
	if q := got["b/quality"].Quality; q == nil || *q != 0.2 {
		t.Errorf("quality = %v, want 0.2", q)
	}
	if result.Usage.Calls != 1 || result.Usage.InputTokens != 1840 || result.Usage.Refusals != 1 {
		t.Errorf("usage = %+v", result.Usage)
	}
	if cost := result.Usage.CostUSD(""); math.Abs(cost-0.000184) > 1e-9 {
		t.Errorf("cost = %v", cost)
	}
}

func TestRunHonoursThresholdsAndCheckSelection(t *testing.T) {
	srv := fixtureServer(t, "check_gateway_response.json", nil)
	client, _ := aisdk.NewClient(aisdk.WithBaseURL(srv.URL), aisdk.WithAPIKey("k"))
	// The fixture answers all six checks; a subset request would fail answer
	// validation, so filter thresholds instead.
	thresholds := DefaultThresholds()
	thresholds.Probability[CheckOmission] = 0.85
	thresholds.MinQuality = 0.1
	segments := []Segment{{ID: "a"}, {ID: "b"}, {ID: "c"}}
	for i := range segments {
		segments[i].TargetLocale = "fr-FR"
		segments[i].Source, segments[i].Target = "x", "y"
	}
	result, err := Run(context.Background(), client, segments, CheckOptions{Thresholds: thresholds})
	if err != nil {
		t.Fatal(err)
	}
	for _, finding := range result.Findings {
		if finding.Check == CheckOmission || finding.Check == CheckQuality {
			t.Errorf("unexpected finding %+v", finding)
		}
	}
}

// countingDecider answers every question as clean and records batch sizes.
type countingDecider struct {
	calls     atomic.Int32
	questions []int
}

func (d *countingDecider) ExperimentalDecide(_ context.Context, req aisdk.DecideRequest) (*aisdk.DecideResult, error) {
	d.calls.Add(1)
	d.questions = append(d.questions, len(req.Questions))
	answers := make(map[string]aisdk.Answer, len(req.Questions))
	low, high := 0.0, 4.0
	for id, question := range req.Questions {
		if question.Type == aisdk.QuestionScore {
			answers[id] = aisdk.Answer{Type: aisdk.QuestionScore, Score: &high}
			continue
		}
		answers[id] = aisdk.Answer{Type: aisdk.QuestionBoolean, Probability: &low}
	}
	return &aisdk.DecideResult{Answers: answers}, nil
}

func TestRunBatchesWithinQuestionLimitAndPerLocale(t *testing.T) {
	var segments []Segment
	for i := 0; i < 400; i++ {
		segments = append(segments, Segment{ID: fmt.Sprint(i), TargetLocale: "de-DE", Source: "Save", Target: "Speichern"})
	}
	segments = append(segments, Segment{ID: "ja", TargetLocale: "ja-JP", Source: "Save", Target: "保存"})
	decider := &countingDecider{}
	result, err := Run(context.Background(), decider, segments, CheckOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Findings) != 0 {
		t.Errorf("findings = %v", result.Findings)
	}
	// 166 segments x 6 questions = 996 per call: 166 + 166 + 68, then ja-JP.
	want := []int{996, 996, 408, 6}
	if fmt.Sprint(decider.questions) != fmt.Sprint(want) {
		t.Errorf("questions per call = %v, want %v", decider.questions, want)
	}
	for _, n := range decider.questions {
		if n > MaxQuestionsPerCall {
			t.Errorf("call with %d questions", n)
		}
	}
}

func TestRunSplitsByStateBudgetAndSkipsOversizedSegments(t *testing.T) {
	segments := []Segment{
		{ID: "1", TargetLocale: "fr", Source: strings.Repeat("a", 300), Target: "b"},
		{ID: "2", TargetLocale: "fr", Source: strings.Repeat("a", 300), Target: "b"},
		{ID: "huge", TargetLocale: "fr", Source: strings.Repeat("a", 5000), Target: "b"},
	}
	decider := &countingDecider{}
	result, err := Run(context.Background(), decider, segments, CheckOptions{MaxStateBytes: 900})
	if err != nil {
		t.Fatal(err)
	}
	if decider.calls.Load() != 2 {
		t.Errorf("calls = %d, want 2", decider.calls.Load())
	}
	if result.Skipped != 1 {
		t.Errorf("skipped = %d, want 1", result.Skipped)
	}
}

func TestScoreRubricFromRecordedGoogleResponse(t *testing.T) {
	var body map[string]any
	srv := fixtureServer(t, "rubric_google_response.json", func(b map[string]any) { body = b })
	client, err := aisdk.NewGoogleClient(aisdk.WithBaseURL(srv.URL), aisdk.WithAPIKey("k"))
	if err != nil {
		t.Fatal(err)
	}
	result, err := ScoreRubric(context.Background(), client, "", RubricInput{
		TargetLocale: "vi-VN",
		Source:       "Click Save to keep your changes.",
		Candidate:    "Nhấn Lưu để giữ thay đổi.",
		Reference:    "Nhấp vào Lưu để giữ các thay đổi của bạn.",
	})
	if err != nil {
		t.Fatalf("ScoreRubric: %v", err)
	}
	if body["model"] != "gemini-decision-2" {
		t.Errorf("model = %v", body["model"])
	}
	if questions, _ := body["questions"].(map[string]any); len(questions) != 5 {
		t.Errorf("questions = %d, want 5", len(questions))
	}
	// 0.35*4.8/5 + 0.20*3/5 + 0.20*5/5 + 0.15*4/5 + 0.10*5/5 = 0.876
	if result.Score != 0.876 {
		t.Errorf("score = %v, want 0.876", result.Score)
	}
	if result.Dimensions["terminology"] != 3 {
		t.Errorf("terminology = %v", result.Dimensions["terminology"])
	}
	if result.InputTokens != 612 {
		t.Errorf("input tokens = %d", result.InputTokens)
	}
	if got := result.Rationale(); !strings.HasPrefix(got, "Decision rubric: terminology 3.0/5, localeFit 4.0/5") {
		t.Errorf("rationale = %q", got)
	}
}

type refusingDecider struct{ refuse map[string]bool }

func (d refusingDecider) ExperimentalDecide(_ context.Context, req aisdk.DecideRequest) (*aisdk.DecideResult, error) {
	answers := map[string]aisdk.Answer{}
	top := 4.0
	for id := range req.Questions {
		if d.refuse[id] {
			answers[id] = aisdk.Answer{Type: aisdk.AnswerRefusal}
			continue
		}
		answers[id] = aisdk.Answer{Type: aisdk.QuestionScore, Score: &top}
	}
	return &aisdk.DecideResult{Answers: answers}, nil
}

func TestScoreRubricReweightsRefusedDimensions(t *testing.T) {
	result, err := ScoreRubric(context.Background(), refusingDecider{refuse: map[string]bool{"accuracy": true}}, "", RubricInput{Candidate: "x"})
	if err != nil {
		t.Fatal(err)
	}
	if result.Score != 1 || len(result.Refused) != 1 {
		t.Errorf("result = %+v", result)
	}
	all := map[string]bool{}
	for _, dimension := range LocalisationRubric {
		all[dimension.Key] = true
	}
	if _, err := ScoreRubric(context.Background(), refusingDecider{refuse: all}, "", RubricInput{Candidate: "x"}); err == nil {
		t.Error("expected an error when every dimension is refused")
	}
}

func TestNormalizeModel(t *testing.T) {
	cases := map[string]string{
		"":                         "google/gemini-decision-2",
		"gemini-decision-2":        "google/gemini-decision-2",
		"google/gemini-decision-2": "google/gemini-decision-2",
		"gemini-decision-1":        "google/gemini-decision-1",
		"google/gemini-decision-1": "google/gemini-decision-1",
		" GEMINI-DECISION-1 ":      "google/gemini-decision-1",
		"jev":                      "typesafe-ai/jev",
	}
	for model, want := range cases {
		t.Run(model, func(t *testing.T) {
			if got := NormalizeModel(model); got != want {
				t.Fatalf("NormalizeModel(%q) = %q, want %q", model, got, want)
			}
			if strings.HasPrefix(want, "google/") && EstimateCostUSD(model, 1_000_000) != 0.10 {
				t.Fatalf("unexpected cost for %q", model)
			}
		})
	}
}

func TestResolveProvider(t *testing.T) {
	env := func(values map[string]string) func(string) string {
		return func(key string) string { return values[key] }
	}
	cases := []struct {
		name, provider, model string
		env                   map[string]string
		want                  string
		wantErr               bool
	}{
		{"auto prefers gemini key for google", "", "", map[string]string{"GEMINI_API_KEY": "g", "AI_GATEWAY_API_KEY": "v"}, ProviderGemini, false},
		{"auto falls back to gateway", "auto", "", map[string]string{"AI_GATEWAY_API_KEY": "v"}, ProviderGateway, false},
		{"jev always gateway", "", "jev", map[string]string{"GEMINI_API_KEY": "g", "AI_GATEWAY_API_KEY": "v"}, ProviderGateway, false},
		{"jev without gateway key", "", "typesafe-ai/jev", map[string]string{"GEMINI_API_KEY": "g"}, "", true},
		{"no keys", "", "", nil, "", true},
		{"gemini provider rejects jev", "gemini", "jev", nil, "", true},
		{"explicit gateway", "gateway", "google/gemini-decision-1", nil, ProviderGateway, false},
		{"unknown provider", "openai", "", nil, "", true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := ResolveProvider(tc.provider, tc.model, env(tc.env))
			if (err != nil) != tc.wantErr {
				t.Fatalf("err = %v", err)
			}
			if got != tc.want {
				t.Errorf("provider = %q, want %q", got, tc.want)
			}
		})
	}
}

func TestParseChecks(t *testing.T) {
	checks, err := ParseChecks([]string{"quality", "omission", "omission"})
	if err != nil {
		t.Fatal(err)
	}
	if fmt.Sprint(checks) != "[omission quality]" {
		t.Errorf("checks = %v", checks)
	}
	if _, err := ParseChecks([]string{"grammar"}); err == nil {
		t.Error("expected unknown check error")
	}
}
