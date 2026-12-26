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

// issueDescriptionMax leaves room for the rest of the issue below the trackers' limits.
const issueDescriptionMax = 10_000

var issuePriorityByQueryPriority = map[string]issuePriority{"P0": issuePriorityUrgent, "P1": issuePriorityHigh, "P2": issuePriorityMedium}

// trackerQueryIssueSQL finds the tracker's issue of the query in alias i: its own, or the one of
// the QA finding it was made from.
func trackerQueryIssueSQL(tracker issueTracker) string {
	return `
        select own.identifier, own.url from (
          select l.identifier, l.url, 0 as position from issue_tracker_links l
          where l.tracker = '` + tracker.slug + `' and l.query_id = i.id
          union all
          select sent.identifier, sent.url, 1
          from translation_qa_findings f
          join lateral (` + trackerFindingIssueSQL(tracker) + `) sent on true
          where f.organization_id = i.organization_id and f.id = ` + trackerQueryFindingIDSQL + `
        ) own
        order by own.position
        limit 1`
}

const trackerQueryFindingIDSQL = `case when i.metadata->'qaFinding'->>'findingId' ~ '^[0-9a-fA-F-]{36}$'
            then (i.metadata->'qaFinding'->>'findingId')::uuid end`

type trackerQuery struct {
	id, identifier, projectName, title, description, priority string
	targetLocale, sourcePath, key, sourceText                 *string
}

// canSendQueriesToTracker: like findings, for people who approve translations and reach the
// project through their workspace, not through a share.
func canSendQueriesToTracker(role string, project issueSheetProject) bool {
	return project.grantScope == nil && authz.HasCapability(role, "reviews:approve")
}

func loadTrackerQueryIssue(ctx context.Context, pool dictionaryPool, tracker issueTracker, queryID string) (*trackerIssue, error) {
	var identifier, issueURL *string
	err := pool.QueryRow(ctx, `
        select own.identifier, own.url from issue_sheet_issues i
        join lateral (`+trackerQueryIssueSQL(tracker)+`) own on true
        where i.id = $1`, queryID).Scan(&identifier, &issueURL)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return trackerIssueReference(identifier, issueURL), err
}

// fileQuery files an open query, or answers with the issue it has.
func (api *pipesAPI) fileQuery(r *http.Request, actor pipesActor, tracker issueTracker, rawProjectID, queryID string, prepare prepareIssueCreator) (any, int, error) {
	ctx := r.Context()
	query, projectID, err := api.loadTrackerQuery(ctx, actor, tracker, rawProjectID, queryID)
	if err != nil {
		return nil, 0, err
	}
	create, err := prepare(ctx)
	if err != nil {
		return nil, 0, err
	}
	existing, err := api.claimQuery(ctx, actor, tracker, projectID, query.id)
	if err != nil {
		return nil, 0, err
	}
	if existing != nil {
		return map[string]any{"issue": existing, "alreadySent": true}, http.StatusOK, nil
	}
	// The tracker may already have made the issue when the person closes the page, so it is still
	// saved.
	ctx = context.WithoutCancel(ctx)
	page := projectPageURL(r.PathValue("organizationSlug"), projectID, "/issue-sheet/"+url.PathEscape(query.identifier))
	created, err := create(ctx, draftQueryIssue(query, page))
	api.settleIssueClaim(ctx, tracker, issueClaimOfQuery, query.id, created)
	if err != nil {
		return nil, 0, err
	}
	slog.InfoContext(ctx, "issue created from a query", "tracker", tracker.slug, "organization_id", actor.organizationID)
	return map[string]any{"issue": created, "alreadySent": false}, http.StatusCreated, nil
}

func (api *pipesAPI) loadTrackerQuery(ctx context.Context, actor pipesActor, tracker issueTracker, rawProjectID, queryID string) (trackerQuery, string, error) {
	unavailable := pipesFailure(http.StatusBadRequest, tracker.slug+"_query_unavailable", "This query isn't open in a project you can access.")
	project, err := (&issueSheetAPI{pool: api.pool}).readableProject(ctx,
		issueSheetActor{userID: actor.userID, organizationID: actor.organizationID, role: actor.role}, rawProjectID)
	var refused *contenteditor.Error
	if errors.As(err, &refused) {
		return trackerQuery{}, "", unavailable
	}
	if err != nil {
		return trackerQuery{}, "", err
	}
	if !canSendQueriesToTracker(actor.role, project) {
		return trackerQuery{}, "", unavailable
	}
	var query trackerQuery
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
		return trackerQuery{}, "", unavailable
	}
	// A priority that is not text is none.
	_ = json.Unmarshal(priority, &query.priority)
	return query, project.ID, err
}

// claimQuery reserves the query, and the finding it was made from, unless one of them has an
// issue. Then it returns that issue.
func (api *pipesAPI) claimQuery(ctx context.Context, actor pipesActor, tracker issueTracker, projectID, queryID string) (*trackerIssue, error) {
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := lockIssueClaims(ctx, tx, tracker, []string{projectID}); err != nil {
		return nil, err
	}
	var identifier, issueURL *string
	err = tx.QueryRow(ctx, `
        select own.identifier, own.url from issue_sheet_issues i
        join lateral (`+trackerQueryIssueSQL(tracker)+`) own on true
        where i.id = $1`, queryID).Scan(&identifier, &issueURL)
	if err == nil {
		if existing := trackerIssueReference(identifier, issueURL); existing != nil {
			return existing, nil
		}
		return nil, pipesFailure(http.StatusConflict, tracker.slug+"_issues_in_progress", "This query is being sent to "+tracker.name+" right now.")
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `
        insert into issue_tracker_links
            (tracker, organization_id, project_id, query_id, finding_id, translation_key_id, target_locale, check_type, created_by_user_id)
        select $3, i.organization_id, i.project_id, i.id, f.id, f.translation_key_id, f.target_locale, f.check_type, $2
        from issue_sheet_issues i
        left join translation_qa_findings f on f.organization_id = i.organization_id and f.id = `+trackerQueryFindingIDSQL+`
        where i.id = $1`, queryID, actor.userID, tracker.slug); err != nil {
		return nil, err
	}
	return nil, tx.Commit(ctx)
}

// draftQueryIssue writes the issue. queryPageURL is empty when the app's address is unknown.
func draftQueryIssue(query trackerQuery, queryPageURL string) issueDraft {
	draft := issueDraft{
		title:    truncateIssueText(query.title, issueTitleMax),
		text:     truncateIssueText(strings.TrimSpace(query.description), issueDescriptionMax),
		fields:   []issueDraftField{{label: "Project", text: query.projectName}},
		priority: issuePriorityByQueryPriority[query.priority],
		linkText: "Open " + query.identifier + " in Hyperlocalise",
		linkURL:  queryPageURL,
	}
	location := []string{}
	for _, part := range []*string{query.sourcePath, query.key} {
		if part != nil && *part != "" {
			location = append(location, *part)
		}
	}
	if len(location) > 0 {
		draft.fields = append(draft.fields, issueDraftField{label: "String", codes: location})
	}
	if query.targetLocale != nil && *query.targetLocale != "" {
		draft.fields = append(draft.fields, issueDraftField{label: "Language", text: *query.targetLocale})
	}
	if query.sourceText != nil && *query.sourceText != "" {
		draft.quotes = append(draft.quotes, issueDraftQuote{label: "Source", text: *query.sourceText})
	}
	return draft
}
