package main

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

const (
	askAgentBody      = "[@Hyperlocalise](mention:agent:hyperlocalise) where does Basket show?"
	agentReplyStarted = `{"result":{"started":true}}`
)

type stubAgentReplyFlag struct{ enabled bool }

func (f stubAgentReplyFlag) Enabled(_ context.Context, _, _, slug string) (bool, error) {
	return f.enabled && slug == workspaceQueryAgentRepliesFlag, nil
}

type agentReplyComment struct {
	ID     string `json:"id"`
	Author struct {
		Kind        string  `json:"kind"`
		UserID      *string `json:"userId"`
		DisplayName string  `json:"displayName"`
	} `json:"author"`
	CanEdit    bool `json:"canEdit"`
	CanDelete  bool `json:"canDelete"`
	AgentReply *struct {
		Status         string  `json:"status"`
		ErrorCode      *string `json:"errorCode"`
		ReplyCommentID *string `json:"replyCommentId"`
	} `json:"agentReply"`
}

func agentReplyTestAPI(t *testing.T, role string, answer automationWebAnswer) (*issueSheetAPI, *testenv.Scope, *automationWebApp, string) {
	t.Helper()
	api, scope := issueSheetTestAPIRole(t, true, role)
	api.flags = stubAgentReplyFlag{enabled: true}
	mustSetProjectTeam(t, scope, scope.ProjectID, scope.MustTeam(t, "default", "Default", "member"))
	web := newAutomationWebApp(t, map[string]automationWebAnswer{"issue_agent_reply_start": answer})
	_, identifier := mustOrgIssueFull(t, scope, scope.ProjectID, 1, "Basket", "open", "", nil)
	return api, scope, web, identifier
}

func postIssueComment(t *testing.T, api *issueSheetAPI, scope *testenv.Scope, identifier, body string) agentReplyComment {
	t.Helper()
	req := issueSheetAuthedRequest(http.MethodPost, issueSheetPath(scope, identifier+"/comments"),
		bulkActionBody(t, map[string]any{"body": body}))
	rec := issueSheetServe(api, scope.WorkOSUserID, req)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var created struct {
		IssueComment agentReplyComment `json:"issueComment"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &created))
	return created.IssueComment
}

func retryAgentReply(t *testing.T, api *issueSheetAPI, scope *testenv.Scope, identifier, commentID string) int {
	t.Helper()
	path := issueSheetPath(scope, identifier+"/comments/"+commentID+"/agent-reply/retry")
	return issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodPost, path, "")).Code
}

func TestIssueCommentMentioningAgentStartsOneReply(t *testing.T) {
	api, scope, web, identifier := agentReplyTestAPI(t, "translator", automationWebAnswer{200, agentReplyStarted})

	comment := postIssueComment(t, api, scope, identifier, askAgentBody)
	require.NotNil(t, comment.AgentReply)
	require.Equal(t, "queued", comment.AgentReply.Status)
	require.Equal(t, []string{"issue_agent_reply_start"}, web.actions())
	payload := web.calls[0]["payload"].(map[string]any)
	require.InDelta(t, 1, payload["attempt"], 0)
	require.NotEmpty(t, payload["replyId"])

	// A reply that is still being written cannot be started a second time.
	require.Equal(t, http.StatusConflict, retryAgentReply(t, api, scope, identifier, comment.ID))
	require.Len(t, web.calls, 1)
}

func TestIssueCommentWithoutAgentReply(t *testing.T) {
	cases := map[string]struct {
		role, body string
		flag       bool
	}{
		"no mention":              {"admin", "Where does Basket show?", true},
		"address without a link":  {"admin", "Use mention:agent:hyperlocalise to ask", true},
		"flag off":                {"admin", askAgentBody, false},
		"role without AI actions": {"member", askAgentBody, true},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			api, scope, web, identifier := agentReplyTestAPI(t, tc.role, automationWebAnswer{200, agentReplyStarted})
			api.flags = stubAgentReplyFlag{enabled: tc.flag}
			require.Nil(t, postIssueComment(t, api, scope, identifier, tc.body).AgentReply)
			require.Empty(t, web.calls)
		})
	}
}

func TestIssueCommentAgentReplyRefusedByPlan(t *testing.T) {
	api, scope, web, identifier := agentReplyTestAPI(t, "admin", automationWebAnswer{200, agentReplyStarted})
	api.checkAIAllowed = func(context.Context, string, string) error {
		return projectFailure(http.StatusPaymentRequired, "ai_credit_exhausted", "No credits left")
	}
	comment := postIssueComment(t, api, scope, identifier, askAgentBody)
	require.Equal(t, "failed", comment.AgentReply.Status)
	require.Equal(t, "ai_credit_exhausted", *comment.AgentReply.ErrorCode)
	require.Empty(t, web.calls)
	require.Equal(t, http.StatusPaymentRequired, retryAgentReply(t, api, scope, identifier, comment.ID))
}

func TestIssueCommentAgentReplyFailsAndRetries(t *testing.T) {
	api, scope, web, identifier := agentReplyTestAPI(t, "admin",
		automationWebAnswer{503, `{"error":"workflow_queue_unavailable"}`})
	comment := postIssueComment(t, api, scope, identifier, askAgentBody)
	require.Equal(t, "failed", comment.AgentReply.Status)
	require.Equal(t, agentReplyQueueUnavailable, *comment.AgentReply.ErrorCode)

	web.answers["issue_agent_reply_start"] = automationWebAnswer{200, agentReplyStarted}
	require.Equal(t, http.StatusAccepted, retryAgentReply(t, api, scope, identifier, comment.ID))
	require.InDelta(t, 2, web.calls[1]["payload"].(map[string]any)["attempt"], 0)
}

func TestIssueFeedShowsAgentReplyAndStaleRun(t *testing.T) {
	api, scope, _, identifier := agentReplyTestAPI(t, "admin", automationWebAnswer{200, agentReplyStarted})
	asked := postIssueComment(t, api, scope, identifier, askAgentBody)

	var replyID string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        insert into issue_sheet_comments (organization_id, project_id, issue_id, parent_id, path, depth, author_kind, body)
        select organization_id, project_id, issue_id, id, path || '.reply', 1, 'agent', 'It is the cart.'
        from issue_sheet_comments where id = $1 returning id`, asked.ID).Scan(&replyID))
	_, err := scope.Pool.Exec(t.Context(),
		`update issue_comment_agent_replies set updated_at = now() - interval '1 hour' where request_comment_id = $1`, asked.ID)
	require.NoError(t, err)

	rec := issueSheetServe(api, scope.WorkOSUserID,
		issueSheetAuthedRequest(http.MethodGet, issueSheetPath(scope, identifier+"/feed?mode=comments"), ""))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var feed struct {
		Items []struct {
			Root    agentReplyComment   `json:"root"`
			Replies []agentReplyComment `json:"replies"`
		} `json:"items"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &feed))
	require.Len(t, feed.Items, 1)
	require.Equal(t, "user", feed.Items[0].Root.Author.Kind)
	require.Equal(t, "failed", feed.Items[0].Root.AgentReply.Status)
	require.Equal(t, agentReplyTimedOut, *feed.Items[0].Root.AgentReply.ErrorCode)

	require.Len(t, feed.Items[0].Replies, 1)
	reply := feed.Items[0].Replies[0]
	require.Equal(t, commentAuthorAgent, reply.Author.Kind)
	require.Equal(t, agentDisplayName, reply.Author.DisplayName)
	require.Nil(t, reply.Author.UserID)
	require.False(t, reply.CanEdit)
	require.True(t, reply.CanDelete)

	edit := issueSheetAuthedRequest(http.MethodPatch, issueSheetPath(scope, identifier+"/comments/"+replyID),
		bulkActionBody(t, map[string]any{"body": "Changed"}))
	require.Equal(t, http.StatusForbidden, issueSheetServe(api, scope.WorkOSUserID, edit).Code)

	// A stale reply can be run again.
	require.Equal(t, http.StatusAccepted, retryAgentReply(t, api, scope, identifier, asked.ID))
}

func TestNotificationFromAgent(t *testing.T) {
	require.True(t, notificationFromAgent([]byte(`{"issueTitle":"x","actorKind":"agent"}`)))
	require.False(t, notificationFromAgent([]byte(`{"issueTitle":"x"}`)))
}
