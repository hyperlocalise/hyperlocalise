package main

import (
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestProjectBranchChangesPublishActivity(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	publisher := &recordingActivityLogPublisher{}
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin"), activityLog: publisher}
	branches := scope.OrgPath("/projects/" + scope.ProjectID + "/branches")

	created := projectMutationRequest(api, scope, http.MethodPost, branches, map[string]any{
		"name": "feature-activity", "baseBranchName": "main",
	})
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())

	renamed := projectMutationRequest(api, scope, http.MethodPatch, branches+"/feature-activity", map[string]any{
		"title": "Activity",
	})
	require.Equal(t, http.StatusOK, renamed.Code, renamed.Body.String())

	synced := projectMutationRequest(api, scope, http.MethodPost, branches+"/feature-activity/sync", map[string]any{
		"strategy": "use_base",
	})
	require.Equal(t, http.StatusOK, synced.Code, synced.Body.String())

	merged := projectMutationRequest(api, scope, http.MethodPost, branches+"/feature-activity/merge", map[string]any{
		"strategy": "use_branch",
	})
	require.Equal(t, http.StatusOK, merged.Code, merged.Body.String())

	// A merged branch is no longer active, so a second branch shows deletion.
	scratch := projectMutationRequest(api, scope, http.MethodPost, branches, map[string]any{
		"name": "feature-activity-scratch", "baseBranchName": "main", "clone": false,
	})
	require.Equal(t, http.StatusCreated, scratch.Code, scratch.Body.String())
	deleted := projectMutationRequest(api, scope, http.MethodDelete, branches+"/feature-activity-scratch", nil)
	require.Equal(t, http.StatusNoContent, deleted.Code, deleted.Body.String())

	events := publisher.recorded()
	require.Len(t, events, 6)
	require.Equal(t, "project_branch_created", events[4].EventType)
	require.Equal(t, "feature-activity-scratch", events[4].Payload["branchName"])
	require.Equal(t, "project_branch_deleted", events[5].EventType)
	require.Equal(t, "feature-activity-scratch", events[5].Payload["branchName"])
	events = events[:4]
	want := []string{
		"project_branch_created",
		"project_branch_updated",
		"project_branch_synced",
		"project_branch_merged",
	}
	for i, event := range events {
		require.Equal(t, want[i], event.EventType)
		require.Equal(t, "project", event.TargetKind)
		require.Equal(t, scope.ProjectID, event.TargetID)
		require.Equal(t, "feature-activity", event.Payload["branchName"])
		require.Equal(t, scope.ProjectID, event.Payload["projectId"])
	}
	require.Equal(t, []string{"title"}, events[1].Payload["changedFields"])
}
