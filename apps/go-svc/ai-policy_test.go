package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/guidelines"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func switchAIOff(t *testing.T, scope *testenv.Scope, level aipolicy.DisabledBy) {
	t.Helper()
	sql := map[aipolicy.DisabledBy]string{
		aipolicy.Workspace: `update organizations set ai_disabled = true where id = $1`,
		aipolicy.Team: `with t as (insert into teams (organization_id, slug, name, ai_disabled) values ($1, 'no-ai', 'No AI', true) returning id)
			update projects set team_id = t.id from t where projects.organization_id = $1`,
		aipolicy.Project: `update projects set ai_disabled = true where organization_id = $1`,
	}[level]
	_, err := scope.Pool.Exec(t.Context(), sql, scope.OrganizationID)
	require.NoError(t, err)
}

func TestSwitchAIOffForWorkspace(t *testing.T) {
	f := newWorkspaceSettingsFixture(t, "admin")
	rec := f.patch(`{"aiDisabled":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"aiDisabled":true`)
	require.Empty(t, f.workos.recorded(), "the name did not change")
	require.Equal(t, map[string]any{"changedFields": []string{"aiDisabled"}, "aiDisabled": true}, f.activity.recorded()[0].Payload)

	// Another change leaves the switch as it is.
	rec = f.patch(`{"name":"Still Off"}`)
	require.Contains(t, rec.Body.String(), `"aiDisabled":true`)
	require.Contains(t, f.patch(`{"aiDisabled":false}`).Body.String(), `"aiDisabled":false`)
	require.Equal(t, http.StatusBadRequest, f.patch(`{"aiDisabled":"yes"}`).Code)

	for _, role := range []string{"localization_manager", "developer", "translator"} {
		require.Equal(t, http.StatusForbidden, newWorkspaceSettingsFixture(t, role).patch(`{"aiDisabled":true}`).Code, role)
	}
}

func TestSwitchAIOffForTeam(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	publisher := &recordingActivityLogPublisher{}
	api := &teamAPI{pool: scope.Pool, membership: scope.Membership("admin"), activityLog: publisher}
	path := scope.OrgPath("/teams/" + scope.MustTeam(t, "legal", "Legal", ""))

	rec := teamRequest(api, scope, http.MethodPatch, path, `{"aiDisabled":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"aiDisabled":true`)
	require.Contains(t, rec.Body.String(), `"name":"Legal"`)
	require.Contains(t, teamRequest(api, scope, http.MethodGet, path, "").Body.String(), `"aiDisabled":true`)
	require.Contains(t, teamRequest(api, scope, http.MethodGet, scope.OrgPath("/teams"), "").Body.String(), `"aiDisabled":true`)
	require.Equal(t, true, publisher.recorded()[0].Payload["aiDisabled"])

	vendor := scope.MustTeam(t, "agency", "Agency", "")
	_, err := scope.Pool.Exec(t.Context(), `update teams set is_vendor = true where id = $1`, vendor)
	require.NoError(t, err)
	rec = teamRequest(api, scope, http.MethodPatch, scope.OrgPath("/teams/"+vendor), `{"aiDisabled":true}`)
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
}

func TestSwitchAIOffForProject(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	publisher := &recordingActivityLogPublisher{}
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin"), activityLog: publisher}
	path := scope.OrgPath("/projects/" + scope.ProjectID + "/content-editor-behavior")
	type state struct {
		AIDisabled   bool    `json:"aiDisabled"`
		AIDisabledBy *string `json:"aiDisabledBy"`
	}
	patch := func(off bool) state {
		t.Helper()
		rec := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"aiDisabled": off})
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Behavior state `json:"contentEditorBehavior"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body.Behavior
	}
	require.Equal(t, state{AIDisabled: true, AIDisabledBy: stringPointer("project")}, patch(true))
	patch(true)
	require.Len(t, publisher.recorded(), 1, "nothing changed the second time")
	require.Equal(t, "project_settings_changed", publisher.recorded()[0].EventType)
	require.Equal(t, true, publisher.recorded()[0].Payload["aiDisabled"])

	detail := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID))
	require.Contains(t, detail.Body.String(), `"aiDisabledBy":"project"`)
	require.Equal(t, state{}, patch(false))

	// A project cannot switch on what its workspace has off.
	switchAIOff(t, scope, aipolicy.Workspace)
	require.Equal(t, state{AIDisabledBy: stringPointer("workspace")}, patch(false))
}

func TestAIOffHoldsAtEveryLevel(t *testing.T) {
	for _, level := range []aipolicy.DisabledBy{aipolicy.Workspace, aipolicy.Team, aipolicy.Project} {
		t.Run(string(level), func(t *testing.T) {
			api, scope := editorCatTestAPI(t, "admin")
			matches := &stubVisualContextMatchPublisher{}
			api.matchPublisher = matches
			switchAIOff(t, scope, level)
			refused := func(path, body string) {
				t.Helper()
				rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, path), body)
				require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
				require.Contains(t, rec.Body.String(), `"error":"ai_disabled"`)
				require.Contains(t, rec.Body.String(), level.Message())
			}
			// Refused before anything asks whether a model is set up.
			refused("/files/detail/cat/recommendation", editorCatRecommendationRequestBody())
			refused("/files/detail/cat/visual-context/screenshots/"+mustReadyVisualContextScreenshot(t, scope)+"/match", `{}`)
			require.Empty(t, matches.messages)

			// Without billing, as in local development, the switch still holds.
			ai := &irisGenerationAPI{pool: scope.Pool}
			status, code, _, ok := ai.ensureAIAllowed(t.Context(), scope.OrganizationID, scope.ProjectID)
			require.False(t, ok)
			require.Equal(t, http.StatusForbidden, status)
			require.Equal(t, aipolicy.CodeDisabled, code)
			_, _, _, ok = ai.ensureAIAllowed(t.Context(), scope.OrganizationID, "")
			require.Equal(t, level != aipolicy.Workspace, ok, "Iris generation belongs to no project")

			var failure *projectError
			projects := &projectAPI{pool: scope.Pool}
			require.True(t, errors.As(projects.ensureJobAIAllowed(t.Context(), scope.OrganizationID, scope.ProjectID, "", nil), &failure))
			require.Equal(t, http.StatusForbidden, failure.status)
			require.Equal(t, aipolicy.CodeDisabled, failure.code)

			checks := &guidelineCheckAPI{knowledge: &knowledgeMemoryAPI{workspace: &workspaceAPI{pool: scope.Pool}}}
			var memoryFailure *knowledgeMemoryError
			err := checks.ensureAISwitchedOn(t.Context(), guidelines.Scope{OrganizationID: scope.OrganizationID, ProjectID: scope.ProjectID})
			require.True(t, errors.As(err, &memoryFailure))
			require.Equal(t, http.StatusForbidden, memoryFailure.status)
		})
	}
}
