package evalsvc

import (
	"math"
	"testing"
)

func TestPearsonAndSpearman(t *testing.T) {
	xs := []float64{0.1, 0.4, 0.5, 0.9}
	ys := []float64{0.2, 0.3, 0.6, 0.8}
	p, ok := Pearson(xs, ys)
	if !ok || math.Abs(p-0.9434) > 1e-3 {
		t.Errorf("pearson = %v %v", p, ok)
	}
	s, ok := Spearman(xs, ys)
	if !ok || s != 1 {
		t.Errorf("spearman = %v %v", s, ok)
	}
	if _, ok := Pearson([]float64{1, 1}, []float64{0, 1}); ok {
		t.Error("constant series should have no correlation")
	}
	tied := ranks([]float64{0.5, 0.1, 0.5})
	if tied[0] != 2.5 || tied[1] != 1 || tied[2] != 2.5 {
		t.Errorf("ranks = %v", tied)
	}
}

func reportWithScores(mode string, scores map[string]float64) Report {
	report := Report{LLMEvaluation: &LLMEvaluation{Enabled: true, Mode: mode, SuccessfulJudges: len(scores), TotalJudgeLatencyMS: 100}}
	for caseID, score := range scores {
		score := score
		report.Runs = append(report.Runs, RunResult{CaseID: caseID, TargetLocale: "fr", ExperimentID: "e1", JudgeAggregateScore: &score})
	}
	return report
}

func TestCorrelateJudges(t *testing.T) {
	reference := reportWithScores("llm", map[string]float64{"a": 0.9, "b": 0.5, "c": 0.2, "d": 0.7})
	candidate := reportWithScores("decision", map[string]float64{"a": 0.85, "b": 0.6, "c": 0.3, "z": 0.1})
	candidate.LLMEvaluation.DecisionInputTokens = 1000
	labels := []HumanLabel{
		{CaseID: "a", Locale: "fr", ExperimentID: "e1", Score: 1},
		{CaseID: "b", Locale: "fr", ExperimentID: "e1", Score: 0.5},
		{CaseID: "c", Locale: "fr", ExperimentID: "e1", Score: 0},
	}
	result, err := CorrelateJudges(reference, candidate, labels)
	if err != nil {
		t.Fatal(err)
	}
	if result.CandidateReference.Pairs != 3 {
		t.Errorf("pairs = %d, want 3", result.CandidateReference.Pairs)
	}
	if result.CandidateReference.Spearman == nil || *result.CandidateReference.Spearman != 1 {
		t.Errorf("spearman = %v", result.CandidateReference.Spearman)
	}
	if result.CandidateHuman == nil || result.CandidateHuman.Pairs != 3 || result.ReferenceHuman == nil {
		t.Errorf("human = %+v %+v", result.CandidateHuman, result.ReferenceHuman)
	}
	if result.Candidate.Mode != "decision" || result.Candidate.DecisionInputTokens != 1000 {
		t.Errorf("candidate cost = %+v", result.Candidate)
	}
	if _, err := CorrelateJudges(reference, candidate, []HumanLabel{{Score: 2}}); err == nil {
		t.Error("expected out-of-range label error")
	}
	if _, err := CorrelateJudges(reference, reportWithScores("decision", map[string]float64{"x": 1}), nil); err == nil {
		t.Error("expected an error when reports share no runs")
	}
}
