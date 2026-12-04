package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestTeamChangesPublishActivity(t *testing.T) {
	api, scope := teamTestAPI(t, "admin")
	publisher := &recordingActivityLogPublisher{}
	api.activityLog = publisher
	teammateID := mustOrgTeammate(t, scope, "user_team_activity", "team-activity@example.com", "translator")

	created := teamRequest(api, scope, http.MethodPost, scope.OrgPath("/teams"), `{"name":"Platform"}`)
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())
	var body struct {
		Team teamRecord `json:"team"`
	}
	require.NoError(t, json.Unmarshal(created.Body.Bytes(), &body))
	teamPath := scope.OrgPath("/teams/" + body.Team.ID)

	renamed := teamRequest(api, scope, http.MethodPatch, teamPath, `{"name":"Platform EU"}`)
	require.Equal(t, http.StatusOK, renamed.Code, renamed.Body.String())

	added := teamRequest(api, scope, http.MethodPost, teamPath+"/members", `{"workosUserId":"user_team_activity"}`)
	require.Equal(t, http.StatusCreated, added.Code, added.Body.String())

	removed := teamRequest(api, scope, http.MethodDelete, teamPath+"/members/user_team_activity", "")
	require.Equal(t, http.StatusNoContent, removed.Code, removed.Body.String())
	// Removing someone who is no longer in the team changes nothing, so it records nothing.
	again := teamRequest(api, scope, http.MethodDelete, teamPath+"/members/user_team_activity", "")
	require.Equal(t, http.StatusNoContent, again.Code, again.Body.String())

	deleted := teamRequest(api, scope, http.MethodDelete, teamPath, "")
	require.Equal(t, http.StatusNoContent, deleted.Code, deleted.Body.String())

	events := publisher.recorded()
	require.Len(t, events, 5)
	for _, event := range events {
		require.Equal(t, "team", event.TargetKind)
		require.Equal(t, body.Team.ID, event.TargetID)
		require.Equal(t, body.Team.ID, event.Payload["teamId"])
	}
	require.Equal(t, "team_created", events[0].EventType)
	require.Equal(t, "Platform", events[0].Payload["name"])
	require.Equal(t, "team_updated", events[1].EventType)
	require.Equal(t, []string{"name"}, events[1].Payload["changedFields"])
	require.Equal(t, "team_member_added", events[2].EventType)
	require.Equal(t, teammateID, events[2].Payload["memberUserId"])
	require.NotContains(t, events[2].Payload, "email")
	require.Equal(t, "team_member_removed", events[3].EventType)
	require.Equal(t, teammateID, events[3].Payload["memberUserId"])
	require.Equal(t, "team_deleted", events[4].EventType)
	require.Equal(t, "Platform EU", events[4].Payload["name"])
}
