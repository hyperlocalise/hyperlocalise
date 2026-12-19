package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

// seedProjectAccess makes a project owned by "Product" with a teammate in it, a person it is
// shared with directly, a team it is shared with, a localization manager and a vendor. It
// returns the WorkOS user ids by label.
func seedProjectAccess(t *testing.T, scope *testenv.Scope) map[string]string {
	t.Helper()
	ctx := t.Context()
	scope.MustProject(t, "", "Website")
	_, err := scope.Pool.Exec(ctx, `update projects set target_locales='["de","fr"]'::jsonb where id=$1`, scope.ProjectID)
	require.NoError(t, err)
	product := scope.MustTeam(t, "product", "Product", "")
	_, err = scope.Pool.Exec(ctx, `update projects set team_id=$2 where id=$1`, scope.ProjectID, product)
	require.NoError(t, err)
	dach := scope.MustTeam(t, "dach", "DACH", "")
	vendors := scope.MustTeam(t, "vendors", "Vendors", "")
	_, err = scope.Pool.Exec(ctx, `update teams set is_vendor=true where id=$1`, vendors)
	require.NoError(t, err)

	ids := map[string]string{}
	add := func(label, role string) string {
		userID, workosUserID, _ := mustActiveMember(t, scope, uniqueTestEmail(label), role)
		ids[label] = workosUserID
		return userID
	}
	teammate := add("teammate", "developer")
	direct := add("direct", "reviewer")
	german := add("german", "translator")
	add("manager", "localization_manager")
	vendor := add("vendor", "translator")
	add("outsider", "translator")

	for _, membership := range [][2]string{{product, teammate}, {dach, german}, {vendors, vendor}, {dach, vendor}} {
		_, err = scope.Pool.Exec(ctx, `insert into team_memberships (team_id, user_id, role) values ($1, $2, 'member')`, membership[0], membership[1])
		require.NoError(t, err)
	}
	_, err = scope.Pool.Exec(ctx, `
        insert into project_access_grants (organization_id, project_id, user_id, role, locales)
        values ($1, $2, $3, 'reviewer', '{fr}')`, scope.OrganizationID, scope.ProjectID, direct)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(ctx, `
        insert into project_access_grants (organization_id, project_id, team_id, role, locales)
        values ($1, $2, $3, 'translator', '{de}')`, scope.OrganizationID, scope.ProjectID, dach)
	require.NoError(t, err)
	return ids
}

func TestProjectAccessPeople(t *testing.T) {
	api, scope := teamTestAPI(t, "admin")
	ids := seedProjectAccess(t, scope)

	rec := teamRequest(api, scope, http.MethodGet, scope.OrgPath("/projects/"+scope.ProjectID+"/access-people"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		People []projectAccessPerson `json:"people"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))

	byUser := map[string]projectAccessPerson{}
	for _, person := range body.People {
		byUser[person.WorkosUserID] = person
	}
	require.Equal(t, "workspace_role", byUser[scope.WorkOSUserID].Access[0].Kind)
	require.Equal(t, "workspace_role", byUser[ids["manager"]].Access[0].Kind)
	require.Equal(t, "owning_team", byUser[ids["teammate"]].Access[0].Kind)
	require.Equal(t, "Product", *byUser[ids["teammate"]].Access[0].TeamName)
	require.Equal(t, "direct_grant", byUser[ids["direct"]].Access[0].Kind)
	require.Equal(t, []string{"fr"}, byUser[ids["direct"]].Access[0].Locales)
	require.Equal(t, "team_grant", byUser[ids["german"]].Access[0].Kind)
	require.Equal(t, "DACH", *byUser[ids["german"]].Access[0].TeamName)
	require.NotContains(t, byUser, ids["vendor"])
	require.NotContains(t, byUser, ids["outsider"])
	// Org-wide roles come first.
	require.Contains(t, []string{"admin", "localization_manager"}, body.People[0].WorkspaceRole)
}

func TestOwningTeamLocales(t *testing.T) {
	api, scope := teamTestAPI(t, "admin")
	seedProjectAccess(t, scope)
	path := scope.OrgPath("/projects/" + scope.ProjectID + "/owning-team-locales")

	rec := teamRequest(api, scope, http.MethodPut, path, `{"locales":["fr","fr"]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"owningTeamLocales":["fr"]}`, rec.Body.String())

	rec = teamRequest(api, scope, http.MethodGet, scope.OrgPath("/projects/"+scope.ProjectID+"/access-grants"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"owningTeamLocales":["fr"]`)

	rec = teamRequest(api, scope, http.MethodPut, path, `{"locales":["ja"]}`)
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"error":"invalid_owning_team_locales"`)
	require.Contains(t, rec.Body.String(), "The project does not translate into ja")

	rec = teamRequest(api, scope, http.MethodPut, path, `{}`)
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())

	rec = teamRequest(api, scope, http.MethodPut, path, `{"locales":[]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"owningTeamLocales":[]}`, rec.Body.String())
}

func TestOwningTeamLocalesNeedsManager(t *testing.T) {
	api, scope := teamTestAPI(t, "translator")
	seedProjectAccess(t, scope)
	rec := teamRequest(api, scope, http.MethodPut, scope.OrgPath("/projects/"+scope.ProjectID+"/owning-team-locales"), `{"locales":["fr"]}`)
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
	rec = teamRequest(api, scope, http.MethodGet, scope.OrgPath("/projects/"+scope.ProjectID+"/access-people"), "")
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
}

func TestMembersProjectAccess(t *testing.T) {
	api, scope, _ := memberTestAPI(t, "admin")
	ids := seedProjectAccess(t, scope)
	scope.MustProject(t, "project_other_"+scope.Slug[4:12], "Other")

	rec := memberRequest(api, scope, http.MethodGet, scope.OrgPath("/members/project-access"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var counts struct {
		ProjectAccess map[string]memberProjectAccessSummary `json:"projectAccess"`
		TotalProjects int                                   `json:"totalProjects"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &counts))
	require.Equal(t, 2, counts.TotalProjects)
	require.Equal(t, memberProjectAccessSummary{AllProjects: true, ProjectCount: 2}, counts.ProjectAccess[ids["manager"]])
	require.Equal(t, memberProjectAccessSummary{ProjectCount: 1}, counts.ProjectAccess[ids["teammate"]])
	require.Equal(t, memberProjectAccessSummary{ProjectCount: 1}, counts.ProjectAccess[ids["german"]])
	require.Equal(t, memberProjectAccessSummary{ProjectCount: 0}, counts.ProjectAccess[ids["vendor"]])
	require.Equal(t, memberProjectAccessSummary{ProjectCount: 0}, counts.ProjectAccess[ids["outsider"]])

	rec = memberRequest(api, scope, http.MethodGet, scope.OrgPath("/members/"+ids["german"]+"/project-access"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var detail struct {
		AllProjects bool                  `json:"allProjects"`
		Projects    []memberProjectAccess `json:"projects"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &detail))
	require.False(t, detail.AllProjects)
	require.Len(t, detail.Projects, 1)
	require.Equal(t, "Website", detail.Projects[0].ProjectName)
	require.Equal(t, "team_grant", detail.Projects[0].Access[0].Kind)
	require.Equal(t, []string{"de"}, detail.Projects[0].Access[0].Locales)

	rec = memberRequest(api, scope, http.MethodGet, scope.OrgPath("/members/"+ids["manager"]+"/project-access"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"allProjects":true`)

	rec = memberRequest(api, scope, http.MethodGet, scope.OrgPath("/members/user_missing/project-access"), "")
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
}

func TestMembersProjectAccessNeedsManager(t *testing.T) {
	api, scope, _ := memberTestAPI(t, "translator")
	rec := memberRequest(api, scope, http.MethodGet, scope.OrgPath("/members/project-access"), "")
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
	rec = memberRequest(api, scope, http.MethodGet, scope.OrgPath("/members/"+scope.WorkOSUserID+"/project-access"), "")
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
}
