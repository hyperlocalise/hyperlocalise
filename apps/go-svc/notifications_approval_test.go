package main

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type approvalNotificationView struct {
	ID        string `json:"id"`
	ProjectID string `json:"projectId"`
	Approval  *struct {
		Status string `json:"status"`
	} `json:"approval"`
}

func mustApprovalNotification(t *testing.T, scope *testenv.Scope, interactionID string) string {
	t.Helper()
	// The shared seed sets a deadline in the past.
	_, err := scope.Pool.Exec(t.Context(), `update visual_workflow_approval_requests set expires_at = $1 where interaction_id = $2`,
		time.Now().Add(time.Hour), interactionID)
	require.NoError(t, err)
	var id string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        insert into issue_notifications (organization_id, recipient_user_id, approval_request_id, type, dedupe_key, payload)
        select organization_id, $1, id, 'approval_requested', 'approval:' || id::text, '{"issueTitle":"Publish"}'::jsonb
        from visual_workflow_approval_requests where interaction_id = $2
        returning id`, scope.UserID, interactionID).Scan(&id))
	return id
}

func listApprovalNotifications(t *testing.T, api *notificationsAPI, scope *testenv.Scope) []approvalNotificationView {
	t.Helper()
	rec := notificationsServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/notifications"), ""))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Notifications []approvalNotificationView `json:"notifications"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.Notifications
}

func TestNotificationsApprovalIsForItsReviewer(t *testing.T) {
	// An admin may read every project, and still sees only the approvals they are asked for.
	api, scope := notificationsTestAPI(t, "admin")
	reviewers := scope.MustTeam(t, "reviewers", "Reviewers", "member")
	outsiders := scope.MustTeam(t, "outsiders", "Outsiders", "")
	mineID := mustApprovalNotification(t, scope, mustWorkflowApprovalConversation(t, scope, "user", scope.WorkOSUserID))
	teamID := mustApprovalNotification(t, scope, mustWorkflowApprovalConversation(t, scope, "team", reviewers))
	mustApprovalNotification(t, scope, mustWorkflowApprovalConversation(t, scope, "team", outsiders))

	listed := listApprovalNotifications(t, api, scope)
	require.Len(t, listed, 2)
	byID := map[string]approvalNotificationView{}
	for _, notification := range listed {
		byID[notification.ID] = notification
	}
	require.Contains(t, byID, teamID)
	require.Empty(t, byID[mineID].ProjectID)
	require.Equal(t, "pending", byID[mineID].Approval.Status)

	rec := notificationsServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/notifications/")+mineID, ""))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	// Someone who leaves the reviewing team is no longer asked.
	_, err := scope.Pool.Exec(t.Context(), `delete from team_memberships where team_id = $1`, reviewers)
	require.NoError(t, err)
	require.Len(t, listApprovalNotifications(t, api, scope), 1)
}

func TestNotificationsApprovalSaysWhatBecameOfIt(t *testing.T) {
	api, scope := notificationsTestAPI(t, "translator")
	conversation := mustWorkflowApprovalConversation(t, scope, "user", scope.UserID)
	mustApprovalNotification(t, scope, conversation)
	set := func(column string, value any) {
		_, err := scope.Pool.Exec(t.Context(), `update visual_workflow_approval_requests set `+column+` = $1 where interaction_id = $2`, value, conversation)
		require.NoError(t, err)
	}
	set("expires_at", time.Now().Add(-time.Minute))
	require.Equal(t, "timed_out", listApprovalNotifications(t, api, scope)[0].Approval.Status)
	set("status", "approved")
	require.Equal(t, "approved", listApprovalNotifications(t, api, scope)[0].Approval.Status)
}
