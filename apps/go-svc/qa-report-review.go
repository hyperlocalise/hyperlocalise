package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"golang.org/x/text/unicode/norm"
)

// qaFindingSearchMaxLen counts characters, the limit of the web app's search field.
const qaFindingSearchMaxLen = 256

func qaFindingStatus(r *http.Request) (string, error) {
	status := strings.TrimSpace(r.URL.Query().Get("status"))
	switch status {
	case "", "all", "open", "ignored", "resolved":
		return status, nil
	default:
		return "", qaReportFailure(400, "invalid_qa_report_query", "Invalid finding status")
	}
}

// qaFindingSearch is the ilike pattern of a findings list's search, or "" without one.
func qaFindingSearch(r *http.Request) (string, error) {
	// NFC so text typed with combining accents matches the same letters stored precomposed.
	search := norm.NFC.String(strings.TrimSpace(r.URL.Query().Get("search")))
	if search == "" {
		return "", nil
	}
	// PostgreSQL text holds neither invalid UTF-8 nor NUL.
	if !utf8.ValidString(search) || strings.Contains(search, "\x00") || utf8.RuneCountInString(search) > qaFindingSearchMaxLen {
		return "", qaReportFailure(400, "invalid_qa_report_query", "Invalid findings search")
	}
	return "%" + escapeEditorCatIlike(search) + "%", nil
}

// qaFindingSearchSQL matches the pattern in argument arg against the texts a findings list shows.
// A whole finding ID finds that finding, for links to one that the list has not loaded.
// Every list reads one scan's findings by run, so the match runs on those rows alone.
func qaFindingSearchSQL(alias, search string, arg int) string {
	if _, err := uuid.Parse(strings.Trim(search, "%")); err == nil {
		return fmt.Sprintf(`%sid::text ilike $%d`, alias, arg)
	}
	conditions := make([]string, 0, 4)
	for _, column := range []string{"key", "source_text", "target_text", "message"} {
		conditions = append(conditions, editorCatNFCTextSQL(alias+column)+fmt.Sprintf(` ilike $%d escape '\'`, arg))
	}
	return "(" + strings.Join(conditions, " or ") + ")"
}

type qaReviewBody struct {
	Status string `json:"status"`
	Reason string `json:"reason"`
}

func (body *qaReviewBody) validate() error {
	body.Reason = strings.TrimSpace(body.Reason)
	if (body.Status != "ignored" && body.Status != "open") || (body.Status == "ignored" && (body.Reason == "" || len(body.Reason) > 1000)) {
		return qaReportFailure(400, "invalid_qa_review", "Choose a review status and provide a reason of up to 1000 characters")
	}
	if body.Status == "open" {
		body.Reason = ""
	}
	return nil
}

// Reviews apply to the exact diagnostic snapshot, across scans of the same rule.
// Reopening clears every matching exception so an older scan cannot resurrect it.
func (api *qaReportAPI) reviewFindingHandler(r *http.Request, actor qaReportActor) (any, int, error) {
	if !actor.canPromoteFindings() {
		return nil, 0, qaReportFailure(403, "forbidden", "You cannot review findings")
	}
	id, err := uuid.Parse(r.PathValue("findingId"))
	if err != nil {
		return nil, 0, qaReportFailure(404, "qa_finding_not_found", "Finding not found")
	}
	var body qaReviewBody
	if err := readQaReportBody(r, &body); err != nil {
		return nil, 0, err
	}
	if err := body.validate(); err != nil {
		return nil, 0, err
	}
	notFound := qaReportFailure(404, "qa_finding_not_found", "Finding not found")
	if err := api.applyQaFindingReview(r.Context(), actor, []uuid.UUID{id}, body, notFound); err != nil {
		return nil, 0, err
	}
	return map[string]any{"finding": map[string]any{"id": id.String(), "status": body.Status, "ignoreReason": body.Reason}}, 200, nil
}

// reviewFindingsHandler applies one review to up to 100 findings. It is all or
// nothing: a missing, inaccessible, or stale finding rejects the whole batch.
func (api *qaReportAPI) reviewFindingsHandler(r *http.Request, actor qaReportActor) (any, int, error) {
	if !actor.canPromoteFindings() {
		return nil, 0, qaReportFailure(403, "forbidden", "You cannot review findings")
	}
	var body struct {
		qaReviewBody
		FindingIDs []string `json:"findingIds"`
	}
	if err := readQaReportBody(r, &body); err != nil {
		return nil, 0, err
	}
	if err := body.validate(); err != nil {
		return nil, 0, err
	}
	ids, err := parseFindingIDs(body.FindingIDs)
	if err != nil {
		return nil, 0, qaReportFailure(400, "invalid_qa_review", "Select between 1 and 100 findings")
	}
	notFound := qaReportFailure(400, "qa_finding_not_found", "One or more findings were not found")
	if err := api.applyQaFindingReview(r.Context(), actor, ids, body.qaReviewBody, notFound); err != nil {
		return nil, 0, err
	}
	findings := make([]map[string]any, 0, len(ids))
	for _, id := range ids {
		findings = append(findings, map[string]any{"id": id.String(), "status": body.Status, "ignoreReason": body.Reason})
	}
	return map[string]any{"findings": findings}, 200, nil
}

// applyQaFindingReview returns notFound when any id does not exist in the organization.
func (api *qaReportAPI) applyQaFindingReview(ctx context.Context, actor qaReportActor, ids []uuid.UUID, body qaReviewBody, notFound error) error {
	findings, err := api.loadFindingsForPromote(ctx, actor.organizationID, ids)
	if err != nil {
		return err
	}
	if len(findings) != len(ids) {
		return notFound
	}
	if err := api.assertFindingsAccessible(ctx, actor, findings); err != nil {
		return err
	}
	if err := api.assertFindingsOnLatestSucceededRuns(ctx, actor.organizationID, findings); err != nil {
		return err
	}
	if body.Status == "ignored" && !actor.canProjectWrite() {
		if err := api.assertFindingsDismissible(ctx, actor.organizationID, findings); err != nil {
			return err
		}
	}
	// IS NOT DISTINCT FROM keeps null translation_key_id rows in the same diagnostic
	// snapshot — plain = never matches null to null, so ignore/reopen would no-op.
	// Match key as well: deleted source keys both store null translation_key_id, so
	// locale + diagnostic alone would apply one review to a different key.
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// The review also changes the same findings in older scans. Those keep their stored score, but
	// their findings may cost something else now, so their updated_at changes too.
	_, err = tx.Exec(ctx, `with reviewed as (
            update translation_qa_findings f set status = $3,
            ignore_reason = nullif($4, ''), reviewed_by_user_id = $5, reviewed_at = now()
            from translation_qa_findings selected
            where selected.id = any($2::uuid[]) and selected.organization_id = $1
            and `+qaSameFindingSQL+`
            returning f.run_id
        ), scored as (
            select id from translation_qa_runs
            where id in (select run_id from reviewed) and summary ? 'quality'
            order by id
            for no key update
        )
        update translation_qa_runs r set updated_at = now() from scored where r.id = scored.id`, actor.organizationID, ids, body.Status, body.Reason, actor.userID)
	if err != nil {
		return err
	}
	if err := api.rescoreQaRunsForFindings(ctx, tx, actor.organizationID, ids); err != nil {
		return err
	}
	eventType := qaActivityFindingReopened
	if body.Status == "ignored" {
		eventType = qaActivityFindingIgnored
	}
	if err := insertQaSegmentActivity(ctx, tx, actor, eventType, qaSegmentActivitiesFromFindings(findings), nil); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (api *qaReportAPI) enrichQaFindings(ctx context.Context, organizationID string, findings []map[string]any) error {
	if len(findings) == 0 {
		return nil
	}
	ids := make([]string, 0, len(findings))
	byID := make(map[string]map[string]any, len(findings))
	for _, f := range findings {
		id, _ := f["id"].(string)
		ids = append(ids, id)
		byID[id] = f
	}
	rows, err := api.pool.Query(ctx, `select f.id, f.status, f.ignore_reason,
        (k.source_text is distinct from f.source_text or coalesce(t.text, '') <> f.target_text),
        (select i.identifier from issue_sheet_issues i where i.organization_id = f.organization_id
          and i.project_id = f.project_id and i.metadata->'qaFinding'->>'findingId' = f.id::text limit 1),
        f.check_type, f.severity, f.origin, coalesce(f.mqm_dimension, ''), coalesce(f.mqm_subcategory, ''),
        coalesce(f.mqm_severity, ''), f.span_start, f.span_end, f.classified_at is not null,
        r.id, r.updated_at, r.summary->'quality', p.qa_scoring_policy, linear.identifier, linear.url,
        jira.identifier, jira.url
        from translation_qa_findings f
        join translation_qa_runs r on r.id = f.run_id
        join projects p on p.id = f.project_id and p.organization_id = f.organization_id
        left join project_translation_keys k on k.id = f.translation_key_id
        left join project_translations t on t.translation_key_id = f.translation_key_id and t.target_locale = f.target_locale
        left join lateral (`+trackerFindingIssueSQL(linearTracker)+`) linear on true
        left join lateral (`+trackerFindingIssueSQL(jiraTracker)+`) jira on true
        where f.organization_id = $1 and f.id = any($2::uuid[])`, organizationID, ids)
	if err != nil {
		return err
	}
	type enrichedRow struct {
		id, status, checkType, severity, origin, dimension, subcategory, mqmSeverity string
		reason, issueIdentifier                                                      *string
		spanStart, spanEnd                                                           *int
		changed, classified                                                          bool
		runID                                                                        uuid.UUID
		runUpdatedAt                                                                 time.Time
		quality, policy                                                              []byte
		linearIdentifier, linearURL, jiraIdentifier, jiraURL                         *string
	}
	var enriched []enrichedRow
	for rows.Next() {
		var row enrichedRow
		if err := rows.Scan(&row.id, &row.status, &row.reason, &row.changed, &row.issueIdentifier,
			&row.checkType, &row.severity, &row.origin, &row.dimension, &row.subcategory, &row.mqmSeverity,
			&row.spanStart, &row.spanEnd, &row.classified, &row.runID, &row.runUpdatedAt, &row.quality, &row.policy,
			&row.linearIdentifier, &row.linearURL, &row.jiraIdentifier, &row.jiraURL); err != nil {
			rows.Close()
			return err
		}
		enriched = append(enriched, row)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}

	// A scored run's findings report what they cost in its score: a repeat, a duplicate or a
	// missing translation costs nothing.
	type runScoring struct {
		rules     qaScoringRules
		scored    bool
		uncounted map[string]string
	}
	runs := map[uuid.UUID]*runScoring{}
	for _, row := range enriched {
		if _, ok := runs[row.runID]; ok {
			continue
		}
		var quality qaQuality
		scored := len(row.quality) > 0 && string(row.quality) != "null" && json.Unmarshal(row.quality, &quality) == nil
		// The run's snapshot, else the project's current policy, as rescoring reads it.
		run := &runScoring{scored: scored, rules: qaQualityRules(quality, resolveQaScoringSetting(row.policy).Penalties)}
		if scored {
			uncounted, err := api.uncountedQaFindings(ctx, row.runID, row.runUpdatedAt, run.rules)
			if err != nil {
				return err
			}
			run.uncounted = uncounted
		}
		runs[row.runID] = run
	}

	for _, row := range enriched {
		f := byID[row.id]
		f["status"] = row.status
		f["ignoreReason"] = row.reason
		f["needsRecheck"] = row.changed
		f["issueIdentifier"] = row.issueIdentifier
		f["linearIssue"] = trackerIssueReference(row.linearIdentifier, row.linearURL)
		f["jiraIssue"] = trackerIssueReference(row.jiraIdentifier, row.jiraURL)
		run := runs[row.runID]
		effective := qaEffectiveSeverity(row.checkType, row.severity, row.mqmSeverity, run.rules.Penalties)
		dimension := qaEffectiveDimension(row.checkType, row.dimension)
		points := run.rules.points(effective, dimension)
		charge := qaChargeCharged
		if _, missing := qaUnscoredCheckTypes[row.checkType]; missing ||
			(row.checkType == "quality_estimate" && row.mqmSeverity == "") {
			charge, points = qaChargeUnscored, 0
		}
		if status, ok := run.uncounted[row.id]; ok {
			charge, points = status, 0
		}
		f["mqm"] = map[string]any{
			"dimension":   qaOptionalString(dimension),
			"subcategory": qaOptionalString(row.subcategory),
			"severity":    effective,
			"points":      qaRoundScore(points),
			"charge":      charge,
			"origin":      row.origin,
			"spanStart":   row.spanStart,
			"spanEnd":     row.spanEnd,
			"classified":  row.classified,
			"scored":      run.scored,
		}
	}
	return nil
}

// assertFindingsDismissible rejects ignoring a finding from a check the project marks must fix:
// blocking and not dismissible for the finding's locale. Project managers skip this check.
func (api *qaReportAPI) assertFindingsDismissible(ctx context.Context, organizationID string, findings []qaFindingRow) error {
	policies := map[string]map[string]qaCheckSetting{}
	for _, finding := range findings {
		checks, ok := policies[finding.ProjectID]
		if !ok {
			var raw []byte
			if err := api.pool.QueryRow(ctx, `select qa_check_policy from projects
                where organization_id = $1 and id = $2`, organizationID, finding.ProjectID).Scan(&raw); err != nil {
				return err
			}
			checks = qaChecksFromPolicy(raw)
			policies[finding.ProjectID] = checks
		}
		if checks[finding.CheckType].MustFix(finding.TargetLocale) {
			return qaReportFailure(403, "qa_finding_must_fix", "Only a project manager can ignore a finding from a must-fix check")
		}
	}
	return nil
}
