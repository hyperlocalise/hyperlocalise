package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	"github.com/jackc/pgx/v5"
)

type createCommentBody struct {
	Body              string   `json:"body"`
	ParentID          *string  `json:"parentId"`
	MentionedUserIDs  []string `json:"mentionedUserIds"`
	MentionedIssueIDs []string `json:"mentionedIssueIds"`
}

type updateCommentBody struct {
	Body              string   `json:"body"`
	MentionedUserIDs  []string `json:"mentionedUserIds"`
	MentionedIssueIDs []string `json:"mentionedIssueIds"`
}

// issueCommentResponse answers a saved comment under two names. The web app reads issueComment.
// Installed copies of Iris read comment, and without it their agent reports a saved comment as failed.
func issueCommentResponse(comment map[string]any) map[string]any {
	return map[string]any{"issueComment": comment, "comment": comment}
}

func (api *issueSheetAPI) createComment(ctx context.Context, actor issueSheetActor, project issueSheetProject, issueRef string, r *http.Request) (any, int, error) {
	var body createCommentBody
	if err := readIssueSheetBody(r, &body); err != nil {
		return nil, 0, err
	}
	issueID, err := api.resolveIssueID(ctx, actor.organizationID, project.ID, issueRef)
	if err != nil {
		return nil, 0, err
	}

	agentReply := api.planAgentReply(ctx, actor, project.ID, body.Body)
	reply := queries.NewReply{
		Body: body.Body, ParentID: stringFromPtr(body.ParentID),
		MentionedUserIDs: body.MentionedUserIDs, MentionedQueryIDs: body.MentionedIssueIDs,
	}
	if agentReply != nil {
		reply.Also = func(ctx context.Context, tx pgx.Tx, commentID string) error {
			return insertAgentReply(ctx, tx, actor, project.ID, issueID, commentID, agentReply)
		}
	}
	commentID, err := api.rules(r).AddReply(ctx, actor.shared(), project.ID, issueID, reply)
	if err != nil {
		return nil, 0, err
	}
	if agentReply != nil && agentReply.status == agentReplyQueued {
		api.startAgentReply(ctx, actor, agentReply)
	}

	comment, err := api.loadCommentByID(ctx, actor, commentID)
	if err != nil {
		return nil, 0, err
	}
	return issueCommentResponse(comment), 201, nil
}

func (api *issueSheetAPI) updateComment(ctx context.Context, actor issueSheetActor, project issueSheetProject, issueRef, commentID string, r *http.Request) (any, int, error) {
	var body updateCommentBody
	if err := readIssueSheetBody(r, &body); err != nil {
		return nil, 0, err
	}
	issueID, err := api.resolveIssueID(ctx, actor.organizationID, project.ID, issueRef)
	if err != nil {
		return nil, 0, err
	}
	if err := api.rules(r).EditReply(ctx, actor.shared(), project.ID, issueID, commentID, queries.ReplyChange{
		Body: body.Body, MentionedUserIDs: body.MentionedUserIDs, MentionedQueryIDs: body.MentionedIssueIDs,
	}); err != nil {
		return nil, 0, err
	}
	comment, err := api.loadCommentByID(ctx, actor, commentID)
	if err != nil {
		return nil, 0, err
	}
	return issueCommentResponse(comment), 200, nil
}

func (api *issueSheetAPI) deleteComment(ctx context.Context, actor issueSheetActor, project issueSheetProject, issueRef, commentID string) (any, int, error) {
	issueID, err := api.resolveIssueID(ctx, actor.organizationID, project.ID, issueRef)
	if err != nil {
		return nil, 0, err
	}
	if err := api.rules(nil).DeleteReply(ctx, actor.shared(), project.ID, issueID, commentID); err != nil {
		return nil, 0, err
	}
	return nil, 204, nil
}

func (api *issueSheetAPI) loadCommentByID(ctx context.Context, actor issueSheetActor, commentID string) (map[string]any, error) {
	var (
		id, organizationID, projectID, issueID, path, body string
		authorKind                                         string
		parentID, authorUserID                             *string
		depth                                              int
		mentionedUsersRaw, mentionedIssuesRaw              []byte
		createdAt, updatedAt                               time.Time
		firstName, lastName, email, avatarURL              *string
	)
	err := api.pool.QueryRow(ctx, `
        select c.id, c.organization_id, c.project_id, c.issue_id, c.parent_id, c.path, c.depth, c.body,
               c.author_user_id, c.author_kind, c.mentioned_user_ids, c.mentioned_issue_ids, c.created_at, c.updated_at,
               u.first_name, u.last_name, u.email, u.avatar_url
        from issue_sheet_comments c
        left join users u on u.id = c.author_user_id
        where c.id = $1`, commentID).Scan(
		&id, &organizationID, &projectID, &issueID, &parentID, &path, &depth, &body,
		&authorUserID, &authorKind, &mentionedUsersRaw, &mentionedIssuesRaw, &createdAt, &updatedAt,
		&firstName, &lastName, &email, &avatarURL,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	comment := mapCommentRow(actor, id, organizationID, projectID, issueID, parentID, path, depth, body, authorUserID, authorKind, mentionedUsersRaw, mentionedIssuesRaw, createdAt, updatedAt, firstName, lastName, email, avatarURL)
	if err := api.attachAgentReplies(ctx, []map[string]any{comment}); err != nil {
		return nil, err
	}
	return comment, nil
}

func mapCommentRow(
	actor issueSheetActor,
	id, organizationID, projectID, issueID string,
	parentID *string,
	path string,
	depth int,
	body string,
	authorUserID *string,
	authorKind string,
	mentionedUsersRaw, mentionedIssuesRaw []byte,
	createdAt, updatedAt time.Time,
	firstName, lastName, email, avatarURL *string,
) map[string]any {
	var mentionedUsers, mentionedIssues []string
	_ = json.Unmarshal(mentionedUsersRaw, &mentionedUsers)
	_ = json.Unmarshal(mentionedIssuesRaw, &mentionedIssues)
	if mentionedUsers == nil {
		mentionedUsers = []string{}
	}
	if mentionedIssues == nil {
		mentionedIssues = []string{}
	}
	var author any
	authorID := ""
	if authorKind == commentAuthorAgent {
		author = map[string]any{
			"kind":        commentAuthorAgent,
			"userId":      nil,
			"displayName": agentDisplayName,
			"email":       nil,
			"avatarUrl":   nil,
		}
	} else if authorUserID != nil {
		authorID = *authorUserID
		display := strings.TrimSpace(stringFromPtr(firstName) + " " + stringFromPtr(lastName))
		if display == "" {
			display = stringFromPtr(email)
		}
		if display == "" {
			display = "Unknown"
		}
		author = map[string]any{
			"kind":        commentAuthorUser,
			"userId":      authorID,
			"displayName": display,
			"email":       email,
			"avatarUrl":   avatarURL,
		}
	}
	canMutate := actor.shared().CanChangeReply(authorID)
	return map[string]any{
		"id":                id,
		"issueId":           issueID,
		"projectId":         projectID,
		"organizationId":    organizationID,
		"parentId":          parentID,
		"path":              path,
		"depth":             depth,
		"body":              body,
		"author":            author,
		"mentionedUserIds":  mentionedUsers,
		"mentionedIssueIds": mentionedIssues,
		"createdAt":         formatIssueSheetTime(createdAt),
		"updatedAt":         formatIssueSheetTime(updatedAt),
		"canEdit":           canMutate && authorKind != commentAuthorAgent,
		"canDelete":         canMutate,
	}
}
