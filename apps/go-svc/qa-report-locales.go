package main

import (
	"context"
	"encoding/json"
	"slices"

	"github.com/google/uuid"
)

// A project can limit its owning team to some languages. A member of that team then sees and
// changes the QA findings of those languages only, and of the languages of their own shares of the
// project. The numbers of a scan cover the same findings as its list.

// qaReadLocalesSQL is the languages the person may read in a project aliased p, or null when they
// read every one.
func qaReadLocalesSQL(orgWide, user, org int) string {
	return `(case when $` + itoa(orgWide) + ` or ` + linkedProjectAllLocalesSQL(org, user) + ` then null
        else coalesce((select array_agg(distinct readable.locale order by readable.locale)
            from (` + linkedProjectReadLocalesSQL(org, user) + `) readable), '{}'::text[]) end)`
}

// canReadLocale reports whether the person may see the project's findings in a language.
func (p nativeQaProject) canReadLocale(locale string) bool {
	return p.ReadLocales == nil || slices.Contains(p.ReadLocales, locale)
}

// qaRunCounts are the findings of a scan in the languages the reader sees.
type qaRunCounts struct {
	byCheckType, bySeverity, byLocale map[string]int
}

func newQaRunCounts() qaRunCounts {
	return qaRunCounts{byCheckType: map[string]int{}, bySeverity: map[string]int{}, byLocale: map[string]int{}}
}

func (c qaRunCounts) totals() (findings, errors, warnings int) {
	for _, n := range c.bySeverity {
		findings += n
	}
	return findings, c.bySeverity["error"], findings - c.bySeverity["error"]
}

// countQaRunsInLocales counts the findings of each scan in its reader's languages, in every
// status, as the scan does.
func (api *qaReportAPI) countQaRunsInLocales(ctx context.Context, localesByRun map[uuid.UUID][]string) (map[uuid.UUID]qaRunCounts, error) {
	counts := make(map[uuid.UUID]qaRunCounts, len(localesByRun))
	runIDs, locales := []uuid.UUID{}, []string{}
	for runID, readable := range localesByRun {
		counts[runID] = newQaRunCounts()
		for _, locale := range readable {
			runIDs, locales = append(runIDs, runID), append(locales, locale)
		}
	}
	if len(runIDs) == 0 {
		return counts, nil
	}
	rows, err := api.pool.Query(ctx, `
        select f.run_id, f.target_locale, f.check_type, f.severity, count(*)::int
        from unnest($1::uuid[], $2::text[]) as readable(run_id, locale)
        join translation_qa_findings f on f.run_id = readable.run_id and f.target_locale = readable.locale
        group by f.run_id, f.target_locale, f.check_type, f.severity`, runIDs, locales)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var runID uuid.UUID
		var locale, checkType, severity string
		var n int
		if err := rows.Scan(&runID, &locale, &checkType, &severity, &n); err != nil {
			return nil, err
		}
		run := counts[runID]
		run.byLocale[locale] += n
		run.byCheckType[checkType] += n
		run.bySeverity[severity] += n
	}
	return counts, rows.Err()
}

// limitQaRuns narrows the numbers of a project's scans to the languages the person reads.
func (api *qaReportAPI) limitQaRuns(ctx context.Context, project nativeQaProject, runs []qaRunRow) error {
	if project.ReadLocales == nil || len(runs) == 0 {
		return nil
	}
	localesByRun := make(map[uuid.UUID][]string, len(runs))
	for _, run := range runs {
		localesByRun[run.ID] = project.ReadLocales
	}
	counts, err := api.countQaRunsInLocales(ctx, localesByRun)
	if err != nil {
		return err
	}
	for i := range runs {
		run := &runs[i]
		summary := decodeQaSummary(run.SummaryRaw)
		summary.limitTo(project.ReadLocales, counts[run.ID])
		run.FindingCount, run.ErrorCount, run.WarningCount = counts[run.ID].totals()
		if run.SummaryRaw, err = json.Marshal(summary); err != nil {
			return err
		}
	}
	return nil
}

// limitQaRun is limitQaRuns for one scan. It also works out the score's error breakdown, which a
// list of scans leaves out because it needs every finding.
func (api *qaReportAPI) limitQaRun(ctx context.Context, project nativeQaProject, run qaRunRow) (qaRunRow, error) {
	runs := []qaRunRow{run}
	if err := api.limitQaRuns(ctx, project, runs); err != nil || project.ReadLocales == nil {
		return runs[0], err
	}
	summary := decodeQaSummary(runs[0].SummaryRaw)
	var quality qaQuality
	if len(summary.Quality) == 0 || json.Unmarshal(summary.Quality, &quality) != nil {
		return runs[0], nil //nolint:nilerr // an older scan without a readable score has no breakdown
	}
	findings, err := loadQaScoringFindings(ctx, api.pool, run.ID)
	if err != nil {
		return run, err
	}
	findings = slices.DeleteFunc(findings, func(f qaScoringFinding) bool { return !project.canReadLocale(f.Locale) })
	quality = rescoreQaQuality(quality, findings, resolveQaScoringSetting(project.QaScoringPolicy).Penalties)
	if summary.Quality, err = json.Marshal(quality); err != nil {
		return run, err
	}
	runs[0].SummaryRaw, err = json.Marshal(summary)
	return runs[0], err
}

func decodeQaSummary(raw []byte) qaSummary {
	summary := emptyQaSummary()
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &summary)
	}
	return summary
}

// limitTo keeps the numbers of some languages in a scan's summary.
func (s *qaSummary) limitTo(locales []string, counts qaRunCounts) {
	s.ByCheckType, s.BySeverity, s.ByLocale = counts.byCheckType, counts.bySeverity, counts.byLocale
	s.SkippedChecksByLocale = keepLocales(s.SkippedChecksByLocale, locales)
	// A score or estimate that does not read as one is left out: it can hold any language.
	var quality *qaQuality
	if json.Unmarshal(s.Quality, &quality) != nil || quality == nil {
		s.Quality = nil
	} else {
		s.Quality, _ = json.Marshal(quality.inLocales(locales))
	}
	var estimation *qaEstimation
	if json.Unmarshal(s.Estimation, &estimation) != nil || estimation == nil {
		s.Estimation = nil
	} else {
		s.Estimation, _ = json.Marshal(estimation.inLocales(locales))
	}
}

func keepLocales[T any](byLocale map[string]T, locales []string) map[string]T {
	kept := map[string]T{}
	for locale, value := range byLocale {
		if slices.Contains(locales, locale) {
			kept[locale] = value
		}
	}
	return kept
}

// inLocales is the score of some of the scan's languages, from their stored scores. Penalties are
// never shared between languages, so the parts add up. The breakdown by error is not stored by
// language, so it is left out.
func (q qaQuality) inLocales(locales []string) qaQuality {
	next := qaQuality{
		Model: q.Model, Version: q.Version, Threshold: q.Threshold, Passed: true,
		ByLocale:           keepLocales(q.ByLocale, locales),
		PenaltyByDimension: map[string]float64{},
		Penalties:          q.Penalties, DimensionWeights: q.DimensionWeights, SeverityPoints: q.SeverityPoints,
	}
	for _, row := range next.ByLocale {
		next.WordCount += row.WordCount
		next.TotalWordCount += row.TotalWordCount
		next.PenaltyPoints += row.PenaltyPoints
		next.CriticalCount += row.CriticalCount
		next.Passed = next.Passed && row.Passed
	}
	next.PenaltyPoints = qaRoundScore(next.PenaltyPoints)
	next.Score = qaMqmScore(next.PenaltyPoints, next.WordCount)
	if q.Human != nil {
		human := qaHumanQuality{Passed: true, ByLocale: keepLocales(q.Human.ByLocale, locales)}
		for _, row := range human.ByLocale {
			human.PenaltyPoints += row.PenaltyPoints
			human.CriticalCount += row.CriticalCount
			human.FindingCount += row.FindingCount
			human.Passed = human.Passed && row.Passed
		}
		human.PenaltyPoints = qaRoundScore(human.PenaltyPoints)
		human.Score = qaMqmScore(human.PenaltyPoints, next.WordCount)
		next.Human = &human
	}
	return next
}

// qaEstimation mirrors TranslationQaEstimationSummary in apps/hyperlocalise-web/src/lib/qa/types.ts.
type qaEstimation struct {
	qaLocaleEstimation
	Threshold float64                       `json:"threshold"`
	Domain    string                        `json:"domain"`
	ByLocale  map[string]qaLocaleEstimation `json:"byLocale"`
}

type qaLocaleEstimation struct {
	SegmentCount        int      `json:"segmentCount"`
	EstimatedCount      int      `json:"estimatedCount"`
	AverageScore        *float64 `json:"averageScore"`
	BelowThresholdCount int      `json:"belowThresholdCount"`
}

func (e qaEstimation) inLocales(locales []string) qaEstimation {
	next := qaEstimation{Threshold: e.Threshold, Domain: e.Domain, ByLocale: keepLocales(e.ByLocale, locales)}
	scores := 0.0
	for _, row := range next.ByLocale {
		next.SegmentCount += row.SegmentCount
		next.EstimatedCount += row.EstimatedCount
		next.BelowThresholdCount += row.BelowThresholdCount
		if row.AverageScore != nil {
			scores += *row.AverageScore * float64(row.EstimatedCount)
		}
	}
	if next.EstimatedCount > 0 {
		average := qaRoundScore(scores / float64(next.EstimatedCount))
		next.AverageScore = &average
	}
	return next
}
