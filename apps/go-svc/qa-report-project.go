package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/qapolicy"
	"github.com/jackc/pgx/v5"
)

type nativeQaProject struct {
	ID              string
	QaScanCadence   string
	QaScanLastRunAt *time.Time
	QaCheckPolicy   []byte
	QaScoringPolicy []byte
	TargetLocales   []byte
	// ReadLocales are the languages the person may read, or nil for every language.
	ReadLocales []string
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

// ownedNativeProject finds a project whose QA the actor may change: any project, or their team's.
func (api *qaReportAPI) ownedNativeProject(ctx context.Context, actor qaReportActor, rawProjectID string) (nativeQaProject, error) {
	return api.nativeProjectWith(ctx, actor, rawProjectID, formatQaProjectTeamAccessSQL(3, 4, 2))
}

// readableNativeProject also finds a project that is shared with the actor. ReadLocales then holds
// the languages of the share. The content editor checks each save against the project's QA rules, so
// someone who cannot read them cannot save.
func (api *qaReportAPI) readableNativeProject(ctx context.Context, actor qaReportActor, rawProjectID string) (nativeQaProject, error) {
	return api.nativeProjectWith(ctx, actor, rawProjectID, formatProjectReadAccessSQL(3, 4, 2))
}

func (api *qaReportAPI) nativeProjectWith(ctx context.Context, actor qaReportActor, rawProjectID, accessSQL string) (nativeQaProject, error) {
	projectID := normalizeDictionaryProjectID(rawProjectID)
	if projectID == "" {
		return nativeQaProject{}, missingQaProject()
	}
	var project nativeQaProject
	var source string
	err := api.pool.QueryRow(ctx, `
        select p.id, p.source, p.qa_scan_cadence, p.qa_scan_last_run_at, p.qa_check_policy, p.qa_scoring_policy,
               coalesce(p.target_locales, '[]'::jsonb), `+qaReadLocalesSQL(3, 4, 2)+`
        from projects p
        where p.id = $1 and p.organization_id = $2
        and `+accessSQL,
		projectID, actor.organizationID, actor.canWriteProjectTeam(), actor.userID,
	).Scan(&project.ID, &source, &project.QaScanCadence, &project.QaScanLastRunAt, &project.QaCheckPolicy, &project.QaScoringPolicy, &project.TargetLocales, &project.ReadLocales)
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
// does not name. A rule that leaves out dismissible gets its check's default, so the character
// limit reads as must fix unless the project said otherwise (qapolicy.WithDefaultDismissible).
func qaChecksFromPolicy(policy []byte) map[string]qaCheckSetting {
	checks := map[string]qaCheckSetting{}
	_ = json.Unmarshal(policy, &checks)
	if _, ok := checks["length"]; !ok {
		checks["length"] = qaCheckSetting(qapolicy.DefaultCheckPolicy()["length"])
	}
	for checkType, setting := range checks {
		checks[checkType] = qaCheckSetting(qapolicy.WithDefaultDismissible(checkType, qapolicy.CheckSetting(setting)))
	}
	if _, ok := checks["unreachable_plural_case"]; !ok {
		checks["unreachable_plural_case"] = qaCheckSetting{Enabled: true, Severity: "warning"}
	}
	if _, ok := checks["guideline"]; !ok {
		checks["guideline"] = qaCheckSetting{Enabled: false, Severity: "warning"}
	}
	if _, ok := checks["quality_estimate"]; !ok {
		checks["quality_estimate"] = qaCheckSetting{Enabled: false, Severity: "warning"}
	}
	if _, ok := checks["whitespace_mismatch"]; !ok {
		format, hasFormat := checks["format"]
		checks["whitespace_mismatch"] = qaCheckSetting(qapolicy.WhitespaceFromFormat(qapolicy.CheckSetting(format), hasFormat))
	}
	if _, ok := checks[qapolicy.CustomCheckType]; !ok {
		checks[qapolicy.CustomCheckType] = qaCheckSetting{Enabled: true, Severity: "warning"}
	}
	if _, ok := checks[qapolicy.GrammarCheckType]; !ok {
		checks[qapolicy.GrammarCheckType] = qaCheckSetting{Enabled: false, Severity: "warning"}
	}
	if _, ok := checks[qapolicy.UneditedMatchCheckType]; !ok {
		checks[qapolicy.UneditedMatchCheckType] = qaCheckSetting{Enabled: false, Severity: "warning"}
	}
	if _, ok := checks[qapolicy.StrayTextCheckType]; !ok {
		checks[qapolicy.StrayTextCheckType] = qaCheckSetting{Enabled: true, Severity: "warning"}
	}
	if _, ok := checks[qapolicy.TagSpacesCheckType]; !ok {
		checks[qapolicy.TagSpacesCheckType] = qaCheckSetting{Enabled: true, Severity: "warning"}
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
	return map[string]any{
		"id":           row.ID.String(),
		"projectId":    row.ProjectID,
		"trigger":      row.Trigger,
		"status":       row.Status,
		"segmentCount": row.SegmentCount,
		"findingCount": row.FindingCount,
		"errorCount":   row.ErrorCount,
		"warningCount": row.WarningCount,
		"summary":      decodeQaSummary(row.SummaryRaw),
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

	runs := []qaRunRow{}
	for rows.Next() {
		var row qaRunRow
		if err := rows.Scan(
			&row.ID, &row.ProjectID, &row.Trigger, &row.Status, &row.SegmentCount, &row.FindingCount,
			&row.ErrorCount, &row.WarningCount, &row.SummaryRaw, &row.ErrorCode, &row.ErrorMessage,
			&row.StartedAt, &row.CompletedAt, &row.CreatedAt, &row.UpdatedAt,
		); err != nil {
			return nil, 0, err
		}
		runs = append(runs, row)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	rows.Close()
	if err := api.limitQaRuns(ctx, project, runs); err != nil {
		return nil, 0, err
	}
	reports := make([]map[string]any, 0, len(runs))
	for _, run := range runs {
		reports = append(reports, serializeQaRunRow(run))
	}
	return map[string]any{
		"reports":  reports,
		"settings": qaReportSettingsPayload(actor, project.QaScanCadence, project.QaScanLastRunAt, project.QaCheckPolicy, project.QaScoringPolicy, project.TargetLocales),
	}, 200, nil
}

func (api *qaReportAPI) lastSuccessfulProjectQaRun(ctx context.Context, organizationID string, project nativeQaProject, beforeRunID uuid.UUID) (any, error) {
	var row qaRunRow
	err := api.pool.QueryRow(ctx, `
        select id, project_id, trigger, status, segment_count, finding_count, error_count, warning_count,
               summary, error_code, error_message, started_at, completed_at, created_at, updated_at
        from translation_qa_runs
        where organization_id = $1 and project_id = $2 and status = 'succeeded' and `+qaProjectWideRunSQL+`
          and created_at <= (select created_at from translation_qa_runs where organization_id = $1 and project_id = $2 and id = $3)
        order by created_at desc
        limit 1`, organizationID, project.ID, beforeRunID).Scan(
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
	row, err = api.limitQaRun(ctx, project, row)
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

// qaScoringSetting mirrors QaScoringPolicy in apps/hyperlocalise-web/src/packages/qa/setting-checks/qa-scoring.ts.
// Its validation lives in internal/qapolicy, shared with project templates.
type qaScoringSetting qapolicy.ScoringSetting

const (
	maxQaDimensionWeight = qapolicy.MaxDimensionWeight
	maxQaSeverityPoints  = qapolicy.MaxSeverityPoints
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
	defaultQaScoreThreshold      = qapolicy.DefaultScoreThreshold
	defaultQaEstimationThreshold = qapolicy.DefaultEstimationThreshold
)

// qaDomains mirrors qaDomains in apps/hyperlocalise-web/src/packages/qa/setting-checks/quality-domains.ts.
var qaDomains = qapolicy.Domains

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
	return qapolicy.ValidScoring((*qapolicy.ScoringSetting)(setting))
}

var qaPolicyCheckTypes = qapolicy.CheckTypes

// validQaPolicy validates and normalizes checks in place (see qapolicy.ValidCheckPolicy).
func validQaPolicy(checks map[string]qaCheckSetting) bool {
	shared := make(map[string]qapolicy.CheckSetting, len(checks))
	for key, rule := range checks {
		shared[key] = qapolicy.CheckSetting(rule)
	}
	if !qapolicy.ValidCheckPolicy(shared) {
		return false
	}
	clear(checks)
	for key, rule := range shared {
		checks[key] = qaCheckSetting(rule)
	}
	return true
}

// keepCustomChecks puts the project's saved custom checks back into a request that does not name
// them: an app from before custom checks existed sends every other check, and must not delete
// them. An empty list deletes them.
func keepCustomChecks(checks map[string]qaCheckSetting, saved []byte) {
	if checks == nil {
		return
	}
	stored, ok := qaChecksFromPolicy(saved)[qapolicy.CustomCheckType]
	requested, named := checks[qapolicy.CustomCheckType]
	switch {
	case !ok || requested.Rules != nil:
		return
	case !named:
		checks[qapolicy.CustomCheckType] = stored
	default:
		requested.Rules = stored.Rules
		checks[qapolicy.CustomCheckType] = requested
	}
}

// keepNewerChecks puts the project's saved rules back into a request that does not name them: an app
// from before a check existed sends every other check, and must not switch it off.
func keepNewerChecks(checks map[string]qaCheckSetting, saved []byte) {
	if checks == nil {
		return
	}
	for _, checkType := range []string{qapolicy.GrammarCheckType, qapolicy.UneditedMatchCheckType, qapolicy.StrayTextCheckType, qapolicy.TagSpacesCheckType} {
		if _, named := checks[checkType]; !named {
			checks[checkType] = qaChecksFromPolicy(saved)[checkType]
		}
	}
}

// keepAISpelling puts the project's saved choice about AI spelling back into a request that does not
// name it: an app from before the choice existed must not switch it off.
func keepAISpelling(checks map[string]qaCheckSetting, saved []byte) {
	requested, named := checks[qapolicy.SpellingCheckType]
	if !named || requested.AI != nil {
		return
	}
	requested.AI = qaChecksFromPolicy(saved)[qapolicy.SpellingCheckType].AI
	checks[qapolicy.SpellingCheckType] = requested
}

func (api *qaReportAPI) patchProjectQaSettings(ctx context.Context, actor qaReportActor, project nativeQaProject, r *http.Request) (any, int, error) {
	var body qaSettingsBody
	if err := readQaReportBody(r, &body); err != nil {
		return nil, 0, err
	}
	keepCustomChecks(body.Checks, project.QaCheckPolicy)
	keepNewerChecks(body.Checks, project.QaCheckPolicy)
	keepAISpelling(body.Checks, project.QaCheckPolicy)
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
				if parseErr != nil || n < 1 || n > qaFindingsMaxLimit {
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

func (api *qaReportAPI) getProjectQaRunDetail(ctx context.Context, actor qaReportActor, project nativeQaProject, runID uuid.UUID, r *http.Request) (any, int, error) {
	projectID := project.ID
	locale, checkType, severity, limit, offset, err := parseProjectFindingsQuery(r)
	if err != nil {
		return nil, 0, err
	}
	row, err := api.getTranslationQaRun(ctx, actor.organizationID, projectID, runID)
	if err != nil {
		return nil, 0, err
	}

	row, err = api.limitQaRun(ctx, project, row)
	if err != nil {
		return nil, 0, err
	}

	filters := []any{actor.organizationID, projectID, runID}
	// Conditions on a finding's columns, each with the number of its argument.
	type condition struct {
		sql string
		arg int
	}
	var conditions []condition
	filterBy := func(sql string, value any) {
		filters = append(filters, value)
		conditions = append(conditions, condition{sql: sql, arg: len(filters)})
	}
	if project.ReadLocales != nil {
		filterBy("target_locale = any($%d)", project.ReadLocales)
	}
	if locale != "" {
		filterBy("target_locale = $%d", locale)
	}
	if checkType != "" {
		filterBy("check_type = $%d", checkType)
	}
	if severity != "" {
		filterBy("severity = $%d", severity)
	}
	status, err := qaFindingStatus(r)
	if err != nil {
		return nil, 0, err
	}
	if status != "" && status != "all" {
		filterBy("status = $%d", status)
	}
	search, err := qaFindingSearch(r)
	if err != nil {
		return nil, 0, err
	}
	searchN := 0
	if search != "" {
		filters = append(filters, search)
		searchN = len(filters)
	}
	page := qaFindingPage{
		scans: `scan as (select $3::uuid as id)`,
		from:  `scan lr`,
		matches: func(alias string) string {
			f := alias + "."
			var filterSQL strings.Builder
			filterSQL.WriteString(f + "organization_id = $1 and " + f + "project_id = $2")
			for _, condition := range conditions {
				filterSQL.WriteString(" and " + f + fmt.Sprintf(condition.sql, condition.arg))
			}
			if searchN > 0 {
				filterSQL.WriteString(" and " + qaFindingSearchSQL(f, search, searchN))
			}
			return filterSQL.String()
		},
		args: filters,
	}
	counts, err := page.count(ctx, api.pool)
	if err != nil {
		return nil, 0, err
	}
	const columns = `f.id, f.run_id, f.key, f.source_path, f.target_locale, f.check_type, f.severity, f.category, f.message,
               f.related_tokens, f.source_text, f.target_text, f.passage_id, f.passage_text, f.reasoning_available`

	findings := []map[string]any{}
	err = page.read(ctx, api.pool, columns, counts, limit, offset, func(rows pgx.Rows) error {
		for rows.Next() {
			var (
				id, runIDStr, key, targetLocale, checkTypeVal, severityVal, category, message string
				sourceText, targetText                                                        string
				sourcePath, passageID, passageText                                            *string
				relatedTokensRaw                                                              []byte
				reasoningAvailable                                                            bool
			)
			if err := rows.Scan(
				&id, &runIDStr, &key, &sourcePath, &targetLocale, &checkTypeVal, &severityVal, &category, &message,
				&relatedTokensRaw, &sourceText, &targetText, &passageID, &passageText, &reasoningAvailable,
			); err != nil {
				return err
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
				"passageText":        passageText,
				"reasoningAvailable": reasoningAvailable,
				"editorHref":         buildTranslationQaFindingHref(actor.organizationSlug, projectID, sourcePath, targetLocale, key),
			})
		}
		return rows.Err()
	})
	if err != nil {
		return nil, 0, err
	}
	if err := api.enrichQaFindings(ctx, actor.organizationID, findings); err != nil {
		return nil, 0, err
	}
	return map[string]any{
		"report":   serializeQaRunRow(row),
		"findings": findings,
		"total":    counts.total,
		"limit":    limit,
		"offset":   offset,
	}, 200, nil
}

func (api *qaReportAPI) listProjectLatestFindings(ctx context.Context, actor qaReportActor, project nativeQaProject, r *http.Request) (any, int, error) {
	projectID := project.ID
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
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !project.canReadLocale(locale)) {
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
               related_tokens, source_text, target_text, passage_id, passage_text, reasoning_available, status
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
			translationKeyID, sourcePathVal, passageID, passageText         *string
			relatedTokensRaw                                                []byte
			reasoningAvailable                                              bool
		)
		if err := rows.Scan(
			&translationKeyID, &key, &sourcePathVal, &targetLocale, &checkTypeVal, &severityVal, &category, &message,
			&relatedTokensRaw, &sourceText, &targetText, &passageID, &passageText, &reasoningAvailable, &statusVal,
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
			"passageText":        passageText,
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

func (api *qaReportAPI) promoteProjectFindings(ctx context.Context, actor qaReportActor, project nativeQaProject, r *http.Request) (any, int, error) {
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
		if finding.ProjectID != project.ID || !project.canReadLocale(finding.TargetLocale) {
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
