package main

import (
	"context"
	"encoding/json"
	"math"
	"sort"

	"github.com/google/uuid"
)

// qaQuality is the MQM score stored on a run's summary (TranslationQaQuality in
// apps/hyperlocalise-web/src/lib/qa/qa-scoring.ts). go-svc is the only scorer: it returns
// the score when a scan finishes and rewrites it when a review changes the run's findings.
type qaQuality struct {
	Model              string                     `json:"model"`
	Version            int                        `json:"version"`
	Threshold          float64                    `json:"threshold"`
	Score              float64                    `json:"score"`
	Passed             bool                       `json:"passed"`
	WordCount          int                        `json:"wordCount"`
	PenaltyPoints      int                        `json:"penaltyPoints"`
	CriticalCount      int                        `json:"criticalCount"`
	ByLocale           map[string]qaLocaleQuality `json:"byLocale"`
	PenaltyByDimension map[string]int             `json:"penaltyByDimension"`
	// ErrorsByDimension and ErrorsBySeverity count the findings that were scored.
	ErrorsByDimension map[string]int    `json:"errorsByDimension,omitempty"`
	ErrorsBySeverity  map[string]int    `json:"errorsBySeverity,omitempty"`
	Penalties         map[string]string `json:"penalties,omitempty"`
}

type qaLocaleQuality struct {
	Score         float64 `json:"score"`
	Passed        bool    `json:"passed"`
	WordCount     int     `json:"wordCount"`
	PenaltyPoints int     `json:"penaltyPoints"`
	CriticalCount int     `json:"criticalCount"`
}

// qaQualityVersion 2 scores each finding by its own MQM dimension and severity.
const qaQualityVersion = 2

// qaFindingTally counts a run's findings that still cost points (not ignored).
type qaFindingTally struct {
	CheckType    string
	Severity     string
	MqmSeverity  string
	MqmDimension string
	Locale       string
	Count        int
}

// qaRoundScore matches Math.round(value * 100) / 100 for non-negative values.
func qaRoundScore(value float64) float64 {
	return math.Floor(value*100+0.5) / 100
}

// qaMqmScore is 100 × (1 − penalty ÷ words), floored at 0: the MQM per-word penalty with a
// reference word count of 100.
func qaMqmScore(penaltyPoints, wordCount int) float64 {
	if wordCount <= 0 {
		if penaltyPoints > 0 {
			return 0
		}
		return 100
	}
	return qaRoundScore(math.Max(0, 100*(1-float64(penaltyPoints)/float64(wordCount))))
}

// newQaQuality scores a finished scan. wordCountByLocale lists every checked locale.
func newQaQuality(setting qaScoringSetting, wordCountByLocale map[string]int, tallies []qaFindingTally) qaQuality {
	byLocale := make(map[string]qaLocaleQuality, len(wordCountByLocale))
	for locale, words := range wordCountByLocale {
		if words < 0 {
			words = 0
		}
		byLocale[locale] = qaLocaleQuality{WordCount: words}
	}
	penalties := setting.Penalties
	if penalties == nil {
		penalties = map[string]string{}
	}
	return rescoreQaQuality(qaQuality{
		Model:     "mqm",
		Threshold: setting.PassThreshold,
		ByLocale:  byLocale,
		Penalties: penalties,
	}, tallies, nil)
}

// rescoreQaQuality recomputes a stored score from the run's remaining findings. Word counts
// and the threshold stay as the scan stored them. A finding's own MQM severity wins; else
// the scan's penalty snapshot applies, or the project's current policy for scans stored
// before snapshots existed.
func rescoreQaQuality(quality qaQuality, tallies []qaFindingTally, fallbackPenalties map[string]string) qaQuality {
	penalties := quality.Penalties
	if penalties == nil {
		penalties = fallbackPenalties
	}
	type localePenalty struct{ points, critical int }
	byLocale := map[string]*localePenalty{}
	byDimension := map[string]int{}
	errorsByDimension := map[string]int{}
	errorsBySeverity := map[string]int{}
	for _, tally := range tallies {
		severity := qaEffectiveSeverity(tally.CheckType, tally.Severity, tally.MqmSeverity, penalties)
		points := qaMqmWeights[severity] * tally.Count
		current := byLocale[tally.Locale]
		if current == nil {
			current = &localePenalty{}
			byLocale[tally.Locale] = current
		}
		current.points += points
		if severity == "critical" {
			current.critical += tally.Count
		}
		errorsBySeverity[severity] += tally.Count
		if dimension := qaEffectiveDimension(tally.CheckType, tally.MqmDimension); dimension != "" {
			errorsByDimension[dimension] += tally.Count
			if points > 0 {
				byDimension[dimension] += points
			}
		}
	}

	locales := map[string]struct{}{}
	for locale := range quality.ByLocale {
		locales[locale] = struct{}{}
	}
	for locale := range byLocale {
		locales[locale] = struct{}{}
	}
	sorted := make([]string, 0, len(locales))
	for locale := range locales {
		sorted = append(sorted, locale)
	}
	sort.Strings(sorted)

	next := quality
	next.Model = "mqm"
	next.Version = qaQualityVersion
	next.ByLocale = make(map[string]qaLocaleQuality, len(sorted))
	next.PenaltyByDimension = byDimension
	next.ErrorsByDimension = errorsByDimension
	next.ErrorsBySeverity = errorsBySeverity
	next.WordCount, next.PenaltyPoints, next.CriticalCount = 0, 0, 0
	next.Passed = true
	for _, locale := range sorted {
		words := quality.ByLocale[locale].WordCount
		penalty := localePenalty{}
		if current := byLocale[locale]; current != nil {
			penalty = *current
		}
		score := qaMqmScore(penalty.points, words)
		row := qaLocaleQuality{
			Score:         score,
			Passed:        score >= quality.Threshold && penalty.critical == 0,
			WordCount:     words,
			PenaltyPoints: penalty.points,
			CriticalCount: penalty.critical,
		}
		next.ByLocale[locale] = row
		next.WordCount += words
		next.PenaltyPoints += penalty.points
		next.CriticalCount += penalty.critical
		next.Passed = next.Passed && row.Passed
	}
	next.Score = qaMqmScore(next.PenaltyPoints, next.WordCount)
	return next
}

// loadQaFindingTallies counts a run's findings that still cost points.
func loadQaFindingTallies(ctx context.Context, db dictionaryDB, runID uuid.UUID) ([]qaFindingTally, error) {
	rows, err := db.Query(ctx, `select check_type, severity, coalesce(mqm_severity, ''),
            coalesce(mqm_dimension, ''), target_locale, count(*)::int
        from translation_qa_findings where run_id = $1 and status <> 'ignored'
        group by check_type, severity, mqm_severity, mqm_dimension, target_locale`, runID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var tallies []qaFindingTally
	for rows.Next() {
		var tally qaFindingTally
		if err := rows.Scan(&tally.CheckType, &tally.Severity, &tally.MqmSeverity, &tally.MqmDimension,
			&tally.Locale, &tally.Count); err != nil {
			return nil, err
		}
		tallies = append(tallies, tally)
	}
	return tallies, rows.Err()
}

// rescoreQaRunsForFindings rewrites the stored score of every scored run holding one of the
// findings, so a review, reclassification or new annotation updates the score at once.
func rescoreQaRunsForFindings(ctx context.Context, db dictionaryDB, organizationID string, findingIDs []uuid.UUID) error {
	runIDs, err := qaRunIDsForFindings(ctx, db, organizationID, findingIDs)
	if err != nil {
		return err
	}
	return rescoreQaRuns(ctx, db, organizationID, runIDs)
}

func qaRunIDsForFindings(ctx context.Context, db dictionaryDB, organizationID string, findingIDs []uuid.UUID) ([]uuid.UUID, error) {
	rows, err := db.Query(ctx, `select distinct run_id from translation_qa_findings
        where organization_id = $1 and id = any($2::uuid[])`, organizationID, findingIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var runIDs []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		runIDs = append(runIDs, id)
	}
	return runIDs, rows.Err()
}

// rescoreQaRuns rewrites the stored score of each scored run.
func rescoreQaRuns(ctx context.Context, db dictionaryDB, organizationID string, runIDs []uuid.UUID) error {
	if len(runIDs) == 0 {
		return nil
	}
	rows, err := db.Query(ctx, `select r.id, r.summary->'quality', p.qa_scoring_policy
        from translation_qa_runs r
        join projects p on p.id = r.project_id and p.organization_id = r.organization_id
        where r.organization_id = $1 and r.summary ? 'quality' and r.id = any($2::uuid[])`,
		organizationID, runIDs)
	if err != nil {
		return err
	}
	type scoredRun struct {
		id      uuid.UUID
		quality qaQuality
		policy  []byte
	}
	var runs []scoredRun
	for rows.Next() {
		var run scoredRun
		var raw []byte
		if err := rows.Scan(&run.id, &raw, &run.policy); err != nil {
			rows.Close()
			return err
		}
		if err := json.Unmarshal(raw, &run.quality); err != nil {
			continue
		}
		runs = append(runs, run)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}

	for _, run := range runs {
		tallies, err := loadQaFindingTallies(ctx, db, run.id)
		if err != nil {
			return err
		}
		next := rescoreQaQuality(run.quality, tallies, resolveQaScoringSetting(run.policy).Penalties)
		encoded, err := json.Marshal(next)
		if err != nil {
			return err
		}
		if _, err := db.Exec(ctx, `update translation_qa_runs
            set summary = jsonb_set(summary, '{quality}', $2::jsonb), updated_at = now()
            where id = $1`, run.id, encoded); err != nil {
			return err
		}
	}
	return nil
}

// refreshQaRunCounts recomputes a run's finding counts after findings were added or removed
// outside a scan, the same way the scan counts them (every status).
func refreshQaRunCounts(ctx context.Context, db dictionaryDB, runIDs []uuid.UUID) error {
	if len(runIDs) == 0 {
		return nil
	}
	_, err := db.Exec(ctx, `update translation_qa_runs r set
            finding_count = counts.total,
            error_count = counts.errors,
            warning_count = counts.warnings,
            summary = r.summary || jsonb_build_object(
                'byCheckType', counts.by_check_type,
                'bySeverity', counts.by_severity,
                'byLocale', counts.by_locale),
            updated_at = now()
        from (
            select r2.id,
                (select count(*)::int from translation_qa_findings f where f.run_id = r2.id) as total,
                (select count(*)::int from translation_qa_findings f where f.run_id = r2.id and f.severity = 'error') as errors,
                (select count(*)::int from translation_qa_findings f where f.run_id = r2.id and f.severity <> 'error') as warnings,
                coalesce((select jsonb_object_agg(check_type, n) from (select check_type, count(*)::int n
                    from translation_qa_findings f where f.run_id = r2.id group by check_type) c), '{}'::jsonb) as by_check_type,
                coalesce((select jsonb_object_agg(severity, n) from (select severity, count(*)::int n
                    from translation_qa_findings f where f.run_id = r2.id group by severity) c), '{}'::jsonb) as by_severity,
                coalesce((select jsonb_object_agg(target_locale, n) from (select target_locale, count(*)::int n
                    from translation_qa_findings f where f.run_id = r2.id group by target_locale) c), '{}'::jsonb) as by_locale
            from translation_qa_runs r2 where r2.id = any($1::uuid[])
        ) counts
        where r.id = counts.id`, runIDs)
	return err
}
