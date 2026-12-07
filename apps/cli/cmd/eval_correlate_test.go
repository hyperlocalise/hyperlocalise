package cmd

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/evalsvc"
)

func writeEvalReportFile(t *testing.T, path, mode string, scores []float64) {
	t.Helper()
	report := evalsvc.Report{LLMEvaluation: &evalsvc.LLMEvaluation{Enabled: true, Mode: mode, Model: "m", SuccessfulJudges: len(scores)}}
	for i, score := range scores {
		score := score
		report.Runs = append(report.Runs, evalsvc.RunResult{CaseID: string(rune('a' + i)), TargetLocale: "fr", ExperimentID: "e", JudgeAggregateScore: &score})
	}
	raw, err := json.Marshal(report)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, raw, 0o600); err != nil {
		t.Fatal(err)
	}
}

func TestEvalCorrelateCommand(t *testing.T) {
	dir := t.TempDir()
	reference := filepath.Join(dir, "llm.json")
	candidate := filepath.Join(dir, "decision.json")
	labels := filepath.Join(dir, "labels.yaml")
	output := filepath.Join(dir, "correlation.json")
	writeEvalReportFile(t, reference, "llm", []float64{0.9, 0.4, 0.7})
	writeEvalReportFile(t, candidate, "decision", []float64{0.8, 0.5, 0.6})
	if err := os.WriteFile(labels, []byte("- {caseId: a, locale: fr, experimentId: e, score: 1}\n- {caseId: b, locale: fr, experimentId: e, score: 0.2}\n- {caseId: c, locale: fr, experimentId: e, score: 0.6}\n"), 0o600); err != nil {
		t.Fatal(err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"eval", "correlate", "--reference", reference, "--candidate", candidate, "--labels", labels, "--output", output})
	if err := cmd.Execute(); err != nil {
		t.Fatalf("eval correlate: %v\n%s", err, out.String())
	}
	text := out.String()
	for _, want := range []string{"candidate vs reference", "candidate vs human", "reference vs human", "decision"} {
		if !strings.Contains(text, want) {
			t.Errorf("output missing %q:\n%s", want, text)
		}
	}
	if _, err := os.Stat(output); err != nil {
		t.Errorf("output file: %v", err)
	}
}

func TestEvalCompareRejectsMixedJudgeModes(t *testing.T) {
	dir := t.TempDir()
	baseline := filepath.Join(dir, "llm.json")
	candidate := filepath.Join(dir, "decision.json")
	writeEvalReportFile(t, baseline, "llm", []float64{0.9})
	writeEvalReportFile(t, candidate, "decision", []float64{0.8})
	for _, path := range []string{baseline, candidate} {
		raw, _ := os.ReadFile(path)
		var report evalsvc.Report
		_ = json.Unmarshal(raw, &report)
		score := 0.8
		report.LLMEvaluation.AggregateScore = &score
		raw, _ = json.Marshal(report)
		_ = os.WriteFile(path, raw, 0o600)
	}
	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"eval", "compare", "--candidate", candidate, "--baseline", baseline})
	if err := cmd.Execute(); err == nil || !strings.Contains(err.Error(), "score source mismatch") {
		t.Fatalf("err = %v", err)
	}
}
