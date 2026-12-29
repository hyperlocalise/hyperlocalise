package evals

import (
	"context"
	"fmt"
	"math"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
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
	// The judge is checked against this many choices of people: 50, or fewer in a small eval.
	minHumanChoices = 20
	maxHumanChoices = 50
	// minJudgeAgreement is the share of them that the judge must agree with.
	minJudgeAgreement = 0.7
)

// VersionSummary is how one version did.
type VersionSummary struct {
	Wins int `json:"wins"`
	// Broken is how many answers broke a fixed check.
	Broken int `json:"broken"`
	// Similarity is the average closeness to the approved translations that a person wrote or
	// changed, 0 to 100, and 0 when there are none (Summary.References).
	Similarity float64 `json:"similarity"`
	// EditEffort is how much of the text, 0 to 100, a translator would have had to change to get to
	// the approved translations. It rests on the same strings, and long ones count for more.
	EditEffort float64 `json:"editEffort"`
	// Unedited is how many of those strings needed no change.
	Unedited int `json:"unedited"`
	// Problems counts why the judge picked the other version, where it said why.
	Problems map[string]int `json:"problems"`
	Usage    Usage          `json:"usage"`
}

// add counts an answer.
func (v *VersionSummary) add(answer Answer) {
	if !answer.passed() {
		v.Broken++
	}
}

// measure compares an answer with an approved translation that a person wrote or changed, of length
// characters. It returns how much text there was to compare.
func (v *VersionSummary) measure(answer Answer, length int) float64 {
	size := float64(max(utf8.RuneCountInString(answer.Text), length))
	v.Similarity += float64(answer.Similarity)
	v.EditEffort += size * float64(100-answer.Similarity)
	if answer.Similarity == 100 {
		v.Unedited++
	}
	return size
}

// average turns the sums that measure made into averages.
func (v *VersionSummary) average(strings int, size float64) {
	if strings > 0 {
		v.Similarity /= float64(strings)
	}
	if size > 0 {
		v.EditEffort /= size
	}
}

func (v *VersionSummary) lose(problem string) {
	if problem != "" {
		v.Problems[problem]++
	}
}

// Summary is a run's result.
type Summary struct {
	Outcome string `json:"outcome"`
	Strings int    `json:"strings"`
	// Compared is how many strings got an answer from both versions and a verdict.
	Compared int `json:"compared"`
	Ties     int `json:"ties"`
	// References is how many of the compared strings have an approved translation that a person wrote
	// or changed. Similarity rests on them.
	References int            `json:"references"`
	Baseline   VersionSummary `json:"baseline"`
	Candidate  VersionSummary `json:"candidate"`
	Judge      Usage          `json:"judge"`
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
	summary.Baseline.Problems, summary.Candidate.Problems = map[string]int{}, map[string]int{}
	var baselineSize, candidateSize float64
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
			summary.Candidate.lose(r.Problem)
		case Candidate:
			summary.Candidate.Wins++
			summary.Baseline.lose(r.Problem)
		default:
			summary.Ties++
		}
		summary.Baseline.add(*r.Baseline)
		summary.Candidate.add(*r.Candidate)
		if !r.ReferenceFromAI {
			summary.References++
			baselineSize += summary.Baseline.measure(*r.Baseline, r.ReferenceLength)
			candidateSize += summary.Candidate.measure(*r.Candidate, r.ReferenceLength)
		}
	}
	summary.Baseline.average(summary.References, baselineSize)
	summary.Candidate.average(summary.References, candidateSize)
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
	// Possible is false when the judge named a winner for too few strings to be checked on them.
	Possible bool `json:"possible"`
	// People is how many took part, also those who found every pair equal.
	People int `json:"people"`
}

// checkJudge judges the judge. picks is how many strings it named a winner for.
func checkJudge(picks, choices, agreed int) JudgeCheck {
	// People may find some of the pairs equal, so a small eval needs fewer choices than it has pairs.
	needed := min(maxHumanChoices, max(minHumanChoices, picks*4/5))
	check := JudgeCheck{Status: JudgeUnchecked, Choices: choices, ChoicesNeeded: needed, Possible: picks >= minHumanChoices}
	if choices > 0 {
		check.Agreement = float64(agreed) / float64(choices)
	}
	if choices >= needed {
		check.Status = JudgeNotTrusted
		if check.Agreement >= minJudgeAgreement {
			check.Status = JudgeTrusted
		}
	}
	return check
}

// LoadJudgeCheck compares a run's judge with the choices people made without seeing its verdict.
func LoadJudgeCheck(ctx context.Context, db DB, runID string) (JudgeCheck, error) {
	checks, err := LoadJudgeChecks(ctx, db, []string{runID})
	return checks[runID], err
}

// LoadJudgeChecks does so for several runs, by their id.
func LoadJudgeChecks(ctx context.Context, db DB, runIDs []string) (map[string]JudgeCheck, error) {
	checks := make(map[string]JudgeCheck, len(runIDs))
	for _, id := range runIDs {
		checks[id] = checkJudge(0, 0, 0)
	}
	rows, err := db.Query(ctx, `
select r.run_id::text, count(distinct h.user_id),
  count(distinct r.test_string_id) filter (where r.winner <> 'tie'),
  count(h.choice) filter (where h.choice <> 'tie' and r.winner <> 'tie'),
  count(h.choice) filter (where h.choice = r.winner and r.winner <> 'tie')
from eval_results r
left join eval_human_choices h on h.run_id = r.run_id and h.test_string_id = r.test_string_id
where r.run_id = any($1::uuid[]) and r.decided_by = 'judge'
group by r.run_id`, runIDs)
	if err != nil {
		return nil, fmt.Errorf("compare judges with people: %w", err)
	}
	var id string
	var people, picks, choices, agreed int
	if _, err := pgx.ForEachRow(rows, []any{&id, &people, &picks, &choices, &agreed}, func() error {
		check := checkJudge(picks, choices, agreed)
		check.People = people
		checks[id] = check
		return nil
	}); err != nil {
		return nil, fmt.Errorf("compare judges with people: %w", err)
	}
	return checks, nil
}
