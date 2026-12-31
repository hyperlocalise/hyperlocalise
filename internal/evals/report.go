package evals

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/csvsafe"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/reportcapture"
	"github.com/jackc/pgx/v5"
)

// Costs is what 1,000 words of a run's test set cost the workspace with each version's model, in US
// dollars. A side is null when the workspace has no recent job on that model: only past work says
// what a model costs a customer.
type Costs struct {
	Baseline  *float64 `json:"baseline"`
	Candidate *float64 `json:"candidate"`
}

// costWords is how many words a cost is for.
const costWords = 1000

// LoadCosts gives the costs of a finished run that compares two models, or nil. Versions with the
// same model differ in their prompt only, and past work doesn't say what a prompt adds. Engines are
// charged by the character, and those on the workspace's own key not by us.
func (s *Service) LoadCosts(ctx context.Context, organizationID string, run Run, versions []SavedVersion) (*Costs, error) {
	models := map[string]string{}
	for _, version := range versions {
		models[version.ID] = version.Model
	}
	baseline, candidate := models[run.BaselineVersionID], models[run.CandidateVersionID]
	if run.Status != RunDone || baseline == candidate || IsEngine(baseline) || IsEngine(candidate) {
		return nil, nil
	}
	rates, err := s.pastRates(ctx, organizationID, []string{baseline, candidate})
	if err != nil {
		return nil, err
	}
	costs := &Costs{}
	if len(rates) == 0 {
		return costs, nil
	}
	rows, err := s.DB.Query(ctx, `select source_text, char_length(source_text) from eval_test_strings where test_set_id = $1`, run.TestSetID)
	if err != nil {
		return nil, fmt.Errorf("read test strings: %w", err)
	}
	var text string
	var length, characters, words int
	if _, err := pgx.ForEachRow(rows, []any{&text, &length}, func() error {
		characters += length
		words += reportcapture.CountSourceWords(text, "")
		return nil
	}); err != nil {
		return nil, fmt.Errorf("read test strings: %w", err)
	}
	if words == 0 {
		return costs, nil
	}
	cost := func(model string) *float64 {
		rate, ok := rates[model]
		if !ok {
			return nil
		}
		usd := rate * float64(characters) / float64(words) * costWords
		return &usd
	}
	costs.Baseline, costs.Candidate = cost(baseline), cost(candidate)
	return costs, nil
}

// pastRates is what the workspace's last file translation jobs on each model were charged for a
// source character. Models without such jobs are missing. Keep it in step with readPastModelRate in
// apps/hyperlocalise-web/src/lib/billing/past-model-rate.ts, which estimates jobs.
func (s *Service) pastRates(ctx context.Context, organizationID string, models []string) (map[string]float64, error) {
	rows, err := s.DB.Query(ctx, `
with charges as (
  select model.id as model_id, job.job_id, job.charged
  from unnest($2::text[]) model(id)
  cross join lateral (
    select job_id, sum(amount_usd) as charged, max(created_at) as charged_at
    from usage_events
    where organization_id = $1::uuid
      and feature_id = $3
      and source = 'translation_job_complete'
      and job_id is not null
      and created_at > now() - interval '90 days'
    group by job_id
    -- A row that is not priced yet has nulls, which bool_and would skip.
    having bool_and(coalesce(
      usage_events.model_id = model.id and credential_source = 'gateway'
        and status = 'tracking_succeeded' and amount_usd > 0, false))
    order by charged_at desc
    limit 20
  ) job
), sized as (
  select charges.model_id, charges.charged, work.characters
  from charges
  cross join lateral (
    select sum(char_length(written.source_text)) as characters
    from (
      select distinct revision.translation_key_id, revision.target_locale, key.source_text
      from project_translation_revisions revision
      join project_translation_keys key on key.id = revision.translation_key_id
      where revision.source_job_id = charges.job_id
        and revision.organization_id = $1::uuid
        and revision.origin = 'machine'
    ) written
  ) work
  where work.characters > 0
)
select model_id, (sum(charged) / sum(characters))::float8 from sized group by model_id`,
		organizationID, models, autumn.AITokens)
	if err != nil {
		return nil, fmt.Errorf("read past costs: %w", err)
	}
	rates := map[string]float64{}
	var model string
	var rate float64
	if _, err := pgx.ForEachRow(rows, []any{&model, &rate}, func() error {
		rates[model] = rate
		return nil
	}); err != nil {
		return nil, fmt.Errorf("read past costs: %w", err)
	}
	return rates, nil
}

// What the export calls things.
var (
	exportWinners  = map[string]string{Baseline: "Current", Candidate: "New", Tie: "Equal"}
	exportDeciders = map[string]string{ByChecks: "Our checks", ByIdentical: "Both are identical", ByJudge: "AI judge"}
	exportProblems = map[string]string{
		ProblemMeaning: "Meaning", ProblemTerminology: "Terminology", ProblemStyle: "Style",
		ProblemFluency: "Fluency", ProblemFormatting: "Formatting",
	}
)

// ExportCSV gives every string of a run that has ended, as a file for spreadsheets.
func (s *Service) ExportCSV(ctx context.Context, organizationID, runID string) (body []byte, filename string, err error) {
	run, err := s.Run(ctx, organizationID, runID)
	if err != nil {
		return nil, "", err
	}
	versions, sets, err := s.RunParts(ctx, organizationID, []Run{run})
	if err != nil {
		return nil, "", err
	}
	results, _, err := s.Results(ctx, organizationID, run.ID, ResultFilter{Limit: MaxTestStrings})
	if err != nil {
		return nil, "", err
	}
	names := map[string]string{}
	for _, version := range versions {
		names[version.ID] = version.Name
	}
	// Excel reads a CSV file as UTF-8 only with this mark in front.
	out := bytes.NewBufferString("\ufeff")
	writer := csv.NewWriter(out)
	writer.UseCRLF = true
	rows := [][]string{{
		"Key", "Source", "Approved translation", "Approved translation is an unchanged AI draft",
		"Current: " + names[run.BaselineVersionID], "New: " + names[run.CandidateVersionID],
		"Better", "Decided by", "What was wrong", "Reason",
	}}
	for _, result := range results {
		winner := "Not compared"
		if result.Winner != nil {
			winner = exportWinners[*result.Winner]
		}
		fromAI := "No"
		if result.ReferenceFromAI {
			fromAI = "Yes"
		}
		rows = append(rows, []string{
			result.Key, result.SourceText, result.ReferenceText, fromAI,
			answerText(result.Baseline), answerText(result.Candidate),
			winner, exportDeciders[deref(result.DecidedBy)], exportProblems[deref(result.Problem)], deref(result.Reason),
		})
	}
	for _, row := range rows {
		if err := writer.Write(csvsafe.EscapeRow(row)); err != nil {
			return nil, "", err
		}
	}
	writer.Flush()
	name := "eval"
	if len(sets) == 1 {
		name += "-" + sets[0].TargetLocale
	}
	return out.Bytes(), name + "-" + run.CreatedAt.UTC().Format("2006-01-02") + ".csv", writer.Error()
}

// answerText is the translation in a saved answer, empty when there is none.
func answerText(raw json.RawMessage) string {
	var answer Answer
	if len(raw) == 0 || json.Unmarshal(raw, &answer) != nil {
		return ""
	}
	return answer.Text
}

func deref(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}
