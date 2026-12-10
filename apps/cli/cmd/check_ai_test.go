package cmd

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/aiqa"
	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/runsvc"
	"github.com/hyperlocalise/hyperlocalise/internal/aisdk"
)

// setupCheckAIProject writes a project with two translated keys and one
// missing key, and a qa.ai block that raises the omission threshold.
func setupCheckAIProject(t *testing.T) (configPath, sourcePath string) {
	t.Helper()
	dir := t.TempDir()
	configPath = filepath.Join(dir, "i18n.jsonc")
	sourcePath = filepath.Join(dir, "en", "strings.json")
	targetPath := filepath.Join(dir, "fr", "strings.json")
	for _, path := range []string{sourcePath, targetPath} {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	source := "{\n  \"cart\": \"Your cart is empty. Add items to continue.\",\n  \"greeting\": \"Welcome back\",\n  \"missing\": \"Not yet\"\n}\n"
	target := "{\n  \"cart\": \"Votre panier est plein.\",\n  \"greeting\": \"Bon retour\"\n}\n"
	if err := os.WriteFile(sourcePath, []byte(source), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(targetPath, []byte(target), 0o600); err != nil {
		t.Fatal(err)
	}
	config := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}},
	  "qa": {"ai": {"provider": "gateway", "severity": "error", "thresholds": {"omission": 0.85}}}
	}`
	if err := os.WriteFile(configPath, []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}
	return configPath, sourcePath
}

// useCheckAIDecider swaps the decision client for the test.
func useCheckAIDecider(t *testing.T, decider aiqa.Decider, gotProvider *aiqa.ProviderConfig) {
	t.Helper()
	previous := newCheckAIDecider
	newCheckAIDecider = func(cfg aiqa.ProviderConfig) (aiqa.Resolved, error) {
		if gotProvider != nil {
			*gotProvider = cfg
		}
		return aiqa.Resolved{Decider: decider, Provider: "gateway", Model: aiqa.NormalizeModel(cfg.Model)}, nil
	}
	t.Cleanup(func() { newCheckAIDecider = previous })
}

func TestCheckCommandAIReportsDecisionFindingsFromRecordedResponse(t *testing.T) {
	fixture, err := os.ReadFile("testdata/check_ai_response.json")
	if err != nil {
		t.Fatal(err)
	}
	var questionCount int
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Questions map[string]any `json:"questions"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		questionCount = len(body.Questions)
		_, _ = w.Write(fixture)
	}))
	defer srv.Close()
	client, err := aisdk.NewClient(aisdk.WithBaseURL(srv.URL), aisdk.WithAPIKey("k"))
	if err != nil {
		t.Fatal(err)
	}
	var gotProvider aiqa.ProviderConfig
	useCheckAIDecider(t, client, &gotProvider)

	configPath, _ := setupCheckAIProject(t)
	report := executeCheckJSON(t, configPath, "", "--no-fail", "--ai", "--ai-model", "gemini-decision-1")

	if gotProvider.Provider != "gateway" || gotProvider.Model != "gemini-decision-1" {
		t.Errorf("provider config = %+v", gotProvider)
	}
	if questionCount != 12 {
		t.Errorf("questions = %d, want 12 (the missing key is not sent)", questionCount)
	}
	byType := map[string]checkFinding{}
	for _, finding := range report.Findings {
		byType[finding.Type] = finding
	}
	if _, ok := byType["ai_omission"]; ok {
		t.Errorf("omission at 0.80 should stay under the configured 0.85 threshold")
	}
	mistranslation, ok := byType["ai_mistranslation"]
	if !ok {
		t.Fatalf("missing ai_mistranslation in %+v", report.Findings)
	}
	if mistranslation.Key != "cart" || mistranslation.Severity != checkSeverityError || mistranslation.Probability == nil || *mistranslation.Probability != 0.93 {
		t.Errorf("mistranslation = %+v", mistranslation)
	}
	if mistranslation.AnnotationLine != 2 {
		t.Errorf("annotation line = %d, want 2", mistranslation.AnnotationLine)
	}
	quality, ok := byType["ai_quality"]
	if !ok || quality.Score == nil || *quality.Score != 0.15 {
		t.Errorf("quality = %+v", quality)
	}
	if _, ok := byType[checkNotLocalized]; !ok {
		t.Errorf("rule-based findings should still run with --ai")
	}
	if report.AI == nil || report.AI.Keys != 2 || report.AI.Calls != 1 || report.AI.InputTokens != 980 {
		t.Errorf("ai summary = %+v", report.AI)
	}
	for _, name := range []string{"ai_mistranslation", "ai_quality"} {
		found := false
		for _, check := range report.Checks {
			found = found || check == name
		}
		if !found {
			t.Errorf("report checks %v missing %s", report.Checks, name)
		}
	}
}

// cleanDecider answers every question as clean and records the keys it saw.
type cleanDecider struct {
	keys []string
}

func (d *cleanDecider) ExperimentalDecide(_ context.Context, req aisdk.DecideRequest) (*aisdk.DecideResult, error) {
	raw, _ := json.Marshal(req.State)
	var state struct {
		Segments []struct {
			Key string `json:"key"`
		} `json:"segments"`
	}
	_ = json.Unmarshal(raw, &state)
	for _, segment := range state.Segments {
		d.keys = append(d.keys, segment.Key)
	}
	low, high := 0.0, 4.0
	answers := map[string]aisdk.Answer{}
	for id, question := range req.Questions {
		if question.Type == aisdk.QuestionScore {
			answers[id] = aisdk.Answer{Type: aisdk.QuestionScore, Score: &high}
		} else {
			answers[id] = aisdk.Answer{Type: aisdk.QuestionBoolean, Probability: &low}
		}
	}
	return &aisdk.DecideResult{Answers: answers}, nil
}

func TestCheckCommandAIWithDiffStdinChecksChangedKeysOnly(t *testing.T) {
	decider := &cleanDecider{}
	useCheckAIDecider(t, decider, nil)
	configPath, sourcePath := setupCheckAIProject(t)

	report := executeCheckJSON(t, configPath, unifiedDiffForPath(sourcePath, `@@ -1,5 +1,5 @@
 {
-  "cart": "Your cart is empty.",
+  "cart": "Your cart is empty. Add items to continue.",
   "greeting": "Welcome back",
   "missing": "Not yet"
 }
`), "--diff-stdin", "--no-fail", "--ai", "--ai-check", "mistranslation,quality")

	if strings.Join(decider.keys, ",") != "cart" {
		t.Errorf("keys sent = %v, want only cart", decider.keys)
	}
	if report.AI == nil || report.AI.Keys != 1 {
		t.Errorf("ai summary = %+v", report.AI)
	}
	for _, check := range report.Checks {
		if check == "ai_omission" {
			t.Errorf("--ai-check should limit checks, got %v", report.Checks)
		}
	}
}

func TestCheckCommandFixWithAIRunsDecisionPassOnce(t *testing.T) {
	decider := &cleanDecider{}
	useCheckAIDecider(t, decider, nil)
	configPath, _ := setupCheckAIProject(t)

	orig := runCheckFixSvc
	t.Cleanup(func() { runCheckFixSvc = orig })
	runCheckFixSvc = func(context.Context, runsvc.Input) (runsvc.Report, error) {
		return runsvc.Report{}, nil
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--fix", "--no-fail", "--format", "json", "--ai", "--ai-check", "mistranslation"})
	if err := cmd.Execute(); err != nil {
		t.Fatalf("check --fix --ai: %v\n%s", err, out.String())
	}

	if got := strings.Join(decider.keys, ","); got != "cart,greeting" {
		t.Errorf("keys sent = %q, want each key once", got)
	}
	_, afterOut, ok := strings.Cut(out.String(), "After fix:")
	if !ok {
		t.Fatalf("missing after-fix report in %s", out.String())
	}
	var after checkReport
	if err := json.Unmarshal([]byte(afterOut), &after); err != nil {
		t.Fatalf("decode after-fix report: %v\n%s", err, afterOut)
	}
	if after.AI == nil || after.AI.Keys != 2 {
		t.Errorf("after-fix ai summary = %+v, want the first run's", after.AI)
	}
	found := false
	for _, check := range after.Checks {
		found = found || check == "ai_mistranslation"
	}
	if !found {
		t.Errorf("after-fix checks %v missing ai_mistranslation", after.Checks)
	}
}

func TestCarryOverCheckAIResultsKeepsFirstRunAIFindings(t *testing.T) {
	initial := checkReport{
		Checks: []string{checkNotLocalized, "ai_mistranslation"},
		Findings: []checkFinding{
			{Type: checkNotLocalized, Severity: checkSeverityError, Key: "missing"},
			{Type: "ai_mistranslation", Severity: checkSeverityError, Key: "cart"},
		},
		AI: &checkAISummary{Keys: 2, Calls: 1},
	}
	after := checkReport{Checks: []string{checkNotLocalized}}

	got := carryOverCheckAIResults(after, initial)
	if len(got.Findings) != 1 || got.Findings[0].Type != "ai_mistranslation" {
		t.Errorf("findings = %+v, want only the AI finding", got.Findings)
	}
	if got.Summary.Total != 1 || got.Summary.ByCheck["ai_mistranslation"] != 1 {
		t.Errorf("summary = %+v", got.Summary)
	}
	if strings.Join(got.Checks, ",") != checkNotLocalized+",ai_mistranslation" {
		t.Errorf("checks = %v", got.Checks)
	}
	if got.AI != initial.AI {
		t.Errorf("ai summary not carried over")
	}

	plain := carryOverCheckAIResults(after, checkReport{Findings: initial.Findings[:1]})
	if plain.AI != nil || len(plain.Findings) != 0 {
		t.Errorf("without --ai the verify report should be unchanged, got %+v", plain)
	}
}

func TestCheckCommandAIFlagsRequireAI(t *testing.T) {
	configPath, _ := setupCheckAIProject(t)
	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--ai-model", "jev"})
	if err := cmd.Execute(); err == nil || !strings.Contains(err.Error(), "require --ai") {
		t.Fatalf("err = %v", err)
	}
}

func TestCheckStylishAndTextShowAIProbability(t *testing.T) {
	probability, score := 0.91, 0.2
	report := checkReport{
		Checks: []string{"ai_omission"},
		Findings: []checkFinding{{
			Type: "ai_omission", Severity: checkSeverityWarning, Bucket: "ui", Locale: "fr",
			SourceFile: "en.json", TargetFile: "fr.json", Key: "cart",
			Message: "translation may leave out source content", Probability: &probability, Score: &score,
		}},
	}
	report.Summary = summarizeCheckFindings(report.Findings)
	var stylish, text bytes.Buffer
	if err := writeCheckReport(&stylish, report, "stylish"); err != nil {
		t.Fatal(err)
	}
	if err := writeCheckReport(&text, report, "text"); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(stylish.String(), "p=0.91") {
		t.Errorf("stylish output missing probability:\n%s", stylish.String())
	}
	if !strings.Contains(text.String(), "probability=0.910 score=0.200") {
		t.Errorf("text output missing probability:\n%s", text.String())
	}
}
