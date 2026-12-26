package main

import (
	"context"
	"encoding/json"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
)

// qaQuality is the MQM score stored on a run's summary (TranslationQaQuality in
// apps/hyperlocalise-web/src/packages/qa/setting-checks/qa-scoring.ts). go-svc is the only scorer: it returns
// the score when a scan finishes and rewrites it when a review changes the run's findings.
type qaQuality struct {
	Model              string                     `json:"model"`
	Version            int                        `json:"version"`
	Threshold          float64                    `json:"threshold"`
	Score              float64                    `json:"score"`
	Passed             bool                       `json:"passed"`
	WordCount          int                        `json:"wordCount"`
	TotalWordCount     int                        `json:"totalWordCount,omitempty"`
	PenaltyPoints      float64                    `json:"penaltyPoints"`
	CriticalCount      int                        `json:"criticalCount"`
	ByLocale           map[string]qaLocaleQuality `json:"byLocale"`
	PenaltyByDimension map[string]float64         `json:"penaltyByDimension"`
	// ErrorsByDimension and ErrorsBySeverity count the findings that were scored.
	ErrorsByDimension map[string]int `json:"errorsByDimension,omitempty"`
	ErrorsBySeverity  map[string]int `json:"errorsBySeverity,omitempty"`
	// UncountedFindings counts findings that cost no points, by reason: repeat, duplicate or
	// unscored.
	UncountedFindings map[string]int    `json:"uncountedFindings,omitempty"`
	Penalties         map[string]string `json:"penalties,omitempty"`
	// DimensionWeights and SeverityPoints are the scan's snapshot of the project's weights.
	DimensionWeights map[string]float64 `json:"dimensionWeights,omitempty"`
	SeverityPoints   map[string]float64 `json:"severityPoints,omitempty"`
	// Human scores only the findings a person raised or confirmed.
	Human *qaHumanQuality `json:"human,omitempty"`
}

type qaLocaleQuality struct {
	Score float64 `json:"score"`
	// Passed is true when the score reaches the threshold and there is no critical error.
	Passed bool `json:"passed"`
	// WordCount is the source words of the translated segments the score covers.
	WordCount int `json:"wordCount"`
	// TotalWordCount is the source words of every checked segment, translated or not.
	TotalWordCount int     `json:"totalWordCount,omitempty"`
	PenaltyPoints  float64 `json:"penaltyPoints"`
	CriticalCount  int     `json:"criticalCount"`
}

// qaHumanQuality is the score from findings a reviewer added, reclassified or reviewed.
type qaHumanQuality struct {
	Score         float64                         `json:"score"`
	Passed        bool                            `json:"passed"`
	PenaltyPoints float64                         `json:"penaltyPoints"`
	CriticalCount int                             `json:"criticalCount"`
	FindingCount  int                             `json:"findingCount"`
	ByLocale      map[string]qaHumanLocaleQuality `json:"byLocale"`
}

type qaHumanLocaleQuality struct {
	Score         float64 `json:"score"`
	Passed        bool    `json:"passed"`
	PenaltyPoints float64 `json:"penaltyPoints"`
	CriticalCount int     `json:"criticalCount"`
	FindingCount  int     `json:"findingCount"`
}

// qaQualityVersion 3 charges repeated and duplicate errors once, leaves missing translations
// out of the score and applies the project's dimension weights and severity points.
const qaQualityVersion = 3

// qaScoringFinding is one finding of a run that still counts (not ignored).
type qaScoringFinding struct {
	ID string
	// Segment identifies the translation the finding is on.
	Segment        string
	CheckType      string
	Severity       string
	Origin         string
	MqmSeverity    string
	MqmDimension   string
	MqmSubcategory string
	Locale         string
	// Evidence is the translated words the finding marks, lowercased: its span, else its
	// related tokens.
	Evidence   []string
	SourceText string
	Message    string
	// HumanConfirmed is true when a reviewer added, reclassified or reviewed the finding.
	HumanConfirmed bool
}

// Reasons a finding costs no points.
const (
	qaChargeCharged   = "charged"
	qaChargeRepeat    = "repeat"
	qaChargeDuplicate = "duplicate"
	qaChargeUnscored  = "unscored"
)

// qaFindingCharge is what one finding costs.
type qaFindingCharge struct {
	Severity  string
	Dimension string
	// Points is what the finding would cost on its own; Charged is what it costs in the score.
	Points  float64
	Charged float64
	Status  string
}

// qaScoringRules are the penalties and weights a score uses.
type qaScoringRules struct {
	Penalties        map[string]string
	DimensionWeights map[string]float64
	SeverityPoints   map[string]float64
}

func (rules qaScoringRules) points(severity, dimension string) float64 {
	points, ok := rules.SeverityPoints[severity]
	if !ok {
		points = qaMqmWeights[severity]
	}
	weight := 1.0
	if value, ok := rules.DimensionWeights[dimension]; ok {
		weight = value
	}
	return points * weight
}

// qaRoundScore matches Math.round(value * 100) / 100 for non-negative values.
func qaRoundScore(value float64) float64 {
	return math.Floor(value*100+0.5) / 100
}

// qaMqmScore is 100 × (1 − penalty ÷ words), floored at 0: the MQM per-word penalty with a
// reference word count of 100.
func qaMqmScore(penaltyPoints float64, wordCount int) float64 {
	if wordCount <= 0 {
		if penaltyPoints > 0 {
			return 0
		}
		return 100
	}
	return qaRoundScore(math.Max(0, 100*(1-penaltyPoints/float64(wordCount))))
}

// qaChargeFindings works out what each finding costs:
//   - Missing translations, and a low AI estimate with no marked error, cost nothing.
//   - An AI-marked error that describes a problem an automatic check found on the same
//     segment is a duplicate: only the more severe of the two is charged.
//   - The same error repeated across strings (the same check, locale, dimension and wrong
//     words, or the same identical segment) is charged once, at its most severe.
//
// Errors a reviewer added are always charged on their own.
func qaChargeFindings(findings []qaScoringFinding, rules qaScoringRules) []qaFindingCharge {
	charges := make([]qaFindingCharge, len(findings))
	for i, finding := range findings {
		severity := qaEffectiveSeverity(finding.CheckType, finding.Severity, finding.MqmSeverity, rules.Penalties)
		dimension := qaEffectiveDimension(finding.CheckType, finding.MqmDimension)
		charge := qaFindingCharge{Severity: severity, Dimension: dimension, Status: qaChargeCharged}
		_, missing := qaUnscoredCheckTypes[finding.CheckType]
		bareEstimate := finding.CheckType == "quality_estimate" && finding.MqmSeverity == ""
		if missing || bareEstimate {
			charge.Status = qaChargeUnscored
		} else {
			charge.Points = rules.points(severity, dimension)
			charge.Charged = charge.Points
		}
		charges[i] = charge
	}

	// Duplicates: an AI-marked error against an automatic finding on the same segment.
	automaticBySegment := map[string][]int{}
	for i, finding := range findings {
		if finding.Origin == "automatic" && charges[i].Status == qaChargeCharged {
			automaticBySegment[finding.Segment] = append(automaticBySegment[finding.Segment], i)
		}
	}
	// keeper is the finding that holds the charge for an automatic finding's problem: the
	// automatic finding itself, or the AI error that outranked it.
	keeper := map[int]int{}
	for i, finding := range findings {
		if finding.Origin != "ai" || charges[i].Status != qaChargeCharged {
			continue
		}
		for _, j := range automaticBySegment[finding.Segment] {
			if charges[j].Dimension != charges[i].Dimension || !qaSameProblem(findings[j], finding) {
				continue
			}
			kept, ok := keeper[j]
			if !ok {
				kept = j
			}
			drop := i
			if qaChargeOutranks(charges[i], charges[kept]) {
				drop = kept
				keeper[j] = i
			}
			charges[drop].Status = qaChargeDuplicate
			charges[drop].Charged = 0
			break
		}
	}

	// Repeats: the same error across strings is charged once.
	groups := map[string][]int{}
	for i, finding := range findings {
		if finding.Origin == "reviewer" || charges[i].Status != qaChargeCharged {
			continue
		}
		key := qaRepeatKey(finding, charges[i])
		groups[key] = append(groups[key], i)
	}
	for _, members := range groups {
		if len(members) < 2 {
			continue
		}
		keep := members[0]
		for _, i := range members[1:] {
			if qaChargeOutranks(charges[i], charges[keep]) ||
				(!qaChargeOutranks(charges[keep], charges[i]) && findings[i].ID < findings[keep].ID) {
				keep = i
			}
		}
		for _, i := range members {
			if i != keep {
				charges[i].Status = qaChargeRepeat
				charges[i].Charged = 0
			}
		}
	}
	return charges
}

// qaChargeOutranks is true when a costs more than b, or is more severe at the same cost.
func qaChargeOutranks(a, b qaFindingCharge) bool {
	if a.Points != b.Points {
		return a.Points > b.Points
	}
	return qaMqmSeverityOrder[a.Severity] > qaMqmSeverityOrder[b.Severity]
}

// qaSameProblem is true when an AI-marked error describes the automatic finding's problem:
// they mark overlapping words, or the AI error's subcategory is the one the check reports.
func qaSameProblem(automatic, ai qaScoringFinding) bool {
	for _, a := range ai.Evidence {
		for _, b := range automatic.Evidence {
			if a != "" && b != "" && (strings.Contains(a, b) || strings.Contains(b, a)) {
				return true
			}
		}
	}
	for _, subcategory := range qaCheckSubcategories[automatic.CheckType] {
		if subcategory == ai.MqmSubcategory {
			return true
		}
	}
	return false
}

// qaRepeatKey groups findings that are the same error. Wrong translated words repeat across
// strings; any other finding repeats only on an identical source segment.
func qaRepeatKey(finding qaScoringFinding, charge qaFindingCharge) string {
	prefix := finding.Locale + "\x00" + finding.CheckType + "\x00" + charge.Dimension + "\x00"
	_, targetEvidence := qaTargetEvidenceChecks[finding.CheckType]
	if len(finding.Evidence) > 0 && (finding.Origin != "automatic" || targetEvidence) {
		evidence := append([]string(nil), finding.Evidence...)
		sort.Strings(evidence)
		return prefix + "words\x00" + strings.Join(evidence, "\x00")
	}
	return prefix + "segment\x00" + strings.TrimSpace(finding.SourceText) + "\x00" + finding.Message
}

// newQaQuality scores a finished scan. wordCountByLocale lists every checked locale with the
// source words of its translated segments; totalWordCountByLocale has every checked segment.
func newQaQuality(setting qaScoringSetting, wordCountByLocale, totalWordCountByLocale map[string]int, findings []qaScoringFinding) qaQuality {
	byLocale := make(map[string]qaLocaleQuality, len(wordCountByLocale))
	for locale, words := range wordCountByLocale {
		total := totalWordCountByLocale[locale]
		byLocale[locale] = qaLocaleQuality{WordCount: max(words, 0), TotalWordCount: max(total, 0)}
	}
	penalties := setting.Penalties
	if penalties == nil {
		penalties = map[string]string{}
	}
	return rescoreQaQuality(qaQuality{
		Model:            "mqm",
		Threshold:        setting.PassThreshold,
		ByLocale:         byLocale,
		Penalties:        penalties,
		DimensionWeights: setting.DimensionWeights,
		SeverityPoints:   setting.SeverityPoints,
	}, findings, nil)
}

// rescoreQaQuality recomputes a stored score from the run's remaining findings. Word counts,
// the threshold and the weights stay as the scan stored them. A finding's own MQM severity
// wins; else the scan's penalty snapshot applies, or the project's current policy for scans
// stored before snapshots existed. Scans stored before weights existed use the MQM defaults.
func rescoreQaQuality(quality qaQuality, findings []qaScoringFinding, fallbackPenalties map[string]string) qaQuality {
	rules := qaQualityRules(quality, fallbackPenalties)
	return qaQualityFromCharges(quality, findings, qaChargeFindings(findings, rules), rules)
}

// qaQualityFromCharges scores findings whose charges are already known.
func qaQualityFromCharges(quality qaQuality, findings []qaScoringFinding, charges []qaFindingCharge, rules qaScoringRules) qaQuality {
	type localePenalty struct {
		points   float64
		critical int
	}
	byLocale := map[string]*localePenalty{}
	byDimension := map[string]float64{}
	errorsByDimension := map[string]int{}
	errorsBySeverity := map[string]int{}
	uncounted := map[string]int{}
	for i, finding := range findings {
		charge := charges[i]
		if charge.Status != qaChargeCharged {
			uncounted[charge.Status]++
			continue
		}
		current := byLocale[finding.Locale]
		if current == nil {
			current = &localePenalty{}
			byLocale[finding.Locale] = current
		}
		current.points += charge.Charged
		// A critical error in a dimension weighted 0 is ignored, like the rest of that dimension.
		if charge.Severity == "critical" && charge.Charged > 0 {
			current.critical++
		}
		errorsBySeverity[charge.Severity]++
		if charge.Dimension != "" {
			errorsByDimension[charge.Dimension]++
			if charge.Charged > 0 {
				byDimension[charge.Dimension] += charge.Charged
			}
		}
	}
	for dimension, points := range byDimension {
		byDimension[dimension] = qaRoundScore(points)
	}

	next := quality
	next.Model = "mqm"
	next.Version = qaQualityVersion
	next.ByLocale = make(map[string]qaLocaleQuality)
	next.PenaltyByDimension = byDimension
	next.ErrorsByDimension = errorsByDimension
	next.ErrorsBySeverity = errorsBySeverity
	next.UncountedFindings = uncounted
	next.WordCount, next.TotalWordCount, next.PenaltyPoints, next.CriticalCount = 0, 0, 0, 0
	next.Passed = true
	for _, locale := range qaQualityLocales(quality, byLocale) {
		stored := quality.ByLocale[locale]
		penalty := localePenalty{}
		if current := byLocale[locale]; current != nil {
			penalty = *current
		}
		score := qaMqmScore(penalty.points, stored.WordCount)
		row := qaLocaleQuality{
			Score:          score,
			Passed:         score >= quality.Threshold && penalty.critical == 0,
			WordCount:      stored.WordCount,
			TotalWordCount: stored.TotalWordCount,
			PenaltyPoints:  qaRoundScore(penalty.points),
			CriticalCount:  penalty.critical,
		}
		next.ByLocale[locale] = row
		next.WordCount += row.WordCount
		next.TotalWordCount += row.TotalWordCount
		next.PenaltyPoints += penalty.points
		next.CriticalCount += penalty.critical
		next.Passed = next.Passed && row.Passed
	}
	next.Score = qaMqmScore(next.PenaltyPoints, next.WordCount)
	next.PenaltyPoints = qaRoundScore(next.PenaltyPoints)
	next.Human = qaHumanScore(quality, findings, rules)
	return next
}

// qaQualityLocales lists the stored locales and any locale with findings, sorted.
func qaQualityLocales[T any](quality qaQuality, extra map[string]T) []string {
	locales := map[string]struct{}{}
	for locale := range quality.ByLocale {
		locales[locale] = struct{}{}
	}
	for locale := range extra {
		locales[locale] = struct{}{}
	}
	sorted := make([]string, 0, len(locales))
	for locale := range locales {
		sorted = append(sorted, locale)
	}
	sort.Strings(sorted)
	return sorted
}

// qaHumanScore scores only the findings a person raised or confirmed, with the same rules,
// so the score can be read without trusting automatic or AI findings nobody looked at.
func qaHumanScore(quality qaQuality, findings []qaScoringFinding, rules qaScoringRules) *qaHumanQuality {
	var confirmed []qaScoringFinding
	for _, finding := range findings {
		if finding.HumanConfirmed {
			confirmed = append(confirmed, finding)
		}
	}
	charges := qaChargeFindings(confirmed, rules)
	byLocale := map[string]*qaHumanLocaleQuality{}
	for i, finding := range confirmed {
		row := byLocale[finding.Locale]
		if row == nil {
			row = &qaHumanLocaleQuality{}
			byLocale[finding.Locale] = row
		}
		row.FindingCount++
		if charges[i].Status != qaChargeCharged {
			continue
		}
		row.PenaltyPoints += charges[i].Charged
		if charges[i].Severity == "critical" && charges[i].Charged > 0 {
			row.CriticalCount++
		}
	}
	human := &qaHumanQuality{Passed: true, ByLocale: map[string]qaHumanLocaleQuality{}}
	words := 0
	for _, locale := range qaQualityLocales(quality, byLocale) {
		row := qaHumanLocaleQuality{}
		if current := byLocale[locale]; current != nil {
			row = *current
		}
		row.Score = qaMqmScore(row.PenaltyPoints, quality.ByLocale[locale].WordCount)
		row.Passed = row.Score >= quality.Threshold && row.CriticalCount == 0
		human.PenaltyPoints += row.PenaltyPoints
		human.CriticalCount += row.CriticalCount
		human.FindingCount += row.FindingCount
		human.Passed = human.Passed && row.Passed
		words += quality.ByLocale[locale].WordCount
		row.PenaltyPoints = qaRoundScore(row.PenaltyPoints)
		human.ByLocale[locale] = row
	}
	human.Score = qaMqmScore(human.PenaltyPoints, words)
	human.PenaltyPoints = qaRoundScore(human.PenaltyPoints)
	return human
}

// qaQualityRules are the rules a stored score was computed with.
func qaQualityRules(quality qaQuality, fallbackPenalties map[string]string) qaScoringRules {
	penalties := quality.Penalties
	if penalties == nil {
		penalties = fallbackPenalties
	}
	return qaScoringRules{
		Penalties:        penalties,
		DimensionWeights: quality.DimensionWeights,
		SeverityPoints:   quality.SeverityPoints,
	}
}

// loadQaScoringFindings reads a run's findings that still count (not ignored), in id order.
func loadQaScoringFindings(ctx context.Context, db dictionaryDB, runID uuid.UUID) ([]qaScoringFinding, error) {
	rows, err := db.Query(ctx, `select f.id::text,
            coalesce(f.translation_id::text, coalesce(f.translation_key_id::text, f.key) || '|' || f.target_locale),
            f.check_type, f.severity, f.origin, coalesce(f.mqm_severity, ''), coalesce(f.mqm_dimension, ''),
            coalesce(f.mqm_subcategory, ''), f.target_locale, f.related_tokens, f.source_text, f.message,
            case when f.span_start is not null then f.target_text else '' end, f.span_start, f.span_end,
            (f.origin = 'reviewer' or f.classified_at is not null or f.reviewed_at is not null)
        from translation_qa_findings f where f.run_id = $1 and f.status <> 'ignored'
        order by f.id`, runID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var findings []qaScoringFinding
	for rows.Next() {
		var finding qaScoringFinding
		var tokens []byte
		var target string
		var spanStart, spanEnd *int
		if err := rows.Scan(&finding.ID, &finding.Segment, &finding.CheckType, &finding.Severity,
			&finding.Origin, &finding.MqmSeverity, &finding.MqmDimension, &finding.MqmSubcategory,
			&finding.Locale, &tokens, &finding.SourceText, &finding.Message, &target, &spanStart,
			&spanEnd, &finding.HumanConfirmed); err != nil {
			return nil, err
		}
		finding.Evidence = qaFindingEvidence(target, spanStart, spanEnd, tokens)
		findings = append(findings, finding)
	}
	return findings, rows.Err()
}

// qaFindingEvidence is the translated words a finding marks, lowercased: its span when it has
// one, else its related tokens.
func qaFindingEvidence(target string, spanStart, spanEnd *int, tokens []byte) []string {
	if spanStart != nil && spanEnd != nil {
		if text := strings.TrimSpace(qaUTF16Slice(target, *spanStart, *spanEnd)); text != "" {
			return []string{strings.ToLower(text)}
		}
	}
	var related []string
	if len(tokens) > 0 {
		_ = json.Unmarshal(tokens, &related)
	}
	evidence := make([]string, 0, len(related))
	for _, token := range related {
		if token = strings.ToLower(strings.TrimSpace(token)); token != "" {
			evidence = append(evidence, token)
		}
	}
	return evidence
}

// rescoreQaRunsForFindings rewrites the stored score of every scored run holding one of the
// findings, so a review, reclassification or new annotation updates the score at once.
func (api *qaReportAPI) rescoreQaRunsForFindings(ctx context.Context, db dictionaryDB, organizationID string, findingIDs []uuid.UUID) error {
	runIDs, err := qaRunIDsForFindings(ctx, db, organizationID, findingIDs)
	if err != nil {
		return err
	}
	return api.rescoreQaRuns(ctx, db, organizationID, runIDs)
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

// rescoreQaRuns rewrites the stored score of each scored run. It locks the runs first, so that of
// two reviews at the same time the second one also counts the findings that the first one changed.
func (api *qaReportAPI) rescoreQaRuns(ctx context.Context, db dictionaryDB, organizationID string, runIDs []uuid.UUID) error {
	if len(runIDs) == 0 {
		return nil
	}
	rows, err := db.Query(ctx, `select r.id, r.summary->'quality', p.qa_scoring_policy
        from translation_qa_runs r
        join projects p on p.id = r.project_id and p.organization_id = r.organization_id
        where r.organization_id = $1 and r.summary ? 'quality' and r.id = any($2::uuid[])
        order by r.id
        for no key update of r`,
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
		findings, err := loadQaScoringFindings(ctx, db, run.id)
		if err != nil {
			return err
		}
		rules := qaQualityRules(run.quality, resolveQaScoringSetting(run.policy).Penalties)
		charges := qaChargeFindings(findings, rules)
		next := qaQualityFromCharges(run.quality, findings, charges, rules)
		encoded, err := json.Marshal(next)
		if err != nil {
			return err
		}
		var updatedAt time.Time
		if err := db.QueryRow(ctx, `update translation_qa_runs
            set summary = jsonb_set(summary, '{quality}', $2::jsonb), updated_at = now()
            where id = $1 returning updated_at`, run.id, encoded).Scan(&updatedAt); err != nil {
			return err
		}
		// If the transaction rolls back, no request ever reads this updated_at.
		api.uncounted.put(run.id, qaUncountedVersion(updatedAt, rules), qaUncountedFindings(findings, charges))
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
