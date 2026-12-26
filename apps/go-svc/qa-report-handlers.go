package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
)

func decodeQueryValue(v string) (string, bool) {
	if strings.IndexByte(v, '%') >= 0 || strings.IndexByte(v, '+') >= 0 {
		decoded, err := url.QueryUnescape(v)
		if err != nil {
			return "", false
		}
		v = decoded
	}
	return strings.TrimSpace(v), true
}

func firstQueryValue(rawQuery, key string) (string, bool) {
	for rawQuery != "" {
		var pair string
		pair, rawQuery, _ = strings.Cut(rawQuery, "&")
		if pair == "" || strings.IndexByte(pair, ';') >= 0 {
			continue
		}
		k, v, _ := strings.Cut(pair, "=")
		decodedKey, err := url.QueryUnescape(k)
		if err != nil {
			continue
		}
		if decodedKey != key {
			continue
		}
		val, ok := decodeQueryValue(v)
		if !ok {
			continue
		}
		return val, true
	}
	return "", false
}

// qaProjectWideRunSQL keeps a QA run narrowed to one file or some languages (a visual
// workflow's Run QA step) from standing in for a project's latest scan. The web app's
// projectWideQaRun applies the same filter.
const qaProjectWideRunSQL = "not (summary ? 'scope')"

var (
	translationQaCheckTypes = map[string]struct{}{
		"not_localized": {}, "whitespace_only": {}, "same_as_source": {}, "escaped_char_mismatch": {},
		"length": {}, "placeholder_mismatch": {}, "glossary_violation": {}, "format": {}, "spelling": {},
		"numbers_mismatch": {}, "punctuation_mismatch": {}, "character_case_mismatch": {},
		"unreachable_plural_case": {}, "guideline": {}, "quality_estimate": {}, "whitespace_mismatch": {},
		"custom_check": {}, "grammar": {},
		qaReviewerAnnotationCheckType: {},
	}
	translationQaSeverities = map[string]struct{}{"error": {}, "warning": {}}
)

type qaSummary struct {
	ByCheckType               map[string]int      `json:"byCheckType"`
	BySeverity                map[string]int      `json:"bySeverity"`
	ByLocale                  map[string]int      `json:"byLocale"`
	SkippedChecksByLocale     map[string][]string `json:"skippedChecksByLocale,omitempty"`
	CheckVersion              int                 `json:"checkVersion,omitempty"`
	GuidelineCheckHaltCode    string              `json:"guidelineCheckHaltCode,omitempty"`
	GuidelineChecksIncomplete bool                `json:"guidelineChecksIncomplete,omitempty"`
	GuidelineKnowledgeSkipped bool                `json:"guidelineKnowledgeSkipped,omitempty"`
	// Quality is the MQM score the web app writes when the project scores translations.
	Quality json.RawMessage `json:"quality,omitempty"`
	// Estimation is the per-segment AI quality estimate summary the web app writes.
	Estimation           json.RawMessage `json:"estimation,omitempty"`
	EstimationIncomplete bool            `json:"estimationIncomplete,omitempty"`
	// GrammarIncomplete is set when the grammar check did not reach every string.
	GrammarIncomplete bool   `json:"grammarIncomplete,omitempty"`
	QualityDomain     string `json:"qualityDomain,omitempty"`
}

func emptyQaSummary() qaSummary {
	return qaSummary{
		ByCheckType: map[string]int{},
		BySeverity:  map[string]int{},
		ByLocale:    map[string]int{},
	}
}

// qaFindingsMaxLimit is the most findings one page holds. A page costs a sort of every finding
// whatever its size, so exports ask for large ones: QA_EXPORT_PAGE_SIZE in the web app.
const qaFindingsMaxLimit = 1_000

func parseWorkspaceFindingsQuery(r *http.Request) (projectID, locale, checkType, severity string, limit, offset int, err error) {
	limit, offset = 50, 0
	raw := r.URL.RawQuery
	var gotProjectID, gotLocale, gotCheckType, gotSeverity, gotLimit, gotOffset bool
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
		case "projectId":
			if gotProjectID {
				continue
			}
			gotProjectID = true
			if val != "" {
				projectID = val
			}
		case "locale":
			if gotLocale {
				continue
			}
			gotLocale = true
			if val != "" {
				if len(val) > 32 {
					return "", "", "", "", 0, 0, qaReportFailure(400, "invalid_qa_report_query", "Invalid QA findings query")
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
					return "", "", "", "", 0, 0, qaReportFailure(400, "invalid_qa_report_query", "Invalid QA findings query")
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
					return "", "", "", "", 0, 0, qaReportFailure(400, "invalid_qa_report_query", "Invalid QA findings query")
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
					return "", "", "", "", 0, 0, qaReportFailure(400, "invalid_qa_report_query", "Invalid QA findings query")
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
					return "", "", "", "", 0, 0, qaReportFailure(400, "invalid_qa_report_query", "Invalid QA findings query")
				}
				offset = n
			}
		}
	}
	return projectID, locale, checkType, severity, limit, offset, nil
}

func (api *qaReportAPI) listWorkspaceReports(ctx context.Context, actor qaReportActor) (any, int, error) {
	rows, err := api.pool.Query(ctx, `
        with latest_qa_run as (
            select distinct on (project_id)
                id, project_id, status, trigger, segment_count, finding_count, error_count, warning_count,
                summary, error_code, started_at, completed_at, created_at
            from translation_qa_runs
            where organization_id = $1 and `+qaProjectWideRunSQL+`
            order by project_id, created_at desc
        )
        select
            p.id, p.name, p.qa_scan_cadence, p.qa_scan_last_run_at,
            r.id, r.status, r.trigger, r.segment_count, r.finding_count, r.error_count, r.warning_count,
            r.summary, r.error_code, r.started_at, r.completed_at, r.created_at,
            last_success.completed_at, previous_success.id, previous_success.error_count, previous_success.warning_count,
            `+qaReadLocalesSQL(2, 3, 1)+`
        from projects p
        left join latest_qa_run r on r.project_id = p.id
        left join lateral (
            select completed_at
            from translation_qa_runs
            where organization_id = $1 and project_id = p.id and status = 'succeeded'
              and `+qaProjectWideRunSQL+`
            order by completed_at desc nulls last, created_at desc
            limit 1
        ) last_success on true
        left join lateral (
            select id, error_count, warning_count
            from translation_qa_runs
            where organization_id = $1 and project_id = p.id and status = 'succeeded'
              and id <> r.id and created_at < r.created_at and `+qaProjectWideRunSQL+`
            order by completed_at desc nulls last, created_at desc
            limit 1
        ) previous_success on true
        where p.organization_id = $1 and p.source = 'native'
        and `+formatQaProjectTeamAccessSQL(2, 3, 1)+`
        order by p.name`, actor.organizationID, actor.canWriteProjectTeam(), actor.userID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	type reportPayload struct {
		ID           string    `json:"id"`
		ProjectID    string    `json:"projectId"`
		Trigger      string    `json:"trigger"`
		Status       string    `json:"status"`
		SegmentCount int       `json:"segmentCount"`
		FindingCount int       `json:"findingCount"`
		ErrorCount   int       `json:"errorCount"`
		WarningCount int       `json:"warningCount"`
		Summary      qaSummary `json:"summary"`
		ErrorCode    *string   `json:"errorCode"`
		ErrorMessage *string   `json:"errorMessage"`
		StartedAt    *string   `json:"startedAt"`
		CompletedAt  *string   `json:"completedAt"`
		CreatedAt    string    `json:"createdAt"`
	}

	// limitedRow is a project the person reads in some languages: its numbers are recounted.
	type limitedRow struct {
		row               map[string]any
		report            *reportPayload
		runID, previousID *uuid.UUID
		locales           []string
	}
	limited := []limitedRow{}
	reports := []map[string]any{}
	for rows.Next() {
		var projectID, projectName, cadence string
		var runID, previousID *uuid.UUID
		var readLocales []string
		var status, trigger, errorCode *string
		var segmentCount, findingCount, errorCount, warningCount *int
		var previousErrorCount, previousWarningCount *int
		var summaryRaw []byte
		var lastRunAt, startedAt, completedAt, runCreatedAt, lastSuccessfulAt *time.Time
		if err := rows.Scan(
			&projectID, &projectName, &cadence, &lastRunAt,
			&runID, &status, &trigger, &segmentCount, &findingCount, &errorCount, &warningCount,
			&summaryRaw, &errorCode, &startedAt, &completedAt, &runCreatedAt, &lastSuccessfulAt,
			&previousID, &previousErrorCount, &previousWarningCount, &readLocales,
		); err != nil {
			return nil, 0, err
		}
		var lastRunISO *string
		if lastRunAt != nil {
			lastRunISO = formatQaReportTime(lastRunAt)
		} else if runCreatedAt != nil {
			lastRunISO = formatQaReportTime(runCreatedAt)
		}
		row := map[string]any{
			"projectId":          projectID,
			"projectName":        projectName,
			"cadence":            cadence,
			"lastRunAt":          lastRunISO,
			"lastSuccessfulAt":   formatQaReportTime(lastSuccessfulAt),
			"report":             nil,
			"previousSuccessful": nil,
		}
		if previousErrorCount != nil && previousWarningCount != nil {
			row["previousSuccessful"] = map[string]int{
				"errorCount":   *previousErrorCount,
				"warningCount": *previousWarningCount,
			}
		}
		var report *reportPayload
		if runID != nil && status != nil {
			created := time.Time{}
			if runCreatedAt != nil {
				created = *runCreatedAt
			}
			if created.IsZero() {
				created = time.Unix(0, 0).UTC()
			}
			triggerVal := "manual"
			if trigger != nil {
				triggerVal = *trigger
			}
			report = &reportPayload{
				ID:           runID.String(),
				ProjectID:    projectID,
				Trigger:      triggerVal,
				Status:       *status,
				SegmentCount: derefInt(segmentCount),
				FindingCount: derefInt(findingCount),
				ErrorCount:   derefInt(errorCount),
				WarningCount: derefInt(warningCount),
				Summary:      decodeQaSummary(summaryRaw),
				ErrorCode:    errorCode,
				ErrorMessage: nil,
				StartedAt:    formatQaReportTime(startedAt),
				CompletedAt:  formatQaReportTime(completedAt),
				CreatedAt:    created.UTC().Format("2006-01-02T15:04:05.000Z"),
			}
			row["report"] = report
		}
		if readLocales != nil {
			limited = append(limited, limitedRow{row: row, report: report, runID: runID, previousID: previousID, locales: readLocales})
		}
		reports = append(reports, row)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	rows.Close()

	localesByRun := map[uuid.UUID][]string{}
	for _, project := range limited {
		for _, id := range []*uuid.UUID{project.runID, project.previousID} {
			if id != nil {
				localesByRun[*id] = project.locales
			}
		}
	}
	counts, err := api.countQaRunsInLocales(ctx, localesByRun)
	if err != nil {
		return nil, 0, err
	}
	for _, project := range limited {
		if project.report != nil {
			run := counts[*project.runID]
			project.report.FindingCount, project.report.ErrorCount, project.report.WarningCount = run.totals()
			project.report.Summary.limitTo(project.locales, run)
		}
		if project.previousID != nil {
			_, errorCount, warningCount := counts[*project.previousID].totals()
			project.row["previousSuccessful"] = map[string]int{"errorCount": errorCount, "warningCount": warningCount}
		}
	}
	return map[string]any{"reports": reports}, 200, nil
}

func derefInt(v *int) int {
	if v == nil {
		return 0
	}
	return *v
}

func (api *qaReportAPI) listWorkspaceFindings(ctx context.Context, actor qaReportActor, r *http.Request) (any, int, error) {
	projectID, locale, checkType, severity, limit, offset, err := parseWorkspaceFindingsQuery(r)
	if err != nil {
		return nil, 0, err
	}

	status, err := qaFindingStatus(r)
	if err != nil {
		return nil, 0, err
	}
	search, err := qaFindingSearch(r)
	if err != nil {
		return nil, 0, err
	}
	projectFilter := any(nil)
	if projectID != "" {
		projectFilter = projectID
	}
	localeFilter := any(nil)
	if locale != "" {
		localeFilter = locale
	}
	checkTypeFilter := any(nil)
	if checkType != "" {
		checkTypeFilter = checkType
	}
	severityFilter := any(nil)
	if severity != "" {
		severityFilter = severity
	}

	queryArgs := []any{
		actor.organizationID,
		projectFilter,
		localeFilter,
		checkTypeFilter,
		severityFilter,
		actor.canWriteProjectTeam(),
		actor.userID,
	}

	latestRunSQL := `
        latest_succeeded_qa_run as (
            select distinct on (project_id) id, project_id
            from translation_qa_runs
            where organization_id = $1 and status = 'succeeded' and ` + qaProjectWideRunSQL + `
            and ($2::text is null or project_id = $2::text)
            order by project_id, completed_at desc nulls last, created_at desc
        ),
        -- Reads who may see what once per project, not once per finding.
        readable_project as materialized (
            select p.id, p.name, ` + qaReadLocalesSQL(6, 7, 1) + ` as read_locales
            from projects p
            where p.organization_id = $1 and ($2::text is null or p.id = $2::text)
            and ` + formatQaProjectTeamAccessSQL(6, 7, 1) + `
        )`

	filterSQL := `
        f.organization_id = $1
        and ($2::text is null or f.project_id = $2::text)
        and ($3::text is null or f.target_locale = $3::text)
        and ($4::text is null or f.check_type = $4::text)
        and ($5::text is null or f.severity = $5::text)
        and f.run_id = lr.id
        and (p.read_locales is null or f.target_locale = any(p.read_locales))`

	if status != "" && status != "all" {
		queryArgs = append(queryArgs, status)
		filterSQL += " and f.status = $8"
	}
	if search != "" {
		queryArgs = append(queryArgs, search)
		filterSQL += " and " + qaFindingSearchSQL("f.", len(queryArgs))
	}
	countSQL := `with ` + latestRunSQL + `
        select count(*)::int
        from translation_qa_findings f
        inner join latest_succeeded_qa_run lr on lr.id = f.run_id
        inner join readable_project p on p.id = f.project_id
        where ` + filterSQL

	listSQL := `with ` + latestRunSQL + `,
        -- Sorts ids only, and reads the texts of this page's findings after it.
        page as materialized (
            select f.id, p.name as project_name,
                -- Rank each key's group by its worst finding so errors come first and a
                -- group's findings stay together across pages.
                min(f.severity) over (partition by f.project_id, f.source_path, f.key, f.target_locale) as worst
            from translation_qa_findings f
            inner join latest_succeeded_qa_run lr on lr.id = f.run_id
            inner join readable_project p on p.id = f.project_id
            where ` + filterSQL + `
            order by worst, p.name, f.target_locale, f.key, f.source_path, f.severity, f.id
            limit $` + strconv.Itoa(len(queryArgs)+1) + ` offset $` + strconv.Itoa(len(queryArgs)+2) + `
        )
        select
            f.id, f.run_id, f.project_id, page.project_name, f.translation_key_id, f.key, f.source_path,
            f.target_locale, f.check_type, f.severity, f.category, f.message, f.related_tokens,
            f.source_text, f.target_text, f.passage_id, f.passage_text, f.reasoning_available
        from page
        inner join translation_qa_findings f on f.id = page.id
        order by page.worst, page.project_name, f.target_locale, f.key, f.source_path, f.severity, f.id`

	var total int
	if err := api.pool.QueryRow(ctx, countSQL, queryArgs...).Scan(&total); err != nil {
		return nil, 0, err
	}

	listArgs := append(queryArgs, limit, offset)
	rows, err := api.pool.Query(ctx, listSQL, listArgs...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	findings := []map[string]any{}
	for rows.Next() {
		var (
			id, runID, projectID, projectName, key, targetLocale, checkType, severity, category, message string
			sourceText, targetText                                                                       string
			translationKeyID, sourcePath, passageID, passageText                                         *string
			relatedTokensRaw                                                                             []byte
			reasoningAvailable                                                                           bool
		)
		if err := rows.Scan(
			&id, &runID, &projectID, &projectName, &translationKeyID, &key, &sourcePath,
			&targetLocale, &checkType, &severity, &category, &message, &relatedTokensRaw,
			&sourceText, &targetText, &passageID, &passageText, &reasoningAvailable,
		); err != nil {
			return nil, 0, err
		}
		relatedTokens := []string{}
		if len(relatedTokensRaw) > 0 {
			_ = json.Unmarshal(relatedTokensRaw, &relatedTokens)
		}
		editorHref := buildTranslationQaFindingHref(actor.organizationSlug, projectID, sourcePath, targetLocale, key)
		findings = append(findings, map[string]any{
			"id":                 id,
			"runId":              runID,
			"projectId":          projectID,
			"projectName":        projectName,
			"translationKeyId":   translationKeyID,
			"key":                key,
			"sourcePath":         sourcePath,
			"targetLocale":       targetLocale,
			"checkType":          checkType,
			"severity":           severity,
			"category":           category,
			"message":            message,
			"relatedTokens":      relatedTokens,
			"sourceText":         sourceText,
			"targetText":         targetText,
			"passageId":          passageID,
			"passageText":        passageText,
			"reasoningAvailable": reasoningAvailable,
			"editorHref":         editorHref,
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
		"findings": findings,
		"total":    total,
		"limit":    limit,
		"offset":   offset,
	}, 200, nil
}

func parseFindingIDs(raw []string) ([]uuid.UUID, error) {
	n := len(raw)
	if n == 0 || n > 100 {
		return nil, qaReportFailure(400, "invalid_qa_findings_promote", "Invalid QA findings promote payload")
	}
	// Pre-allocate ids slice capacity; since n <= 100, linear deduplication scan
	// avoids allocating a map[uuid.UUID]struct{} on the heap.
	ids := make([]uuid.UUID, 0, n)
	for _, item := range raw {
		// Canonical UUIDs are 36 bytes with non-whitespace edges. A shorter form
		// that uuid.Parse accepts (for example 32 hex digits) can also total 36
		// bytes once surrounding spaces are counted, so check the boundaries
		// before skipping TrimSpace.
		s := item
		if len(item) != 36 || item[0] <= ' ' || item[0] >= utf8.RuneSelf || item[len(item)-1] <= ' ' || item[len(item)-1] >= utf8.RuneSelf {
			s = strings.TrimSpace(item)
		}
		id, err := uuid.Parse(s)
		if err != nil {
			return nil, qaReportFailure(400, "invalid_qa_findings_promote", "Invalid QA findings promote payload")
		}
		duplicate := false
		for _, existing := range ids {
			if existing == id {
				duplicate = true
				break
			}
		}
		if !duplicate {
			ids = append(ids, id)
		}
	}
	return ids, nil
}
