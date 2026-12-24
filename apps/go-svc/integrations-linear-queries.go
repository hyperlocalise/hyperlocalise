package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/jackc/pgx/v5"
)

// linearQueryDescriptionMax leaves room for the rest of the issue below Linear's limit.
const linearQueryDescriptionMax = 10_000

// linearPriorityByQueryPriority uses Linear's priorities: 1 is Urgent, 2 is High, 3 is Medium.
var linearPriorityByQueryPriority = map[string]int{"P0": 1, "P1": 2, "P2": 3}

// linearQueryIssueSQL finds the Linear issue of the query in alias i: its own, or the one of the
// QA finding it was made from.
const linearQueryIssueSQL = `
        select own.identifier, own.url from (
          select l.identifier, l.url, 0 as position from issue_tracker_links l where l.tracker = 'linear' and l.query_id = i.id
          union all
          select linear.identifier, linear.url, 1
          from translation_qa_findings f
          join lateral (` + linearQaFindingIssueSQL + `) linear on true
          where f.organization_id = i.organization_id and f.id = ` + linearQueryFindingIDSQL + `
        ) own
        order by own.position
        limit 1`

const linearQueryFindingIDSQL = `case when i.metadata->'qaFinding'->>'findingId' ~ '^[0-9a-fA-F-]{36}$'
            then (i.metadata->'qaFinding'->>'findingId')::uuid end`

type linearQuery struct {
	id, identifier, projectName, title, description, priority string
	targetLocale, sourcePath, key, sourceText                 *string
}

// canSendQueriesToLinear: like findings, for people who approve translations and reach the
// project through their workspace, not through a share.
func canSendQueriesToLinear(role string, project issueSheetProject) bool {
	return project.grantScope == nil && authz.HasCapability(role, "reviews:approve")
}

func loadLinearQueryIssue(ctx context.Context, pool dictionaryPool, queryID string) (map[string]any, error) {
	var identifier, issueURL *string
	err := pool.QueryRow(ctx, `
        select linear.identifier, linear.url from issue_sheet_issues i
        join lateral (`+linearQueryIssueSQL+`) linear on true
        where i.id = $1`, queryID).Scan(&identifier, &issueURL)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return linearIssueReference(identifier, issueURL), err
}

// createLinearQueryIssue files an open query in Linear, or answers with the issue it has.
func (api *pipesAPI) createLinearQueryIssue(r *http.Request, actor pipesActor) (any, int, error) {
	ctx := r.Context()
	var body struct {
		TeamID    string `json:"teamId"`
		ProjectID string `json:"projectId"`
		QueryID   string `json:"queryId"`
	}
	valid := decodeDevToolsBody(r, &body)
	teamID := strings.TrimSpace(body.TeamID)
	if !valid || teamID == "" || utf16Length(teamID) > linearTeamIDMax || !isUUID36(body.QueryID) || body.ProjectID == "" {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_linear_issue_payload", "Choose a team and a query.")
	}
	query, projectID, err := api.loadLinearQuery(ctx, actor, body.ProjectID, body.QueryID)
	if err != nil {
		return nil, 0, err
	}
	token, err := api.linearToken(ctx, actor)
	if err != nil {
		return nil, 0, err
	}
	existing, err := api.claimLinearQuery(ctx, actor, projectID, query.id)
	if err != nil {
		return nil, 0, err
	}
	if existing != nil {
		return map[string]any{"issue": existing, "alreadySent": true}, http.StatusOK, nil
	}
	// Linear may already have made the issue when the person closes the page, so it is still saved.
	ctx = context.WithoutCancel(ctx)
	issue := buildLinearQueryIssue(query, linearProjectPageURL(r.PathValue("organizationSlug"), projectID, "/issue-sheet/"+url.PathEscape(query.identifier)))
	issue.TeamID = teamID
	created, err := api.createLinearIssue(ctx, token, "", issue)
	api.settleLinearClaim(ctx, linearClaimOfQuery, query.id, created)
	if err != nil {
		return nil, 0, err
	}
	slog.InfoContext(ctx, "linear issue created from a query", "organization_id", actor.organizationID)
	return map[string]any{"issue": linearIssueReference(&created.Identifier, &created.URL), "alreadySent": false}, http.StatusCreated, nil
}

func (api *pipesAPI) loadLinearQuery(ctx context.Context, actor pipesActor, rawProjectID, queryID string) (linearQuery, string, error) {
	unavailable := pipesFailure(http.StatusBadRequest, "linear_query_unavailable", "This query isn't open in a project you can access.")
	project, err := (&issueSheetAPI{pool: api.pool}).readableProject(ctx,
		issueSheetActor{userID: actor.userID, organizationID: actor.organizationID, role: actor.role}, rawProjectID)
	var refused *contenteditor.Error
	if errors.As(err, &refused) {
		return linearQuery{}, "", unavailable
	}
	if err != nil {
		return linearQuery{}, "", err
	}
	if !canSendQueriesToLinear(actor.role, project) {
		return linearQuery{}, "", unavailable
	}
	var query linearQuery
	var priority []byte
	err = api.pool.QueryRow(ctx, `
        select i.id, i.identifier, p.name, i.title, i.description, i.target_locale, i.source_path,
               coalesce(k.key, i.segment_id), k.source_text,
               (select v.value from issue_sheet_row_values v join issue_sheet_columns c on c.id = v.column_id
                where v.issue_id = i.id and c.key = 'priority' limit 1)
        from issue_sheet_issues i
        join projects p on p.id = i.project_id
        left join project_translation_keys k on k.id = i.translation_key_id
        where i.id = $1 and i.project_id = $2 and i.organization_id = $3 and i.status in ('open', 'in_progress')`,
		queryID, project.ID, actor.organizationID).Scan(&query.id, &query.identifier, &query.projectName, &query.title,
		&query.description, &query.targetLocale, &query.sourcePath, &query.key, &query.sourceText, &priority)
	if errors.Is(err, pgx.ErrNoRows) {
		return linearQuery{}, "", unavailable
	}
	// A priority that is not text is none.
	_ = json.Unmarshal(priority, &query.priority)
	return query, project.ID, err
}

// claimLinearQuery reserves the query, and the finding it was made from, unless one of them has an
// issue. Then it returns that issue.
func (api *pipesAPI) claimLinearQuery(ctx context.Context, actor pipesActor, projectID, queryID string) (map[string]any, error) {
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := lockLinearClaims(ctx, tx, []string{projectID}); err != nil {
		return nil, err
	}
	var identifier, issueURL *string
	err = tx.QueryRow(ctx, `
        select linear.identifier, linear.url from issue_sheet_issues i
        join lateral (`+linearQueryIssueSQL+`) linear on true
        where i.id = $1`, queryID).Scan(&identifier, &issueURL)
	if err == nil {
		if existing := linearIssueReference(identifier, issueURL); existing != nil {
			return existing, nil
		}
		return nil, pipesFailure(http.StatusConflict, "linear_issues_in_progress", "This query is being sent to Linear right now.")
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `
        insert into issue_tracker_links
            (tracker, organization_id, project_id, query_id, finding_id, translation_key_id, target_locale, check_type, created_by_user_id)
        select 'linear', i.organization_id, i.project_id, i.id, f.id, f.translation_key_id, f.target_locale, f.check_type, $2
        from issue_sheet_issues i
        left join translation_qa_findings f on f.organization_id = i.organization_id and f.id = `+linearQueryFindingIDSQL+`
        where i.id = $1`, queryID, actor.userID); err != nil {
		return nil, err
	}
	return nil, tx.Commit(ctx)
}

// buildLinearQueryIssue writes the issue. queryPageURL is empty when the app's address is unknown.
func buildLinearQueryIssue(query linearQuery, queryPageURL string) linearIssueInput {
	lines := []string{}
	if description := strings.TrimSpace(query.description); description != "" {
		lines = append(lines, truncateLinearText(description, linearQueryDescriptionMax), "")
	}
	lines = append(lines, "**Project:** "+query.projectName)
	location := []string{}
	for _, part := range []*string{query.sourcePath, query.key} {
		if part != nil && *part != "" {
			location = append(location, "`"+*part+"`")
		}
	}
	if len(location) > 0 {
		lines = append(lines, "**String:** "+strings.Join(location, " · "))
	}
	if query.targetLocale != nil && *query.targetLocale != "" {
		lines = append(lines, "**Language:** "+*query.targetLocale)
	}
	if query.sourceText != nil && *query.sourceText != "" {
		lines = append(lines, "", "**Source**", linearFence(*query.sourceText))
	}
	if queryPageURL != "" {
		lines = append(lines, "", "[Open "+query.identifier+" in Hyperlocalise]("+queryPageURL+")")
	}
	return linearIssueInput{
		Title:       truncateLinearText(query.title, linearIssueTitleMax),
		Description: strings.Join(lines, "\n"),
		Priority:    linearPriorityByQueryPriority[query.priority],
	}
}
