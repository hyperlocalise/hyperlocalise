package main

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"

	"github.com/google/uuid"
)

func qaFindingStatus(r *http.Request) (string, error) {
	status := strings.TrimSpace(r.URL.Query().Get("status"))
	switch status {
	case "", "all", "open", "ignored", "resolved":
		return status, nil
	default:
		return "", qaReportFailure(400, "invalid_qa_report_query", "Invalid finding status")
	}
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
	_, err = tx.Exec(ctx, `update translation_qa_findings f set status = $3,
        ignore_reason = nullif($4, ''), reviewed_by_user_id = $5, reviewed_at = now()
        from translation_qa_findings selected
        where selected.id = any($2::uuid[]) and selected.organization_id = $1
        and `+qaSameFindingSQL, actor.organizationID, ids, body.Status, body.Reason, actor.userID)
	if err != nil {
		return err
	}
	if err := rescoreQaRunsForFindings(ctx, tx, actor.organizationID, ids); err != nil {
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
        r.summary ? 'quality', r.summary->'quality'->'penalties', p.qa_scoring_policy
        from translation_qa_findings f
        join translation_qa_runs r on r.id = f.run_id
        join projects p on p.id = f.project_id and p.organization_id = f.organization_id
        left join project_translation_keys k on k.id = f.translation_key_id
        left join project_translations t on t.translation_key_id = f.translation_key_id and t.target_locale = f.target_locale
        where f.organization_id = $1 and f.id = any($2::uuid[])`, organizationID, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id, status, checkType, severity, origin, dimension, subcategory, mqmSeverity string
		var reason, issueIdentifier *string
		var spanStart, spanEnd *int
		var changed, classified, scored bool
		var snapshot, policy []byte
		if err := rows.Scan(&id, &status, &reason, &changed, &issueIdentifier, &checkType, &severity,
			&origin, &dimension, &subcategory, &mqmSeverity, &spanStart, &spanEnd, &classified,
			&scored, &snapshot, &policy); err != nil {
			return err
		}
		f := byID[id]
		f["status"] = status
		f["ignoreReason"] = reason
		f["needsRecheck"] = changed
		f["issueIdentifier"] = issueIdentifier
		// The run's penalty snapshot, else the project's current policy, as rescoring reads it.
		penalties := map[string]string{}
		if len(snapshot) == 0 || json.Unmarshal(snapshot, &penalties) != nil {
			penalties = resolveQaScoringSetting(policy).Penalties
		}
		effective := qaEffectiveSeverity(checkType, severity, mqmSeverity, penalties)
		f["mqm"] = map[string]any{
			"dimension":   qaOptionalString(qaEffectiveDimension(checkType, dimension)),
			"subcategory": qaOptionalString(subcategory),
			"severity":    effective,
			"points":      qaMqmWeights[effective],
			"origin":      origin,
			"spanStart":   spanStart,
			"spanEnd":     spanEnd,
			"classified":  classified,
			"scored":      scored,
		}
	}
	return rows.Err()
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
		if checks[finding.CheckType].mustFix(finding.TargetLocale) {
			return qaReportFailure(403, "qa_finding_must_fix", "Only a project manager can ignore a finding from a must-fix check")
		}
	}
	return nil
}
