package evals

import (
	"context"
	"fmt"
	"math"
)

// Outcomes of a run for the candidate.
const (
	OutcomeBetter       = "better"
	OutcomeWorse        = "worse"
	OutcomeNoDifference = "no_clear_difference"
	// OutcomeTooFew means too few pairs had a winner, or too many strings could not be compared.
	OutcomeTooFew = "too_few"
)

const (
	// minDecidedPairs is the fewest pairs with a winner that a result may rest on.
	minDecidedPairs = 30
	// minComparedShare is the share of the test set that must have been compared.
	minComparedShare = 0.9
	// minHumanChoices is how many choices of people the judge is checked against.
	minHumanChoices = 50
	// minJudgeAgreement is the share of them that the judge must agree with.
	minJudgeAgreement = 0.7
)

// VersionSummary is how one version did.
type VersionSummary struct {
	Wins int `json:"wins"`
	// Broken is how many answers broke a fixed check.
	Broken int `json:"broken"`
	// Similarity is the average closeness to the approved translations, 0 to 100.
	Similarity float64 `json:"similarity"`
	Usage      Usage   `json:"usage"`
}

// add counts an answer; summarize turns the similarities' sum into their average.
func (v *VersionSummary) add(answer Answer) {
	if !answer.passed() {
		v.Broken++
	}
	v.Similarity += float64(answer.Similarity)
}

// Summary is a run's result.
type Summary struct {
	Outcome string `json:"outcome"`
	Strings int    `json:"strings"`
	// Compared is how many strings got an answer from both versions and a verdict.
	Compared  int            `json:"compared"`
	Ties      int            `json:"ties"`
	Baseline  VersionSummary `json:"baseline"`
	Candidate VersionSummary `json:"candidate"`
	Judge     Usage          `json:"judge"`
	// WinRate is the candidate's share of the pairs with a winner, 0 when there are none.
	WinRate float64 `json:"winRate"`
	// PassMark is the win rate the candidate needed.
	PassMark float64 `json:"passMark"`
	// FailureCodes counts why strings could not be compared.
	FailureCodes map[string]int `json:"failureCodes"`
}

// PassMark is the win rate from which a lead is unlikely to be chance (95%), for a number of pairs
// with a winner: 56% for 300.
func PassMark(decided int) float64 {
	if decided < 1 {
		return 1
	}
	return min(1, 0.5+1.96*0.5/math.Sqrt(float64(decided)))
}

// summarize works out the result of a run of total strings.
func summarize(total int, results []result, usage ChunkUsage) Summary {
	summary := Summary{Strings: total, Judge: usage.Judge, FailureCodes: map[string]int{}}
	summary.Baseline.Usage, summary.Candidate.Usage = usage.Baseline, usage.Candidate
	for _, r := range results {
		if r.FailureCode != "" {
			summary.FailureCodes[r.FailureCode]++
		}
		if r.Winner == "" || r.Baseline == nil || r.Candidate == nil {
			continue
		}
		summary.Compared++
		switch r.Winner {
		case Baseline:
			summary.Baseline.Wins++
		case Candidate:
			summary.Candidate.Wins++
		default:
			summary.Ties++
		}
		summary.Baseline.add(*r.Baseline)
		summary.Candidate.add(*r.Candidate)
	}
	if summary.Compared > 0 {
		summary.Baseline.Similarity /= float64(summary.Compared)
		summary.Candidate.Similarity /= float64(summary.Compared)
	}
	decided := summary.Baseline.Wins + summary.Candidate.Wins
	summary.PassMark = PassMark(decided)
	if decided > 0 {
		summary.WinRate = float64(summary.Candidate.Wins) / float64(decided)
	}
	switch {
	case decided < minDecidedPairs || float64(summary.Compared) < minComparedShare*float64(total):
		summary.Outcome = OutcomeTooFew
	case summary.WinRate >= summary.PassMark && summary.Candidate.Broken <= summary.Baseline.Broken:
		summary.Outcome = OutcomeBetter
	case 1-summary.WinRate >= summary.PassMark:
		summary.Outcome = OutcomeWorse
	default:
		summary.Outcome = OutcomeNoDifference
	}
	return summary
}

// Statuses of a JudgeCheck.
const (
	JudgeUnchecked  = "unchecked"
	JudgeTrusted    = "trusted"
	JudgeNotTrusted = "not_trusted"
)

// JudgeCheck says how often the judge and people picked the same version. The result of a judge
// that is not trusted does not count.
type JudgeCheck struct {
	Status string `json:"status"`
	// Choices is how many times a person named a winner for a pair in which the judge did too.
	Choices   int     `json:"choices"`
	Agreement float64 `json:"agreement"`
	// ChoicesNeeded is how many there must be before the judge is checked.
	ChoicesNeeded int `json:"choicesNeeded"`
}

func checkJudge(choices, agreed int) JudgeCheck {
	check := JudgeCheck{Status: JudgeUnchecked, Choices: choices, ChoicesNeeded: minHumanChoices}
	if choices > 0 {
		check.Agreement = float64(agreed) / float64(choices)
	}
	if choices >= minHumanChoices {
		check.Status = JudgeNotTrusted
		if check.Agreement >= minJudgeAgreement {
			check.Status = JudgeTrusted
		}
	}
	return check
}

// LoadJudgeCheck compares a run's judge with the choices people made without seeing its verdict.
func LoadJudgeCheck(ctx context.Context, db DB, runID string) (JudgeCheck, error) {
	var choices, agreed int
	if err := db.QueryRow(ctx, `
select count(*), count(*) filter (where h.choice = r.winner)
from eval_human_choices h
join eval_results r on r.run_id = h.run_id and r.test_string_id = h.test_string_id
where h.run_id = $1::uuid and r.decided_by = 'judge' and h.choice <> 'tie' and r.winner <> 'tie'`, runID).Scan(&choices, &agreed); err != nil {
		return JudgeCheck{}, fmt.Errorf("compare judge with people: %w", err)
	}
	return checkJudge(choices, agreed), nil
}
