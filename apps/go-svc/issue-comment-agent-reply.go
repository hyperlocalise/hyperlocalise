package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	"github.com/hyperlocalise/hyperlocalise/internal/querylog"
	"github.com/jackc/pgx/v5"
)

// The Hyperlocalise agent's replies in a query. A comment that mentions the agent gets one reply
// with the string's context from the project's repositories. go-svc records the reply it owes with
// the comment; the web app searches and posts the answer (issue-agent-reply-service.ts).

const (
	workspaceQueryAgentRepliesFlag = "workspace-query-agent-replies"

	commentAuthorUser  = queries.AuthorUser
	commentAuthorAgent = queries.AuthorAgent
	// agentDisplayName is the product name, so it is not translated.
	agentDisplayName = "Hyperlocalise"

	agentReplyStaleAfter       = 15 * time.Minute
	agentReplyFollowUpTimeout  = 10 * time.Second
	agentReplyQueued           = "queued"
	agentReplyFailed           = "failed"
	agentReplyTimedOut         = "agent_reply_timed_out"
	agentReplyQueueUnavailable = "agent_reply_queue_unavailable"
	agentReplyAICheckFailed    = "ai_features_check_failed"
)

// agentMentionPattern matches the link the comment box writes for the agent. `(` and `)` keep a
// comment that only talks about the address from starting a search.
var agentMentionPattern = regexp.MustCompile(`\]\(mention:agent:hyperlocalise\)`)

func mentionsAgent(body string) bool {
	return agentMentionPattern.MatchString(body)
}

type agentReplyRow struct {
	id      string
	attempt int
	status  string
	code    *string
}

// agentRepliesEnabled reports whether the workspace has the feature. The check asks WorkOS, so
// call it only for a comment that mentions the agent, and outside a transaction.
func (api *issueSheetAPI) agentRepliesEnabled(ctx context.Context, actor issueSheetActor) (bool, error) {
	if localAutumnFeaturesEnabled() {
		return true, nil
	}
	if api.flags == nil {
		return false, nil
	}
	var workosOrganizationID, workosUserID string
	err := api.pool.QueryRow(ctx, `
        select o.workos_organization_id, u.workos_user_id
        from organizations o, users u
        where o.id = $1 and u.id = $2`, actor.organizationID, actor.userID,
	).Scan(&workosOrganizationID, &workosUserID)
	if err != nil {
		return false, fmt.Errorf("read flag identity: %w", err)
	}
	return api.flags.Enabled(ctx, workosOrganizationID, workosUserID, workspaceQueryAgentRepliesFlag)
}

// agentReplyRefusal is why the workspace cannot run the agent now, or "" when it can.
func (api *issueSheetAPI) agentReplyRefusal(ctx context.Context, actor issueSheetActor, projectID string) string {
	if api.checkAIAllowed == nil {
		return ""
	}
	err := api.checkAIAllowed(ctx, actor.organizationID, projectID)
	if err == nil {
		return ""
	}
	var failure *projectError
	if errors.As(err, &failure) {
		return failure.code
	}
	slog.WarnContext(ctx, "agent_reply_ai_check_failed", "organization_id", actor.organizationID, "error", err)
	return agentReplyAICheckFailed
}

// planAgentReply decides whether a new comment gets a reply. It returns nil when the comment does
// not ask for one, or the person or workspace may not. A workspace that may, but has no AI left,
// gets a failed reply, so the person sees why no answer comes.
func (api *issueSheetAPI) planAgentReply(ctx context.Context, actor issueSheetActor, projectID, body string) *agentReplyRow {
	if !mentionsAgent(body) || !authz.HasCapability(actor.role, "ai_actions:run") {
		return nil
	}
	enabled, err := api.agentRepliesEnabled(ctx, actor)
	if err != nil {
		// The comment itself must still be saved.
		slog.WarnContext(ctx, "agent_reply_flag_check_failed", "organization_id", actor.organizationID, "error", err)
		return nil
	}
	if !enabled {
		return nil
	}
	if code := api.agentReplyRefusal(ctx, actor, projectID); code != "" {
		return &agentReplyRow{status: agentReplyFailed, code: &code}
	}
	return &agentReplyRow{status: agentReplyQueued}
}

func insertAgentReply(ctx context.Context, tx pgx.Tx, actor issueSheetActor, projectID, issueID, commentID string, reply *agentReplyRow) error {
	err := tx.QueryRow(ctx, `
        insert into issue_comment_agent_replies (
            organization_id, project_id, issue_id, request_comment_id, requested_by_user_id,
            status, error_code, completed_at
        ) values ($1, $2, $3, $4, $5, $6, $7, case when $6 = 'failed' then now() end)
        returning id, attempt`,
		actor.organizationID, projectID, issueID, commentID, actor.userID, reply.status, reply.code,
	).Scan(&reply.id, &reply.attempt)
	if err != nil {
		return fmt.Errorf("insert agent reply: %w", err)
	}
	return nil
}

// startAgentReply asks the web app to run a committed reply. When the web app says it did not
// start, the reply is marked failed. When the answer was lost the web app may have it, so it is
// left as it is, and reads as failed once it is stale.
func (api *issueSheetAPI) startAgentReply(ctx context.Context, actor issueSheetActor, reply *agentReplyRow) {
	// The reply is committed: a person who leaves the page does not stop it.
	ctx = context.WithoutCancel(ctx)
	callCtx, cancelCall := context.WithTimeout(ctx, agentReplyFollowUpTimeout)
	_, _, err := callWebWorkflow(callCtx, jobWorkflowPath, "issue_agent_reply_start", map[string]any{
		"organizationId": actor.organizationID,
		"userId":         actor.userID,
		"replyId":        reply.id,
		"attempt":        reply.attempt,
	})
	cancelCall()
	if err == nil {
		return
	}
	slog.WarnContext(ctx, "agent_reply_start_failed",
		"organization_id", actor.organizationID, "agent_reply_id", reply.id, "error", err)
	if !workflowNotStarted(err) {
		return
	}
	ctx, cancel := context.WithTimeout(ctx, agentReplyFollowUpTimeout)
	defer cancel()
	if err := pgx.BeginFunc(ctx, api.pool, func(tx pgx.Tx) error {
		var projectID, commentID string
		err := tx.QueryRow(ctx, `
            update issue_comment_agent_replies
            set status = 'failed', error_code = $4, completed_at = now(), updated_at = now()
            where id = $1 and organization_id = $2 and attempt = $3 and status = 'queued'
            returning project_id, request_comment_id::text`,
			reply.id, actor.organizationID, reply.attempt, agentReplyQueueUnavailable).Scan(&projectID, &commentID)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil // it started after all
		}
		if err != nil {
			return err
		}
		log := querylog.Project{OrganizationID: actor.organizationID, ID: projectID, UserID: actor.userID}
		return log.Changed(ctx, tx, querylog.Reply, commentID)
	}); err != nil {
		slog.ErrorContext(ctx, "agent_reply_fail_not_saved",
			"organization_id", actor.organizationID, "agent_reply_id", reply.id, "error", err)
	}
}

// retryAgentReplyHandler runs a failed reply again, for the person who asks now.
func (api *issueSheetAPI) retryAgentReplyHandler(r *http.Request, actor issueSheetActor, project issueSheetProject) (any, int, error) {
	ctx := r.Context()
	if !authz.HasCapability(actor.role, "ai_actions:run") {
		return nil, 0, issueSheetFailure(403, "forbidden", "Not allowed to run AI actions")
	}
	commentID := r.PathValue("commentId")
	if !isLegacyIssueUUID(commentID) {
		return nil, 0, issueSheetFailure(404, "comment_not_found", "Comment not found")
	}
	issueID, err := api.resolveIssueID(ctx, actor.organizationID, project.ID, r.PathValue("issueId"))
	if err != nil {
		return nil, 0, err
	}
	enabled, err := api.agentRepliesEnabled(ctx, actor)
	if err != nil {
		return nil, 0, err
	}
	if !enabled {
		return nil, 0, issueSheetFailure(403, "feature_unavailable", "Agent replies are not available in this workspace")
	}
	if api.checkAIAllowed != nil {
		if err := api.checkAIAllowed(ctx, actor.organizationID, project.ID); err != nil {
			var failure *projectError
			if errors.As(err, &failure) {
				return nil, 0, issueSheetFailure(failure.status, failure.code, failure.message)
			}
			return nil, 0, err
		}
	}

	reply := agentReplyRow{status: agentReplyQueued}
	err = pgx.BeginFunc(ctx, api.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `
            update issue_comment_agent_replies
            set status = 'queued', attempt = attempt + 1, error_code = null, completed_at = null,
                requested_by_user_id = $5, updated_at = now()
            where request_comment_id = $1 and issue_id = $2 and organization_id = $3 and project_id = $4
              and (status = 'failed' or (status in ('queued', 'running') and updated_at < now() - make_interval(secs => $6)))
            returning id, attempt`,
			commentID, issueID, actor.organizationID, project.ID, actor.userID, agentReplyStaleAfter.Seconds(),
		).Scan(&reply.id, &reply.attempt); err != nil {
			return err
		}
		log := querylog.Project{OrganizationID: actor.organizationID, ID: project.ID, UserID: actor.userID}
		return log.Changed(ctx, tx, querylog.Reply, commentID)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, issueSheetFailure(409, "agent_reply_not_failed", "There is no failed reply to run again")
	}
	if err != nil {
		return nil, 0, fmt.Errorf("retry agent reply: %w", err)
	}
	api.startAgentReply(ctx, actor, &reply)
	replies, err := api.loadAgentReplies(ctx, []string{commentID})
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"agentReply": replies[commentID]}, http.StatusAccepted, nil
}

// loadAgentReplies returns the reply each comment asked for, by the asking comment's ID. A reply
// nothing has worked on for agentReplyStaleAfter reads as failed.
func (api *issueSheetAPI) loadAgentReplies(ctx context.Context, commentIDs []string) (map[string]map[string]any, error) {
	out := map[string]map[string]any{}
	if len(commentIDs) == 0 {
		return out, nil
	}
	rows, err := api.pool.Query(ctx, `
        select request_comment_id, status, error_code, reply_comment_id,
               status in ('queued', 'running') and updated_at < now() - make_interval(secs => $2)
        from issue_comment_agent_replies
        where request_comment_id = any($1::uuid[])`, commentIDs, agentReplyStaleAfter.Seconds())
	if err != nil {
		return nil, fmt.Errorf("load agent replies: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var (
			commentID, status  string
			errorCode, replyID *string
			stale              bool
			timedOut           = agentReplyTimedOut
		)
		if err := rows.Scan(&commentID, &status, &errorCode, &replyID, &stale); err != nil {
			return nil, fmt.Errorf("scan agent reply: %w", err)
		}
		if stale {
			status, errorCode = agentReplyFailed, &timedOut
		}
		out[commentID] = map[string]any{
			"status":         status,
			"errorCode":      errorCode,
			"replyCommentId": replyID,
		}
	}
	return out, rows.Err()
}

// attachAgentReplies sets agentReply on the comments that asked the agent.
func (api *issueSheetAPI) attachAgentReplies(ctx context.Context, comments []map[string]any) error {
	ids := make([]string, 0, len(comments))
	for _, comment := range comments {
		ids = append(ids, comment["id"].(string))
	}
	replies, err := api.loadAgentReplies(ctx, ids)
	if err != nil {
		return err
	}
	for _, comment := range comments {
		if reply, ok := replies[comment["id"].(string)]; ok {
			comment["agentReply"] = reply
		}
	}
	return nil
}
