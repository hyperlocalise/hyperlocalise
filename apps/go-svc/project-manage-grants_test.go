package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// sharedProjectAPI is a native project in French and German that belongs to a team the person is
// not in. An empty grantRole leaves it unshared.
func sharedProjectAPI(t *testing.T, workspaceRole, grantRole string, locales []string) (*projectAPI, *testenv.Scope) {
	t.Helper()
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: workspaceRole, WithProject: true})
	_, err := scope.Pool.Exec(t.Context(), `
        update projects set name = 'Shared', source_locale = 'en-US', target_locales = '["fr-FR","de-DE"]' where id = $1`,
		scope.ProjectID)
	require.NoError(t, err)
	mustSetProjectTeam(t, scope, scope.ProjectID, scope.MustTeam(t, "owners", "Owners", ""))
	if grantRole != "" {
		_, err := scope.Pool.Exec(t.Context(), `
            insert into project_access_grants (organization_id, project_id, user_id, role, locales)
            values ($1, $2, $3, $4, $5)`, scope.OrganizationID, scope.ProjectID, scope.UserID, grantRole, locales)
		require.NoError(t, err)
	}
	return &projectAPI{pool: scope.Pool, membership: scope.Membership(workspaceRole)}, scope
}

func projectBranchCount(t *testing.T, scope *testenv.Scope, name string) int {
	t.Helper()
	var total int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select count(*)::int from project_branches where project_id = $1 and name = $2`, scope.ProjectID, name).Scan(&total))
	return total
}

func branchesCanManage(t *testing.T, rec *httptest.ResponseRecorder) bool {
	t.Helper()
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		CanManage bool `json:"canManage"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.CanManage
}

func TestManagerGrantChangesProjectSettings(t *testing.T) {
	api, scope := sharedProjectAPI(t, "developer", "manager", []string{})
	project := scope.OrgPath("/projects/" + scope.ProjectID)

	rec := projectMutationRequest(api, scope, http.MethodPatch, project, map[string]any{"name": "Renamed", "description": "Trips"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	// Languages take the path that locks the row.
	rec = projectMutationRequest(api, scope, http.MethodPatch, project, map[string]any{"targetLocales": []string{"fr-FR", "de-DE", "es-ES"}})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body projectResponseBody
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "Renamed", body.Project.Name)
	require.Equal(t, "Trips", body.Project.Description)
	require.ElementsMatch(t, []string{"fr-FR", "de-DE", "es-ES"}, body.Project.TargetLocales)

	// The settings page reads the editor settings, which stay with admins and localization managers.
	rec = projectMutationRequest(api, scope, http.MethodGet, project+"/content-editor-behavior", nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var behavior struct {
		ContentEditorBehavior map[string]any `json:"contentEditorBehavior"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &behavior))
	for _, flag := range []string{"canManage", "canEditSourceText", "canEditKeyDetails", "canFindReplace"} {
		require.Equal(t, false, behavior.ContentEditorBehavior[flag], flag)
	}
}

func TestManagerGrantThroughTeamChangesProjectSettings(t *testing.T) {
	api, scope := sharedProjectAPI(t, "developer", "", nil)
	teamID := scope.MustTeam(t, "guests", "Guests", "member")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_access_grants (organization_id, project_id, team_id, role, locales)
        values ($1, $2, $3, 'manager', '{}')`, scope.OrganizationID, scope.ProjectID, teamID)
	require.NoError(t, err)

	rec := projectMutationRequest(api, scope, http.MethodPatch, scope.OrgPath("/projects/"+scope.ProjectID), map[string]any{"name": "Renamed"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}

// A Manager grant changes a project where it is: it does not hand it to another team or delete it.
func TestManagerGrantKeepsProjectWithItsTeam(t *testing.T) {
	api, scope := sharedProjectAPI(t, "developer", "manager", []string{})
	project := scope.OrgPath("/projects/" + scope.ProjectID)
	ownTeam := scope.MustTeam(t, "guests", "Guests", "manager")
	var before string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select team_id::text from projects where id = $1`, scope.ProjectID).Scan(&before))

	rec := projectMutationRequest(api, scope, http.MethodPatch, project, map[string]any{"name": "Taken", "teamId": ownTeam})
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "project_grant_forbidden")
	rec = projectMutationRequest(api, scope, http.MethodDelete, project, map[string]any{"confirmName": "Shared"})
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())

	var name, after string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select name, team_id::text from projects where id = $1`, scope.ProjectID).Scan(&name, &after))
	require.Equal(t, "Shared", name)
	require.Equal(t, before, after)
}

func TestManagerGrantManagesBranches(t *testing.T) {
	api, scope := sharedProjectAPI(t, "developer", "manager", []string{})
	branches := scope.OrgPath("/projects/" + scope.ProjectID + "/branches")

	require.True(t, branchesCanManage(t, projectMutationRequest(api, scope, http.MethodGet, branches, nil)))
	for _, step := range []struct {
		method, path string
		body         map[string]any
		status       int
	}{
		{http.MethodPost, "", map[string]any{"name": "spring"}, http.StatusCreated},
		{http.MethodPatch, "/spring", map[string]any{"title": "Spring"}, http.StatusOK},
		{http.MethodPost, "/spring/sync", map[string]any{"strategy": "use_base"}, http.StatusOK},
		{http.MethodGet, "/spring/merge", nil, http.StatusOK},
		{http.MethodPost, "/spring/merge", map[string]any{"strategy": "use_branch", "deleteAfter": false}, http.StatusOK},
		{http.MethodPost, "", map[string]any{"name": "summer"}, http.StatusCreated},
		{http.MethodDelete, "/summer", nil, http.StatusNoContent},
	} {
		var body any
		if step.body != nil {
			body = step.body
		}
		rec := projectMutationRequest(api, scope, step.method, branches+step.path, body)
		require.Equal(t, step.status, rec.Code, "%s %s: %s", step.method, step.path, rec.Body.String())
	}
	require.Zero(t, projectBranchCount(t, scope, "summer"))
}

func TestGrantBelowFullManagerChangesNoSettingsOrBranches(t *testing.T) {
	for _, tc := range []struct {
		name, workspaceRole, grantRole string
		locales                        []string
		status                         int
		code                           string
	}{
		{"viewer", "developer", "viewer", []string{}, http.StatusForbidden, "project_grant_forbidden"},
		{"reviewer", "developer", "reviewer", []string{}, http.StatusForbidden, "project_grant_forbidden"},
		{"manager of one language", "developer", "manager", []string{"fr-FR"}, http.StatusForbidden, "project_grant_forbidden"},
		{"manager with a role that manages no projects", "translator", "manager", []string{}, http.StatusForbidden, "forbidden"},
		{"not shared", "developer", "", nil, http.StatusNotFound, "not_found"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			api, scope := sharedProjectAPI(t, tc.workspaceRole, tc.grantRole, tc.locales)
			project := scope.OrgPath("/projects/" + scope.ProjectID)
			_, err := scope.Pool.Exec(t.Context(), `
                insert into project_branches (organization_id, project_id, name) values ($1, $2, 'spring')`,
				scope.OrganizationID, scope.ProjectID)
			require.NoError(t, err)

			for _, call := range []struct {
				method, path string
				body         any
			}{
				{http.MethodPatch, "", map[string]any{"name": "Changed"}},
				{http.MethodPatch, "", map[string]any{"targetLocales": []string{"fr-FR"}}},
				{http.MethodPost, "/branches", map[string]any{"name": "summer"}},
				{http.MethodPatch, "/branches/spring", map[string]any{"title": "Changed"}},
				{http.MethodPost, "/branches/spring/sync", map[string]any{"strategy": "use_base"}},
				{http.MethodPost, "/branches/spring/merge", map[string]any{"strategy": "use_branch"}},
				{http.MethodDelete, "/branches/spring", nil},
			} {
				rec := projectMutationRequest(api, scope, call.method, project+call.path, call.body)
				require.Equal(t, tc.status, rec.Code, "%s %s: %s", call.method, call.path, rec.Body.String())
				require.Contains(t, rec.Body.String(), tc.code, "%s %s", call.method, call.path)
			}
			// A merge preview shows strings of every language.
			rec := projectMutationRequest(api, scope, http.MethodGet, project+"/branches/spring/merge", nil)
			require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())

			list := projectMutationRequest(api, scope, http.MethodGet, project+"/branches", nil)
			if tc.grantRole == "" {
				require.Equal(t, http.StatusNotFound, list.Code, list.Body.String())
			} else {
				require.False(t, branchesCanManage(t, list))
			}

			var name string
			var locales []string
			require.NoError(t, scope.Pool.QueryRow(t.Context(), `
                select name, array(select jsonb_array_elements_text(target_locales)) from projects where id = $1`,
				scope.ProjectID).Scan(&name, &locales))
			require.Equal(t, "Shared", name)
			require.Equal(t, []string{"fr-FR", "de-DE"}, locales)
			require.Equal(t, 1, projectBranchCount(t, scope, "spring"))
			require.Zero(t, projectBranchCount(t, scope, "summer"))
		})
	}
}

// Limiting the owning team to some languages leaves its management of the project alone.
func TestLimitedOwningTeamStillManagesProject(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "developer", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("developer")}
	mustSetProjectTeam(t, scope, scope.ProjectID, scope.MustTeam(t, "owners", "Owners", "member"))
	_, err := scope.Pool.Exec(t.Context(), `update projects set owning_team_locales = '{fr-FR}' where id = $1`, scope.ProjectID)
	require.NoError(t, err)
	project := scope.OrgPath("/projects/" + scope.ProjectID)

	rec := projectMutationRequest(api, scope, http.MethodPatch, project, map[string]any{"name": "Renamed"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	rec = projectMutationRequest(api, scope, http.MethodPost, project+"/branches", map[string]any{"name": "spring"})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.True(t, branchesCanManage(t, projectMutationRequest(api, scope, http.MethodGet, project+"/branches", nil)))
}
