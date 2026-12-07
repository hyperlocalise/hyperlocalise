package evalsvc

import (
	"fmt"
	"math"
	"sort"
	"strings"
)

// HumanLabel is a human quality score for one run's translation, 0–1.
type HumanLabel struct {
	CaseID       string  `json:"caseId" yaml:"caseId"`
	Locale       string  `json:"locale" yaml:"locale"`
	ExperimentID string  `json:"experimentId" yaml:"experimentId"`
	Score        float64 `json:"score" yaml:"score"`
}

// Correlation compares two score series over the runs both have.
type Correlation struct {
	Pairs    int      `json:"pairs"`
	Pearson  *float64 `json:"pearson,omitempty"`
	Spearman *float64 `json:"spearman,omitempty"`
	// MeanAbsoluteDifference is the mean |a-b| on the 0–1 scale.
	MeanAbsoluteDifference *float64 `json:"meanAbsoluteDifference,omitempty"`
}

// JudgeCost summarises what one report's judge spent.
type JudgeCost struct {
	Mode                  string  `json:"mode,omitempty"`
	Provider              string  `json:"provider,omitempty"`
	Model                 string  `json:"model,omitempty"`
	JudgeCalls            int     `json:"judgeCalls"`
	FailedJudges          int     `json:"failedJudges"`
	TotalJudgeLatencyMS   float64 `json:"totalJudgeLatencyMs"`
	AverageJudgeLatencyMS float64 `json:"averageJudgeLatencyMs"`
	DecisionInputTokens   int     `json:"decisionInputTokens,omitempty"`
	EstimatedCostUSD      float64 `json:"estimatedCostUsd,omitempty"`
}

// JudgeCorrelationReport is the outcome of CorrelateJudges.
type JudgeCorrelationReport struct {
	Reference          JudgeCost    `json:"reference"`
	Candidate          JudgeCost    `json:"candidate"`
	CandidateReference Correlation  `json:"candidateVsReference"`
	CandidateHuman     *Correlation `json:"candidateVsHuman,omitempty"`
	ReferenceHuman     *Correlation `json:"referenceVsHuman,omitempty"`
}

func runKey(caseID, locale, experimentID string) string {
	return strings.TrimSpace(caseID) + "\x00" + strings.TrimSpace(locale) + "\x00" + strings.TrimSpace(experimentID)
}

// judgeScores maps each run with a judge score to that score.
func judgeScores(report Report) map[string]float64 {
	out := map[string]float64{}
	for _, run := range report.Runs {
		if run.JudgeAggregateScore != nil {
			out[runKey(run.CaseID, run.TargetLocale, run.ExperimentID)] = *run.JudgeAggregateScore
		}
	}
	return out
}

func judgeCost(report Report) JudgeCost {
	cost := JudgeCost{}
	if llm := report.LLMEvaluation; llm != nil {
		cost.Mode = llm.Mode
		cost.Provider = llm.Provider
		cost.Model = llm.Model
		cost.JudgeCalls = llm.SuccessfulJudges + llm.FailedJudges
		cost.FailedJudges = llm.FailedJudges
		cost.TotalJudgeLatencyMS = llm.TotalJudgeLatencyMS
		cost.AverageJudgeLatencyMS = llm.AverageJudgeLatencyMS
		cost.DecisionInputTokens = llm.DecisionInputTokens
		cost.EstimatedCostUSD = llm.EstimatedCostUSD
	}
	return cost
}

// CorrelateJudges compares a candidate judge (for example the decision judge)
// with a reference judge (for example the LLM judge) run on the same eval set
// and experiments, and both with human labels when given. Runs are matched by
// case, locale and experiment; translations should be identical, so run the
// reference first and give the candidate the same experiments.
func CorrelateJudges(reference, candidate Report, labels []HumanLabel) (JudgeCorrelationReport, error) {
	refScores := judgeScores(reference)
	candScores := judgeScores(candidate)
	if len(refScores) == 0 {
		return JudgeCorrelationReport{}, fmt.Errorf("reference report has no judge scores")
	}
	if len(candScores) == 0 {
		return JudgeCorrelationReport{}, fmt.Errorf("candidate report has no judge scores")
	}
	out := JudgeCorrelationReport{
		Reference:          judgeCost(reference),
		Candidate:          judgeCost(candidate),
		CandidateReference: correlate(candScores, refScores),
	}
	if out.CandidateReference.Pairs == 0 {
		return out, fmt.Errorf("reports share no runs; run both on the same eval set and experiments")
	}
	if len(labels) > 0 {
		human := map[string]float64{}
		for i, label := range labels {
			if label.Score < 0 || label.Score > 1 {
				return out, fmt.Errorf("labels[%d].score: must be within [0,1]", i)
			}
			human[runKey(label.CaseID, label.Locale, label.ExperimentID)] = label.Score
		}
		candidateHuman := correlate(candScores, human)
		referenceHuman := correlate(refScores, human)
		out.CandidateHuman = &candidateHuman
		out.ReferenceHuman = &referenceHuman
	}
	return out, nil
}

func correlate(a, b map[string]float64) Correlation {
	keys := make([]string, 0, len(a))
	for key := range a {
		if _, ok := b[key]; ok {
			keys = append(keys, key)
		}
	}
	sort.Strings(keys)
	xs := make([]float64, len(keys))
	ys := make([]float64, len(keys))
	diff := 0.0
	for i, key := range keys {
		xs[i], ys[i] = a[key], b[key]
		diff += math.Abs(xs[i] - ys[i])
	}
	out := Correlation{Pairs: len(keys)}
	if len(keys) > 0 {
		mad := round3(diff / float64(len(keys)))
		out.MeanAbsoluteDifference = &mad
	}
	if p, ok := Pearson(xs, ys); ok {
		p = round3(p)
		out.Pearson = &p
	}
	if s, ok := Spearman(xs, ys); ok {
		s = round3(s)
		out.Spearman = &s
	}
	return out
}

// Pearson returns the Pearson correlation of xs and ys. It reports false for
// fewer than two pairs or a constant series.
func Pearson(xs, ys []float64) (float64, bool) {
	n := len(xs)
	if n < 2 || n != len(ys) {
		return 0, false
	}
	meanX, meanY := 0.0, 0.0
	for i := range xs {
		meanX += xs[i]
		meanY += ys[i]
	}
	meanX /= float64(n)
	meanY /= float64(n)
	var cov, varX, varY float64
	for i := range xs {
		dx, dy := xs[i]-meanX, ys[i]-meanY
		cov += dx * dy
		varX += dx * dx
		varY += dy * dy
	}
	if varX == 0 || varY == 0 {
		return 0, false
	}
	return cov / math.Sqrt(varX*varY), true
}

// Spearman returns the Spearman rank correlation, averaging tied ranks.
func Spearman(xs, ys []float64) (float64, bool) {
	if len(xs) != len(ys) {
		return 0, false
	}
	return Pearson(ranks(xs), ranks(ys))
}

func ranks(values []float64) []float64 {
	order := make([]int, len(values))
	for i := range order {
		order[i] = i
	}
	sort.SliceStable(order, func(i, j int) bool { return values[order[i]] < values[order[j]] })
	out := make([]float64, len(values))
	for i := 0; i < len(order); {
		j := i
		for j+1 < len(order) && values[order[j+1]] == values[order[i]] {
			j++
		}
		rank := float64(i+j)/2 + 1
		for k := i; k <= j; k++ {
			out[order[k]] = rank
		}
		i = j + 1
	}
	return out
}
