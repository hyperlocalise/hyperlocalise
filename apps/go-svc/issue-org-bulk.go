package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"math/rand/v2"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"golang.org/x/sync/errgroup"
)

const (
	issueBulkActionMaxItems    = 100
	issueBulkActionConcurrency = 4
)

type bulkIssueTarget struct {
	IssueID   string `json:"issueId"`
	ProjectID string `json:"projectId"`
}

type bulkIssueActionRequest struct {
	Action         string            `json:"action"`
	Issues         []bulkIssueTarget `json:"issues"`
	AssigneeUserID *string           `json:"assigneeUserId"`
	Status         *string           `json:"status"`
	Priority       *string           `json:"priority"`
	IssueType      *string           `json:"issueType"`
}

func invalidIssueBulkAction() error {
	return issueSheetFailure(400, "invalid_issue_bulk_action", "Invalid issue bulk action")
}

func parseBulkIssueActionRequest(r *http.Request) (bulkIssueActionRequest, error) {
	var body bulkIssueActionRequest
	decoder := json.NewDecoder(r.Body)
	if err := decoder.Decode(&body); err != nil {
		return body, invalidIssueBulkAction()
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		return body, invalidIssueBulkAction()
	}

	switch body.Action {
	case "assign":
		if body.AssigneeUserID == nil || !isLegacyIssueUUID(strings.TrimSpace(*body.AssigneeUserID)) {
			return body, invalidIssueBulkAction()
		}
	case "unassign":
	case "set_status":
		if body.Status == nil {
			return body, invalidIssueBulkAction()
		}
		switch *body.Status {
		case "open", "in_progress", "resolved", "wont_fix":
		default:
			return body, invalidIssueBulkAction()
		}
	case "set_priority":
		if body.Priority == nil {
			return body, invalidIssueBulkAction()
		}
		switch *body.Priority {
		case "P0", "P1", "P2":
		default:
			return body, invalidIssueBulkAction()
		}
	case "set_issue_type":
		if body.IssueType == nil {
			return body, invalidIssueBulkAction()
		}
		switch *body.IssueType {
		case "general_question", "translation_mistake", "context_request", "source_mistake",
			"glossary_violation", "qa_failure":
		default:
			return body, invalidIssueBulkAction()
		}
	default:
		return body, invalidIssueBulkAction()
	}

	if len(body.Issues) == 0 || len(body.Issues) > issueBulkActionMaxItems {
		return body, invalidIssueBulkAction()
	}
	for _, target := range body.Issues {
		if !isLegacyIssueUUID(target.IssueID) {
			return body, invalidIssueBulkAction()
		}
		if target.ProjectID == "" || len(target.ProjectID) > 128 {
			return body, invalidIssueBulkAction()
		}
	}
	return body, nil
}

func dedupeBulkIssueTargets(targets []bulkIssueTarget) []bulkIssueTarget {
	seen := map[string]bool{}
	out := make([]bulkIssueTarget, 0, len(targets))
	for _, t := range targets {
		key := t.ProjectID + ":" + t.IssueID
		if seen[key] {
			continue
		}
		seen[key] = true
		out = append(out, t)
	}
	return out
}

func (api *issueSheetAPI) bulkIssueActionsHandler(r *http.Request, actor issueSheetActor) (any, int, error) {
	if !actor.canMutateIssues() {
		return nil, 0, issueSheetFailure(403, "forbidden", "Forbidden")
	}
	body, err := parseBulkIssueActionRequest(r)
	if err != nil {
		return nil, 0, err
	}
	targets := dedupeBulkIssueTargets(body.Issues)

	results := make([]map[string]any, len(targets))
	var mu sync.Mutex
	var succeeded, unchanged, failed int

	g := new(errgroup.Group)
	g.SetLimit(issueBulkActionConcurrency)
	for i, target := range targets {
		i, target := i, target
		g.Go(func() error {
			outcome, issue, errCode, errMessage := api.applyBulkIssueAction(r.Context(), r, actor, target, body)
			result := map[string]any{
				"issueId":   target.IssueID,
				"projectId": target.ProjectID,
				"outcome":   outcome,
			}
			if issue != nil {
				result["issue"] = issue
			}
			if errCode != "" {
				result["error"] = map[string]any{"code": errCode, "message": errMessage}
			}
			results[i] = result

			mu.Lock()
			switch outcome {
			case "updated":
				succeeded++
			case "unchanged":
				unchanged++
			default:
				failed++
			}
			mu.Unlock()
			return nil
		})
	}
	_ = g.Wait()

	return map[string]any{
		"bulkAction": map[string]any{
			"action":    body.Action,
			"requested": len(targets),
			"succeeded": succeeded,
			"failed":    failed,
			"unchanged": unchanged,
			"results":   results,
		},
	}, 200, nil
}

const bulkIssueActionMaxAttempts = 5

func bulkIssueActionRetryDelay(attempt int) time.Duration {
	base := time.Duration(attempt) * 4 * time.Millisecond
	jitter := time.Duration(rand.IntN(8)) * time.Millisecond
	return base + jitter
}

func isSerializationFailure(err error) bool {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		return pgErr.Code == "40P01" || pgErr.Code == "40001"
	}
	return false
}

const bulkIssueActionGenericFailureMessage = "Issue update failed"

func (api *issueSheetAPI) applyBulkIssueAction(ctx context.Context, r *http.Request, actor issueSheetActor, target bulkIssueTarget, body bulkIssueActionRequest) (outcome string, issue map[string]any, errCode, errMessage string) {
	var retryErr error
	for attempt := 1; attempt <= bulkIssueActionMaxAttempts; attempt++ {
		outcome, issue, errCode, errMessage, retryErr = api.attemptBulkIssueAction(ctx, r, actor, target, body)
		if retryErr == nil {
			return outcome, issue, errCode, errMessage
		}
		if !isSerializationFailure(retryErr) || attempt == bulkIssueActionMaxAttempts {
			logRequestFailure(r, "issue_org_bulk_action_failed", "attempt", retryErr, "issue_id", target.IssueID, "project_id", target.ProjectID)
			return "failed", nil, "issue_update_failed", bulkIssueActionGenericFailureMessage
		}
		time.Sleep(bulkIssueActionRetryDelay(attempt))
	}
	logRequestFailure(r, "issue_org_bulk_action_failed", "attempt", retryErr, "issue_id", target.IssueID, "project_id", target.ProjectID)
	return "failed", nil, "issue_update_failed", bulkIssueActionGenericFailureMessage
}

func (api *issueSheetAPI) attemptBulkIssueAction(ctx context.Context, r *http.Request, actor issueSheetActor, target bulkIssueTarget, body bulkIssueActionRequest) (outcome string, issue map[string]any, errCode, errMessage string, retryErr error) {
	if api.testForceBulkActionError != nil {
		if err := api.testForceBulkActionError(); err != nil {
			return "", nil, "", "", err
		}
	}

	orgWide := actor.canWriteProjectTeam()

	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return "", nil, "", "", err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var before queries.Before
	var targetLocale *string
	var viaTeam bool
	err = tx.QueryRow(ctx, `
        select i.status, i.issue_type, i.title, i.assignee_user_id, i.target_locale, `+formatQaProjectTeamAccessSQL(4, 5, 1)+`
        from issue_sheet_issues i
        join projects p on p.id = i.project_id
        where i.organization_id = $1 and i.project_id = $2 and i.id = $3
        and `+formatProjectReadAccessSQL(4, 5, 1)+`
        for update`,
		actor.organizationID, target.ProjectID, target.IssueID, orgWide, actor.userID,
	).Scan(&before.Status, &before.IssueType, &before.Title, &before.AssigneeUserID, &targetLocale, &viaTeam)
	if errors.Is(err, pgx.ErrNoRows) {
		return "failed", nil, "issue_not_found", "Issue not found", nil
	}
	if err != nil {
		return "", nil, "", "", err
	}

	project := issueSheetProject{ID: target.ProjectID}
	if !viaTeam {
		project.grantScope, err = loadProjectGrantScope(ctx, tx, actor.organizationID, actor.userID, target.ProjectID, actor.role)
		if err != nil {
			return "", nil, "", "", err
		}
		if !project.allowsQueryEdit(targetLocale) {
			return "failed", nil, "forbidden", "Forbidden", nil
		}
	}

	changed, err := applyBulkChange(ctx, tx, actor, target, before, body)
	var failure *issueSheetError
	if errors.As(err, &failure) {
		return "failed", nil, failure.Code, failure.Message, nil
	}
	if err != nil {
		return "", nil, "", "", err
	}

	if err := tx.Commit(ctx); err != nil {
		return "", nil, "", "", err
	}
	if api.testAfterBulkCommit != nil {
		api.testAfterBulkCommit()
	}

	api.rules(r).TellOfChange(ctx, actor.shared(), target.ProjectID, target.IssueID, before, body.change())

	issueMap, err := api.loadIssue(ctx, actor, project, target.IssueID)
	if err != nil {
		logRequestFailure(r, "issue_org_bulk_action_failed", "load_issue_after_commit", err)
		issueMap = nil
	}
	if changed {
		return "updated", issueMap, "", "", nil
	}
	return "unchanged", issueMap, "", "", nil
}

// change is the edit that an action makes to each query. A priority is a column value, not a field.
func (body bulkIssueActionRequest) change() queries.Change {
	switch body.Action {
	case "assign":
		return queries.Change{AssigneeUserID: queries.Nullable{Present: true, Value: body.AssigneeUserID}}
	case "unassign":
		return queries.Change{AssigneeUserID: queries.Nullable{Present: true}}
	case "set_status":
		return queries.Change{Status: body.Status}
	case "set_issue_type":
		return queries.Change{IssueType: body.IssueType}
	default:
		return queries.Change{}
	}
}

// applyBulkChange makes the change to a query that the caller holds, and reports whether it did
// anything: a query that already is as asked keeps its update time.
func applyBulkChange(ctx context.Context, tx pgx.Tx, actor issueSheetActor, target bulkIssueTarget, before queries.Before, body bulkIssueActionRequest) (bool, error) {
	if body.Action == "set_priority" {
		return queries.SetPriority(ctx, tx, actor.shared(), target.ProjectID, target.IssueID, *body.Priority)
	}
	if body.Action == "assign" {
		if err := queries.RequireAssignable(ctx, tx, actor.organizationID, target.ProjectID, *body.AssigneeUserID); err != nil {
			return false, err
		}
	}
	change := body.change()
	if !change.Alters(before) {
		return false, nil
	}
	return true, queries.WriteChange(ctx, tx, actor.shared(), target.ProjectID, target.IssueID, before, change)
}
