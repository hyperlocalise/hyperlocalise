package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type nativeQaProject struct {
	ID              string
	QaScanCadence   string
	QaScanLastRunAt *time.Time
	QaCheckPolicy   []byte
	QaScoringPolicy []byte
	TargetLocales   []byte
}

type qaRunRow struct {
	ID           uuid.UUID
	ProjectID    string
	Trigger      string
	Status       string
	SegmentCount int
	FindingCount int
	ErrorCount   int
	WarningCount int
	SummaryRaw   []byte
	ErrorCode    *string
	ErrorMessage *string
	StartedAt    *time.Time
	CompletedAt  *time.Time
	CreatedAt    time.Time
	UpdatedAt    time.Time
}

func missingQaProject() error {
	return qaReportFailure(404, "project_not_found", "Project not found")
}

// qaProjectTeamAccessSQL is the same team gate as ownedNativeProject: org-wide
// for teams:write roles, otherwise membership on the project team (or default).
const qaProjectTeamAccessSQL = `($%d or exists(
            select 1 from team_memberships m
            join teams t on t.id = m.team_id
            where m.user_id = $%d and t.organization_id = $%d
            and (t.id = p.team_id or (p.team_id is null and t.slug = 'default'))
        ))`

// formatQaProjectTeamAccessSQL is the team gate: org-wide or the owning team. Routes that change
// a project keep it. Read routes that also open to project access grants use
// formatProjectReadAccessSQL (project-access.go).
func formatQaProjectTeamAccessSQL(orgWideParam, userParam, orgParam int) string {
	return fmt.Sprintf(qaProjectTeamAccessSQL, orgWideParam, userParam, orgParam)
}

func (api *qaReportAPI) ownedNativeProject(ctx context.Context, actor qaReportActor, rawProjectID string) (nativeQaProject, error) {
	projectID := normalizeDictionaryProjectID(rawProjectID)
	if projectID == "" {
		return nativeQaProject{}, missingQaProject()
	}
	var project nativeQaProject
	var source string
	err := api.pool.QueryRow(ctx, `
        select p.id, p.source, p.qa_scan_cadence, p.qa_scan_last_run_at, p.qa_check_policy, p.qa_scoring_policy,
               coalesce(p.target_locales, '[]'::jsonb)
        from projects p
        where p.id = $1 and p.organization_id = $2
        and `+formatQaProjectTeamAccessSQL(3, 4, 2),
		projectID, actor.organizationID, actor.canWriteProjectTeam(), actor.userID,
	).Scan(&project.ID, &source, &project.QaScanCadence, &project.QaScanLastRunAt, &project.QaCheckPolicy, &project.QaScoringPolicy, &project.TargetLocales)
	if errors.Is(err, pgx.ErrNoRows) {
		return nativeQaProject{}, missingQaProject()
	}
	if err != nil {
		return nativeQaProject{}, err
	}
	if source != "native" {
		return nativeQaProject{}, qaReportFailure(400, "qa_scan_not_supported", "QA reports are available for native projects")
	}
	return project, nil
}

// qaChecksFromPolicy reads a project's saved QA check policy, with the defaults for checks it
// does not name.
func qaChecksFromPolicy(policy []byte) map[string]qaCheckSetting {
	checks := map[string]qaCheckSetting{}
	_ = json.Unmarshal(policy, &checks)
	if _, ok := checks["unreachable_plural_case"]; !ok {
		checks["unreachable_plural_case"] = qaCheckSetting{Enabled: true, Severity: "warning"}
	}
	if _, ok := checks["guideline"]; !ok {
		checks["guideline"] = qaCheckSetting{Enabled: false, Severity: "warning"}
	}
	if _, ok := checks["quality_estimate"]; !ok {
		checks["quality_estimate"] = qaCheckSetting{Enabled: false, Severity: "warning"}
	}
	return checks
}

func qaReportSettingsPayload(actor qaReportActor, cadence string, lastRunAt *time.Time, policy, scoring, targetLocales []byte) map[string]any {
	checks := qaChecksFromPolicy(policy)
	locales := []string{}
	_ = json.Unmarshal(targetLocales, &locales)
	return map[string]any{
		// The languages a check can set its own level for.
		"targetLocales":     locales,
		"cadence":           cadence,
		"checks":            checks,
		"scoring":           resolveQaScoringSetting(scoring),
		"lastRunAt":         formatQaReportTime(lastRunAt),
		"canRun":            actor.canJobCreate(),
		"canManageSchedule": actor.canProjectWrite(),
	}
}

func serializeQaRunRow(row qaRunRow) map[string]any {
	summary := emptyQaSummary()
	if len(row.SummaryRaw) > 0 {
		_ = json.Unmarshal(row.SummaryRaw, &summary)
	}
	return map[string]any{
		"id":           row.ID.String(),
		"projectId":    row.ProjectID,
		"trigger":      row.Trigger,
		"status":       row.Status,
		"segmentCount": row.SegmentCount,
		"findingCount": row.FindingCount,
		"errorCount":   row.ErrorCount,
		"warningCount": row.WarningCount,
		"summary":      summary,
		"errorCode":    row.ErrorCode,
		// Raw exceptions stay in the run row for internal diagnosis by run ID.
		"errorMessage": nil,
		"startedAt":    formatQaReportTime(row.StartedAt),
		"completedAt":  formatQaReportTime(row.CompletedAt),
		"createdAt":    row.CreatedAt.UTC().Format("2006-01-02T15:04:05.000Z"),
		"updatedAt":    row.UpdatedAt.UTC().Format("2006-01-02T15:04:05.000Z"),
	}
}

func (api *qaReportAPI) listProjectQaReports(ctx context.Context, actor qaReportActor, project nativeQaProject) (any, int, error) {
	rows, err := api.pool.Query(ctx, `
        select id, project_id, trigger, status, segment_count, finding_count, error_count, warning_count,
               summary, error_code, error_message, started_at, completed_at, created_at, updated_at
        from translation_qa_runs
        where organization_id = $1 and project_id = $2
        order by created_at desc
        limit 20`, actor.organizationID, project.ID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	reports := []map[string]any{}
	for rows.Next() {
		var row qaRunRow
		if err := rows.Scan(
			&row.ID, &row.ProjectID, &row.Trigger, &row.Status, &row.SegmentCount, &row.FindingCount,
			&row.ErrorCount, &row.WarningCount, &row.SummaryRaw, &row.ErrorCode, &row.ErrorMessage,
			&row.StartedAt, &row.CompletedAt, &row.CreatedAt, &row.UpdatedAt,
		); err != nil {
			return nil, 0, err
		}
		reports = append(reports, serializeQaRunRow(row))
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return map[string]any{
		"reports":  reports,
		"settings": qaReportSettingsPayload(actor, project.QaScanCadence, project.QaScanLastRunAt, project.QaCheckPolicy, project.QaScoringPolicy, project.TargetLocales),
	}, 200, nil
}

func (api *qaReportAPI) lastSuccessfulProjectQaRun(ctx context.Context, organizationID, projectID string, beforeRunID uuid.UUID) (any, error) {
	var row qaRunRow
	err := api.pool.QueryRow(ctx, `
        select id, project_id, trigger, status, segment_count, finding_count, error_count, warning_count,
               summary, error_code, error_message, started_at, completed_at, created_at, updated_at
        from translation_qa_runs
        where organization_id = $1 and project_id = $2 and status = 'succeeded' and `+qaProjectWideRunSQL+`
          and created_at <= (select created_at from translation_qa_runs where organization_id = $1 and project_id = $2 and id = $3)
        order by created_at desc
        limit 1`, organizationID, projectID, beforeRunID).Scan(
		&row.ID, &row.ProjectID, &row.Trigger, &row.Status, &row.SegmentCount, &row.FindingCount,
		&row.ErrorCount, &row.WarningCount, &row.SummaryRaw, &row.ErrorCode, &row.ErrorMessage,
		&row.StartedAt, &row.CompletedAt, &row.CreatedAt, &row.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return serializeQaRunRow(row), nil
}

func (api *qaReportAPI) getTranslationQaRun(ctx context.Context, organizationID, projectID string, runID uuid.UUID) (qaRunRow, error) {
	var row qaRunRow
	err := api.pool.QueryRow(ctx, `
        select id, project_id, trigger, status, segment_count, finding_count, error_count, warning_count,
               summary, error_code, error_message, started_at, completed_at, created_at, updated_at
        from translation_qa_runs
        where organization_id = $1 and project_id = $2 and id = $3`,
		organizationID, projectID, runID).Scan(
		&row.ID, &row.ProjectID, &row.Trigger, &row.Status, &row.SegmentCount, &row.FindingCount,
		&row.ErrorCount, &row.WarningCount, &row.SummaryRaw, &row.ErrorCode, &row.ErrorMessage,
		&row.StartedAt, &row.CompletedAt, &row.CreatedAt, &row.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return row, qaReportFailure(404, "project_not_found", "Project not found")
	}
	return row, err
}

type qaSettingsBody struct {
	Cadence *string                   `json:"cadence"`
	Checks  map[string]qaCheckSetting `json:"checks"`
	Scoring *qaScoringSetting         `json:"scoring"`
}

// qaScoringSetting mirrors QaScoringPolicy in apps/hyperlocalise-web/src/lib/qa/qa-scoring.ts.
type qaScoringSetting struct {
	Enabled             bool              `json:"enabled"`
	PassThreshold       float64           `json:"passThreshold"`
	Penalties           map[string]string `json:"penalties"`
	EstimationThreshold float64           `json:"estimationThreshold"`
	Domain              string            `json:"domain"`
	// DimensionWeights multiply the points of a dimension's errors; a dimension left out
	// weighs 1.
	DimensionWeights map[string]float64 `json:"dimensionWeights"`
	// SeverityPoints replace the MQM default points of the severities it names.
	SeverityPoints map[string]float64 `json:"severityPoints"`
}

const (
	maxQaDimensionWeight = 10
	maxQaSeverityPoints  = 100
)

// UnmarshalJSON fills a field the JSON leaves out with its default, so a stored policy or
// request from before the field existed reads as the default rather than zero.
func (setting *qaScoringSetting) UnmarshalJSON(data []byte) error {
	type plain qaScoringSetting
	value := plain{
		PassThreshold:       defaultQaScoreThreshold,
		EstimationThreshold: defaultQaEstimationThreshold,
		Domain:              "general",
	}
	if err := json.Unmarshal(data, &value); err != nil {
		return err
	}
	*setting = qaScoringSetting(value)
	return nil
}

const (
	defaultQaScoreThreshold      = 95
	defaultQaEstimationThreshold = 70
)

// qaDomains mirrors qaDomains in apps/hyperlocalise-web/src/lib/qa/quality-domains.ts.
var qaDomains = map[string]struct{}{"general": {}, "medical": {}, "legal": {}, "financial": {}}

// resolveQaScoringSetting reads the stored policy, falling back to scoring off.
func resolveQaScoringSetting(raw []byte) qaScoringSetting {
	setting := qaScoringSetting{
		PassThreshold:       defaultQaScoreThreshold,
		EstimationThreshold: defaultQaEstimationThreshold,
		Domain:              "general",
	}
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &setting)
	}
	if setting.PassThreshold < 0 || setting.PassThreshold > 100 {
		setting.PassThreshold = defaultQaScoreThreshold
	}
	if setting.EstimationThreshold < 0 || setting.EstimationThreshold > 100 {
		setting.EstimationThreshold = defaultQaEstimationThreshold
	}
	if _, ok := qaDomains[setting.Domain]; !ok {
		setting.Domain = "general"
	}
	penalties := map[string]string{}
	for check, severity := range setting.Penalties {
		if _, ok := qaPolicyCheckTypes[check]; !ok {
			continue
		}
		if validQaMqmSeverity(severity) {
			penalties[check] = severity
		}
	}
	setting.Penalties = penalties
	weights := map[string]float64{}
	for dimension, weight := range setting.DimensionWeights {
		if validQaMqmDimension(dimension) && weight >= 0 && weight <= maxQaDimensionWeight {
			weights[dimension] = weight
		}
	}
	setting.DimensionWeights = weights
	points := map[string]float64{}
	for severity, value := range setting.SeverityPoints {
		if validQaMqmSeverity(severity) && value >= 0 && value <= maxQaSeverityPoints {
			points[severity] = value
		}
	}
	setting.SeverityPoints = points
	return setting
}

func validQaScoring(setting *qaScoringSetting) bool {
	if setting.PassThreshold < 0 || setting.PassThreshold > 100 ||
		setting.EstimationThreshold < 0 || setting.EstimationThreshold > 100 {
		return false
	}
	if setting.Domain == "" {
		setting.Domain = "general"
	}
	if _, ok := qaDomains[setting.Domain]; !ok {
		return false
	}
	if setting.Penalties == nil {
		setting.Penalties = map[string]string{}
	}
	for check, severity := range setting.Penalties {
		if _, ok := qaPolicyCheckTypes[check]; !ok {
			return false
		}
		if !validQaMqmSeverity(severity) {
			return false
		}
	}
	if setting.DimensionWeights == nil {
		setting.DimensionWeights = map[string]float64{}
	}
	for dimension, weight := range setting.DimensionWeights {
		if !validQaMqmDimension(dimension) || math.IsNaN(weight) || weight < 0 || weight > maxQaDimensionWeight {
			return false
		}
	}
	if setting.SeverityPoints == nil {
		setting.SeverityPoints = map[string]float64{}
	}
	for severity, value := range setting.SeverityPoints {
		if !validQaMqmSeverity(severity) || math.IsNaN(value) || value < 0 || value > maxQaSeverityPoints {
			return false
		}
	}
	return true
}

// qaCheckSetting mirrors QaCheckSetting in apps/hyperlocalise-web/src/lib/qa/qa-policy.ts.
type qaCheckSetting struct {
	Enabled  bool   `json:"enabled"`
	Severity string `json:"severity"`
	// Dismissible is whether a translator may save past, or ignore, a blocking finding. Nil
	// reads as true, as before the field existed.
	Dismissible *bool `json:"dismissible,omitempty"`
	// Locales replaces Enabled and Severity for the target locales it names.
	Locales map[string]qaCheckLocaleSetting `json:"locales,omitempty"`
}

type qaCheckLocaleSetting struct {
	Enabled  bool   `json:"enabled"`
	Severity string `json:"severity"`
}

const (
	maxQaCheckLocaleOverrides = 200
	maxQaLocaleLength         = 35
)

// normalizeQaLocale matches normalizeQaLocale in apps/hyperlocalise-web/src/lib/qa/qa-policy.ts.
func normalizeQaLocale(locale string) string {
	return strings.ToLower(strings.ReplaceAll(strings.TrimSpace(locale), "_", "-"))
}

// forLocale is the check's level for one target locale.
func (setting qaCheckSetting) forLocale(locale string) qaCheckLocaleSetting {
	if override, ok := setting.Locales[normalizeQaLocale(locale)]; ok {
		return override
	}
	return qaCheckLocaleSetting{Enabled: setting.Enabled, Severity: setting.Severity}
}

// mustFix is whether the check blocks a locale and only a project manager may set it aside.
func (setting qaCheckSetting) mustFix(locale string) bool {
	level := setting.forLocale(locale)
	return level.Enabled && level.Severity == "error" && setting.Dismissible != nil && !*setting.Dismissible
}

func validQaSeverity(severity string) bool {
	return severity == "error" || severity == "warning"
}

var qaPolicyCheckTypes = map[string]struct{}{
	"not_localized": {}, "whitespace_only": {}, "same_as_source": {}, "escaped_char_mismatch": {},
	"length": {}, "placeholder_mismatch": {}, "glossary_violation": {}, "format": {}, "spelling": {},
	"numbers_mismatch": {}, "punctuation_mismatch": {}, "character_case_mismatch": {},
	"unreachable_plural_case": {}, "guideline": {}, "quality_estimate": {},
}

func validQaPolicy(checks map[string]qaCheckSetting) bool {
	if _, ok := checks["unreachable_plural_case"]; !ok {
		checks["unreachable_plural_case"] = qaCheckSetting{Enabled: true, Severity: "warning"}
	}
	if _, ok := checks["guideline"]; !ok {
		checks["guideline"] = qaCheckSetting{Enabled: false, Severity: "warning"}
	}
	if _, ok := checks["quality_estimate"]; !ok {
		checks["quality_estimate"] = qaCheckSetting{Enabled: false, Severity: "warning"}
	}
	if len(checks) != len(qaPolicyCheckTypes) {
		return false
	}
	for key, rule := range checks {
		if _, ok := qaPolicyCheckTypes[key]; !ok || !validQaSeverity(rule.Severity) {
			return false
		}
		if len(rule.Locales) > maxQaCheckLocaleOverrides {
			return false
		}
		if len(rule.Locales) > 0 {
			locales := make(map[string]qaCheckLocaleSetting, len(rule.Locales))
			for locale, level := range rule.Locales {
				normalized := normalizeQaLocale(locale)
				if normalized == "" || len(normalized) > maxQaLocaleLength || !validQaSeverity(level.Severity) {
					return false
				}
				locales[normalized] = level
			}
			rule.Locales = locales
		} else {
			rule.Locales = nil
		}
		checks[key] = rule
	}
	return true
}

func (api *qaReportAPI) patchProjectQaSettings(ctx context.Context, actor qaReportActor, project nativeQaProject, r *http.Request) (any, int, error) {
	var body qaSettingsBody
	if err := readQaReportBody(r, &body); err != nil {
		return nil, 0, err
	}
	cadence := project.QaScanCadence
	if body.Cadence != nil {
		cadence = strings.TrimSpace(*body.Cadence)
	}
	if (cadence != "off" && cadence != "daily") || (body.Checks != nil && !validQaPolicy(body.Checks)) ||
		(body.Scoring != nil && !validQaScoring(body.Scoring)) {
		return nil, 0, qaReportFailure(400, "invalid_qa_report_settings", "Invalid QA report settings")
	}
	var lastRunAt *time.Time
	var policy, scoring []byte
	var policyArg, scoringArg any
	if body.Checks != nil {
		policyArg, _ = json.Marshal(body.Checks)
	}
	if body.Scoring != nil {
		scoringArg, _ = json.Marshal(body.Scoring)
	}
	err := api.pool.QueryRow(ctx, `
        update projects
        set qa_scan_cadence = $3, qa_check_policy = coalesce($4::jsonb, qa_check_policy),
            qa_scoring_policy = coalesce($5::jsonb, qa_scoring_policy)
        where organization_id = $1 and id = $2
        returning qa_scan_cadence, qa_scan_last_run_at, qa_check_policy, qa_scoring_policy`,
		actor.organizationID, project.ID, cadence, policyArg, scoringArg).Scan(&cadence, &lastRunAt, &policy, &scoring)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, missingQaProject()
	}
	if err != nil {
		return nil, 0, err
	}
	settings := qaReportSettingsPayload(actor, cadence, lastRunAt, policy, scoring, project.TargetLocales)
	settings["canManageSchedule"] = true
	return map[string]any{"settings": settings}, 200, nil
}

func parseProjectFindingsQuery(r *http.Request) (locale, checkType, severity string, limit, offset int, err error) {
	limit, offset = 50, 0
	raw := r.URL.RawQuery
	var gotLocale, gotCheckType, gotSeverity, gotLimit, gotOffset bool
	for raw != "" {
		var pair string
		pair, raw, _ = strings.Cut(raw, "&")
		if pair == "" || strings.IndexByte(pair, ';') >= 0 {
			continue
		}
		k, v, _ := strings.Cut(pair, "=")
		decodedKey, keyErr := url.QueryUnescape(k)
		if keyErr != nil {
			continue
		}
		val, valOK := decodeQueryValue(v)
		if !valOK {
			continue
		}
		switch decodedKey {
		case "locale":
			if gotLocale {
				continue
			}
			gotLocale = true
			if val != "" {
				if len(val) > 32 {
					return "", "", "", 0, 0, qaReportFailure(400, "invalid_qa_report_query", "Invalid QA report query")
				}
				locale = val
			}
		case "checkType":
			if gotCheckType {
				continue
			}
			gotCheckType = true
			if val != "" {
				if _, ok := translationQaCheckTypes[val]; !ok {
					return "", "", "", 0, 0, qaReportFailure(400, "invalid_qa_report_query", "Invalid QA report query")
				}
				checkType = val
			}
		case "severity":
			if gotSeverity {
				continue
			}
			gotSeverity = true
			if val != "" {
				if _, ok := translationQaSeverities[val]; !ok {
					return "", "", "", 0, 0, qaReportFailure(400, "invalid_qa_report_query", "Invalid QA report query")
				}
				severity = val
			}
		case "limit":
			if gotLimit {
				continue
			}
			gotLimit = true
			if val != "" {
				n, parseErr := strconv.Atoi(val)
				if parseErr != nil || n < 1 || n > 100 {
					return "", "", "", 0, 0, qaReportFailure(400, "invalid_qa_report_query", "Invalid QA report query")
				}
				limit = n
			}
		case "offset":
			if gotOffset {
				continue
			}
			gotOffset = true
			if val != "" {
				n, parseErr := strconv.Atoi(val)
				if parseErr != nil || n < 0 {
					return "", "", "", 0, 0, qaReportFailure(400, "invalid_qa_report_query", "Invalid QA report query")
				}
				offset = n
			}
		}
	}
	return locale, checkType, severity, limit, offset, nil
}

func parseLatestFindingsQuery(r *http.Request) (locale, sourcePath string, limit, offset int, err error) {
	limit, offset = 2000, 0
	locale = strings.TrimSpace(r.URL.Query().Get("locale"))
	if locale == "" || len(locale) > 32 {
		return "", "", 0, 0, qaReportFailure(400, "invalid_qa_report_query", "Invalid QA report query")
	}
	if raw := strings.TrimSpace(r.URL.Query().Get("sourcePath")); raw != "" {
		if len(raw) > 1024 {
			return "", "", 0, 0, qaReportFailure(400, "invalid_qa_report_query", "Invalid QA report query")
		}
		sourcePath = raw
	}
	q := r.URL.Query()
	if raw, ok := q["limit"]; ok && strings.TrimSpace(raw[0]) != "" {
		n, parseErr := strconv.Atoi(strings.TrimSpace(raw[0]))
		if parseErr != nil || n < 1 || n > 2000 {
			return "", "", 0, 0, qaReportFailure(400, "invalid_qa_report_query", "Invalid QA report query")
		}
		limit = n
	}
	if raw, ok := q["offset"]; ok && strings.TrimSpace(raw[0]) != "" {
		n, parseErr := strconv.Atoi(strings.TrimSpace(raw[0]))
		if parseErr != nil || n < 0 {
			return "", "", 0, 0, qaReportFailure(400, "invalid_qa_report_query", "Invalid QA report query")
		}
		offset = n
	}
	return locale, sourcePath, limit, offset, nil
}

func (api *qaReportAPI) getProjectQaRunDetail(ctx context.Context, actor qaReportActor, projectID string, runID uuid.UUID, r *http.Request) (any, int, error) {
	locale, checkType, severity, limit, offset, err := parseProjectFindingsQuery(r)
	if err != nil {
		return nil, 0, err
	}
	row, err := api.getTranslationQaRun(ctx, actor.organizationID, projectID, runID)
	if err != nil {
		return nil, 0, err
	}

	filters := []any{actor.organizationID, projectID, runID}
	filterSQL := `
        organization_id = $1 and project_id = $2 and run_id = $3`
	arg := 4
	if locale != "" {
		filterSQL += fmt.Sprintf(" and target_locale = $%d", arg)
		filters = append(filters, locale)
		arg++
	}
	if checkType != "" {
		filterSQL += fmt.Sprintf(" and check_type = $%d", arg)
		filters = append(filters, checkType)
		arg++
	}
	if severity != "" {
		filterSQL += fmt.Sprintf(" and severity = $%d", arg)
		filters = append(filters, severity)
		arg++
	}

	status, err := qaFindingStatus(r)
	if err != nil {
		return nil, 0, err
	}
	if status != "" && status != "all" {
		filterSQL += fmt.Sprintf(" and status = $%d", arg)
		filters = append(filters, status)
		arg++
	}
	var total int
	countSQL := `select count(*)::int from translation_qa_findings where ` + filterSQL
	if err := api.pool.QueryRow(ctx, countSQL, filters...).Scan(&total); err != nil {
		return nil, 0, err
	}

	listSQL := `
        select id, run_id, key, source_path, target_locale, check_type, severity, category, message,
               related_tokens, source_text, target_text, passage_id, reasoning_available
        from translation_qa_findings
        where ` + filterSQL + `
        -- Rank each key's group by its worst finding so errors come first and a
        -- group's findings stay together across pages.
        order by min(severity) over (partition by source_path, key, target_locale),
            target_locale, key, source_path, severity, id
        limit $` + strconv.Itoa(arg) + ` offset $` + strconv.Itoa(arg+1)
	listArgs := append(filters, limit, offset)
	rows, err := api.pool.Query(ctx, listSQL, listArgs...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	findings := []map[string]any{}
	for rows.Next() {
		var (
			id, runIDStr, key, targetLocale, checkTypeVal, severityVal, category, message string
			sourceText, targetText                                                        string
			sourcePath, passageID                                                         *string
			relatedTokensRaw                                                              []byte
			reasoningAvailable                                                            bool
		)
		if err := rows.Scan(
			&id, &runIDStr, &key, &sourcePath, &targetLocale, &checkTypeVal, &severityVal, &category, &message,
			&relatedTokensRaw, &sourceText, &targetText, &passageID, &reasoningAvailable,
		); err != nil {
			return nil, 0, err
		}
		relatedTokens := []string{}
		if len(relatedTokensRaw) > 0 {
			_ = json.Unmarshal(relatedTokensRaw, &relatedTokens)
		}
		findings = append(findings, map[string]any{
			"id":                 id,
			"runId":              runIDStr,
			"projectId":          projectID,
			"key":                key,
			"sourcePath":         sourcePath,
			"targetLocale":       targetLocale,
			"checkType":          checkTypeVal,
			"severity":           severityVal,
			"category":           category,
			"message":            message,
			"relatedTokens":      relatedTokens,
			"sourceText":         sourceText,
			"targetText":         targetText,
			"passageId":          passageID,
			"reasoningAvailable": reasoningAvailable,
			"editorHref":         buildTranslationQaFindingHref(actor.organizationSlug, projectID, sourcePath, targetLocale, key),
		})
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	rows.Close()
	if err := api.enrichQaFindings(ctx, actor.organizationID, findings); err != nil {
		return nil, 0, err
	}
	return map[string]any{
		"report":   serializeQaRunRow(row),
		"findings": findings,
		"total":    total,
		"limit":    limit,
		"offset":   offset,
	}, 200, nil
}

func (api *qaReportAPI) listProjectLatestFindings(ctx context.Context, actor qaReportActor, projectID string, r *http.Request) (any, int, error) {
	locale, sourcePath, limit, offset, err := parseLatestFindingsQuery(r)
	if err != nil {
		return nil, 0, err
	}

	var runID uuid.UUID
	err = api.pool.QueryRow(ctx, `
        select id from translation_qa_runs
        where organization_id = $1 and project_id = $2 and status = 'succeeded' and `+qaProjectWideRunSQL+`
        order by completed_at desc nulls last, created_at desc
        limit 1`, actor.organizationID, projectID).Scan(&runID)
	if errors.Is(err, pgx.ErrNoRows) {
		return map[string]any{"runId": nil, "findings": []any{}}, 200, nil
	}
	if err != nil {
		return nil, 0, err
	}

	filterSQL := `organization_id = $1 and project_id = $2 and run_id = $3 and target_locale = $4`
	args := []any{actor.organizationID, projectID, runID, locale}
	if sourcePath != "" && sourcePath != contentEditorAllFilesSourcePath {
		filterSQL += ` and (source_path = $5 or source_path is null)`
		args = append(args, sourcePath)
	}

	listSQL := `
        select translation_key_id, key, source_path, target_locale, check_type, severity, category, message,
               related_tokens, source_text, target_text, passage_id, reasoning_available, status
        from translation_qa_findings
        where ` + filterSQL + `
        order by key, check_type, id
        limit $` + strconv.Itoa(len(args)+1) + ` offset $` + strconv.Itoa(len(args)+2)
	listArgs := append(args, limit, offset)
	rows, err := api.pool.Query(ctx, listSQL, listArgs...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	findings := []map[string]any{}
	for rows.Next() {
		var (
			key, targetLocale, checkTypeVal, severityVal, category, message string
			sourceText, targetText, statusVal                               string
			translationKeyID, sourcePathVal, passageID                      *string
			relatedTokensRaw                                                []byte
			reasoningAvailable                                              bool
		)
		if err := rows.Scan(
			&translationKeyID, &key, &sourcePathVal, &targetLocale, &checkTypeVal, &severityVal, &category, &message,
			&relatedTokensRaw, &sourceText, &targetText, &passageID, &reasoningAvailable, &statusVal,
		); err != nil {
			return nil, 0, err
		}
		relatedTokens := []string{}
		if len(relatedTokensRaw) > 0 {
			_ = json.Unmarshal(relatedTokensRaw, &relatedTokens)
		}
		findings = append(findings, map[string]any{
			"translationKeyId":   translationKeyID,
			"key":                key,
			"sourcePath":         sourcePathVal,
			"targetLocale":       targetLocale,
			"checkType":          checkTypeVal,
			"severity":           severityVal,
			"category":           category,
			"message":            message,
			"relatedTokens":      relatedTokens,
			"sourceText":         sourceText,
			"targetText":         targetText,
			"passageId":          passageID,
			"reasoningAvailable": reasoningAvailable,
			// Ignored and resolved findings stay in the list so the editor can tell them apart;
			// only open ones are live issues.
			"status": statusVal,
		})
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	runIDStr := runID.String()
	return map[string]any{"runId": runIDStr, "findings": findings}, 200, nil
}

func (api *qaReportAPI) promoteProjectFindings(ctx context.Context, actor qaReportActor, projectID string, r *http.Request) (any, int, error) {
	var payload promoteFindingsBody
	if err := readQaReportBody(r, &payload); err != nil {
		return nil, 0, err
	}
	findingIDs, err := parseFindingIDs(payload.FindingIDs)
	if err != nil {
		return nil, 0, err
	}
	if len(findingIDs) == 0 {
		return map[string]any{"results": []promoteFindingResult{}}, 200, nil
	}

	findings, err := api.loadFindingsForPromote(ctx, actor.organizationID, findingIDs)
	if err != nil {
		return nil, 0, err
	}
	if len(findings) != len(findingIDs) {
		return nil, 0, qaReportFailure(400, "qa_finding_not_found", "One or more findings were not found")
	}
	for _, finding := range findings {
		if finding.ProjectID != projectID {
			return nil, 0, qaReportFailure(400, "qa_finding_not_found", "One or more findings were not found")
		}
	}
	if err := api.assertFindingsOnLatestSucceededRuns(ctx, actor.organizationID, findings); err != nil {
		return nil, 0, err
	}

	results := make([]promoteFindingResult, 0, len(findings))
	for _, finding := range findings {
		result, err := api.promoteSingleFinding(ctx, actor, finding)
		if err != nil {
			return nil, 0, err
		}
		api.publishQueryCreated(ctx, actor, finding.ProjectID, result)
		results = append(results, result)
	}
	return map[string]any{"results": results}, 200, nil
}
