package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// projectGrantFixture is a project in German and French that belongs to the "Owners" team, and
// the person who asks to share it.
type projectGrantFixture struct {
	api         *teamAPI
	scope       *testenv.Scope
	publisher   *recordingActivityLogPublisher
	owners      string
	translators string
	path        string
}

func newProjectGrantFixture(t *testing.T, role string) projectGrantFixture {
	t.Helper()
	api, scope := teamTestAPI(t, role)
	publisher := &recordingActivityLogPublisher{}
	api.activityLog = publisher
	scope.MustProject(t, "", "Website")
	_, err := scope.Pool.Exec(t.Context(), `update projects set target_locales = '["de","fr"]'::jsonb where id = $1`, scope.ProjectID)
	require.NoError(t, err)
	f := projectGrantFixture{
		api: api, scope: scope, publisher: publisher,
		owners:      scope.MustTeam(t, "owners", "Owners", ""),
		translators: scope.MustTeam(t, "translators", "Translators", ""),
		path:        scope.OrgPath("/projects/" + scope.ProjectID + "/access-grants"),
	}
	mustSetProjectTeam(t, scope, scope.ProjectID, f.owners)
	return f
}

func (f projectGrantFixture) request(method, path, body string) *httptest.ResponseRecorder {
	return teamRequest(f.api, f.scope, method, path, body)
}

// mustPerson adds a workspace member and returns their user id and WorkOS user id.
func (f projectGrantFixture) mustPerson(t *testing.T) (string, string) {
	t.Helper()
	workosUserID := "user_" + uuid.NewString()
	return mustOrgTeammate(t, f.scope, workosUserID, uniqueTestEmail("person"), "translator"), workosUserID
}

func (f projectGrantFixture) mustShare(t *testing.T, body string) projectGrantRecord {
	t.Helper()
	rec := f.request(http.MethodPost, f.path, body)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	return decodeProjectGrant(t, rec)
}

func (f projectGrantFixture) grants(t *testing.T) []projectGrantRecord {
	t.Helper()
	rec := f.request(http.MethodGet, f.path, "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Grants []projectGrantRecord `json:"grants"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.Grants
}

func decodeProjectGrant(t *testing.T, rec *httptest.ResponseRecorder) projectGrantRecord {
	t.Helper()
	var body struct {
		Grant projectGrantRecord `json:"grant"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.Grant
}

func requireRefused(t *testing.T, rec *httptest.ResponseRecorder, status int, code string) {
	t.Helper()
	require.Equal(t, status, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"`+code+`"`)
}

func TestProjectGrantLifecycle(t *testing.T) {
	f := newProjectGrantFixture(t, "admin")
	_, workosUserID := f.mustPerson(t)

	team := f.mustShare(t, `{"teamId":"`+f.translators+`"}`)
	require.Equal(t, "translator", team.Role, "the default role")
	require.Equal(t, []string{}, team.Locales, "no languages means all of them")
	require.Equal(t, "team", team.Principal.Kind)
	require.Equal(t, "Translators", *team.Principal.TeamName)

	person := f.mustShare(t, `{"workosUserId":"`+workosUserID+`","role":"reviewer","locales":["fr"," de ","fr",""]}`)
	require.Equal(t, "reviewer", person.Role)
	require.Equal(t, []string{"de", "fr"}, person.Locales)
	require.Equal(t, "user", person.Principal.Kind)
	require.Equal(t, workosUserID, *person.Principal.WorkosUserID)
	require.Len(t, f.grants(t), 2)

	// The team's page lists the project.
	rec := f.request(http.MethodGet, f.scope.OrgPath("/teams/"+f.translators+"/project-grants"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.JSONEq(t, fmt.Sprintf(`{"projects":[{"grantId":%q,"projectId":%q,"projectName":"Website","role":"translator","locales":[]}]}`,
		team.ID, f.scope.ProjectID), rec.Body.String())

	// A change of the role keeps the languages, and the other way round.
	rec = f.request(http.MethodPatch, f.path+"/"+person.ID, `{"role":"manager"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	updated := decodeProjectGrant(t, rec)
	require.Equal(t, "manager", updated.Role)
	require.Equal(t, []string{"de", "fr"}, updated.Locales)
	rec = f.request(http.MethodPatch, f.path+"/"+person.ID, `{"locales":[]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	updated = decodeProjectGrant(t, rec)
	require.Equal(t, "manager", updated.Role)
	require.Equal(t, []string{}, updated.Locales)

	rec = f.request(http.MethodDelete, f.path+"/"+person.ID, "")
	require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())
	remaining := f.grants(t)
	require.Len(t, remaining, 1)
	require.Equal(t, team.ID, remaining[0].ID)
	requireRefused(t, f.request(http.MethodDelete, f.path+"/"+person.ID, ""), http.StatusNotFound, "project_grant_not_found")

	events := f.publisher.recorded()
	types := make([]string, 0, len(events))
	for _, event := range events {
		types = append(types, event.EventType)
		require.Equal(t, f.scope.ProjectID, event.TargetID)
		payload, err := json.Marshal(event.Payload)
		require.NoError(t, err)
		require.NotContains(t, string(payload), "@", "the activity log holds ids, not emails")
		require.NotContains(t, string(payload), "Translators", "the activity log holds ids, not names")
	}
	require.Equal(t, []string{
		"project_access_granted", "project_access_granted",
		"project_access_updated", "project_access_updated",
		"project_access_revoked",
	}, types)
}

func TestCreateProjectGrantRefusals(t *testing.T) {
	f := newProjectGrantFixture(t, "admin")
	_, workosUserID := f.mustPerson(t)
	vendorID, vendorWorkosUserID := f.mustPerson(t)
	vendors := mustVendorTeam(t, f.scope, vendorID)
	elsewhere := testenv.Seed(t, testenv.Options{Role: "admin"})
	otherTeam := elsewhere.MustTeam(t, "other", "Other", "")

	tooMany := `["` + strings.Repeat(`fr","`, projectGrantMaxLocales) + `fr"]`
	for _, test := range []struct {
		name, body string
		status     int
		code       string
	}{
		{"no one", `{}`, 400, "invalid_project_grant"},
		{"a team and a person", `{"teamId":"` + f.translators + `","workosUserId":"` + workosUserID + `"}`, 400, "invalid_project_grant"},
		{"an unknown field", `{"teamId":"` + f.translators + `","admin":true}`, 400, "invalid_project_grant"},
		{"a broken body", `{`, 400, "invalid_project_grant"},
		{"an unknown role", `{"teamId":"` + f.translators + `","role":"admin"}`, 400, "invalid_project_grant"},
		{"a language the project lacks", `{"teamId":"` + f.translators + `","locales":["fr","ja"]}`, 400, "invalid_project_grant_locale"},
		{"too many languages", `{"teamId":"` + f.translators + `","locales":` + tooMany + `}`, 400, "invalid_project_grant"},
		{"a team id that is no id", `{"teamId":"translators"}`, 404, "team_not_found"},
		{"another workspace's team", `{"teamId":"` + otherTeam + `"}`, 404, "team_not_found"},
		{"a vendor team", `{"teamId":"` + vendors + `"}`, 409, "vendor_team_not_allowed"},
		{"the team that owns the project", `{"teamId":"` + f.owners + `"}`, 409, "owning_team_grant"},
		{"another workspace's person", `{"workosUserId":"` + elsewhere.WorkOSUserID + `"}`, 404, "organization_member_not_found"},
		{"a person in a vendor team", `{"workosUserId":"` + vendorWorkosUserID + `"}`, 409, "vendor_member_not_allowed"},
	} {
		t.Run(test.name, func(t *testing.T) {
			requireRefused(t, f.request(http.MethodPost, f.path, test.body), test.status, test.code)
		})
	}
	require.Empty(t, f.grants(t))
	require.Empty(t, f.publisher.recorded())

	t.Run("a second share with the same team or person", func(t *testing.T) {
		for _, principal := range []string{`"teamId":"` + f.translators + `"`, `"workosUserId":"` + workosUserID + `"`} {
			f.mustShare(t, `{`+principal+`,"role":"reviewer"}`)
			requireRefused(t, f.request(http.MethodPost, f.path, `{`+principal+`,"role":"manager"}`), 409, "project_grant_exists")
		}
		for _, grant := range f.grants(t) {
			require.Equal(t, "reviewer", grant.Role)
		}
	})
}

// A project without a team belongs to the default team.
func TestCreateProjectGrantDefaultTeamOwnsProject(t *testing.T) {
	f := newProjectGrantFixture(t, "admin")
	defaultTeam := f.scope.MustTeam(t, "default", "Default", "")
	_, err := f.scope.Pool.Exec(t.Context(), `update projects set team_id = null where id = $1`, f.scope.ProjectID)
	require.NoError(t, err)

	requireRefused(t, f.request(http.MethodPost, f.path, `{"teamId":"`+defaultTeam+`"}`), 409, "owning_team_grant")
	f.mustShare(t, `{"teamId":"`+f.owners+`"}`)
}

func TestChangeProjectGrantRefusals(t *testing.T) {
	f := newProjectGrantFixture(t, "admin")
	grant := f.mustShare(t, `{"teamId":"`+f.translators+`","role":"reviewer","locales":["fr"]}`)
	f.scope.MustProject(t, "project_other_"+uuid.NewString()[:8], "Other")
	var otherProject string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
        select id from projects where organization_id = $1 and name = 'Other'`, f.scope.OrganizationID).Scan(&otherProject))
	otherPath := f.scope.OrgPath("/projects/" + otherProject + "/access-grants/" + grant.ID)

	for _, test := range []struct {
		name, method, path, body string
		status                   int
		code                     string
	}{
		{"who it is for", http.MethodPatch, f.path + "/" + grant.ID, `{"teamId":"` + f.owners + `"}`, 400, "invalid_project_grant"},
		{"an unknown role", http.MethodPatch, f.path + "/" + grant.ID, `{"role":"owner"}`, 400, "invalid_project_grant"},
		{"a language the project lacks", http.MethodPatch, f.path + "/" + grant.ID, `{"role":"manager","locales":["ja"]}`, 400, "invalid_project_grant_locale"},
		{"a share that does not exist", http.MethodPatch, f.path + "/" + uuid.NewString(), `{"role":"manager"}`, 404, "project_grant_not_found"},
		{"an id that is no id", http.MethodPatch, f.path + "/first", `{"role":"manager"}`, 404, "project_grant_not_found"},
		{"through another project", http.MethodPatch, otherPath, `{"role":"manager"}`, 404, "project_grant_not_found"},
		{"removal through another project", http.MethodDelete, otherPath, "", 404, "project_grant_not_found"},
		{"removal by an id that is no id", http.MethodDelete, f.path + "/first", "", 404, "project_grant_not_found"},
	} {
		t.Run(test.name, func(t *testing.T) {
			requireRefused(t, f.request(test.method, test.path, test.body), test.status, test.code)
		})
	}

	grants := f.grants(t)
	require.Len(t, grants, 1)
	require.Equal(t, "reviewer", grants[0].Role)
	require.Equal(t, []string{"fr"}, grants[0].Locales)
}

// Admins and localization managers share any project, and a team's manager the team's projects.
// Everyone else is told that the project does not exist, on every route.
func TestWhoMayShareProjects(t *testing.T) {
	tests := []struct {
		name, role string
		// ownersRole and translatorsRole are the person's roles in the two teams.
		ownersRole, translatorsRole string
		allowed                     bool
	}{
		{name: "a localization manager", role: "localization_manager", allowed: true},
		{name: "the manager of the owning team", role: "translator", ownersRole: "manager", allowed: true},
		{name: "a member of the owning team", role: "translator", ownersRole: "member"},
		{name: "the manager of a team it is shared with", role: "translator", translatorsRole: "manager"},
		{name: "a developer", role: "developer"},
		{name: "a reviewer", role: "reviewer"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			f := newProjectGrantFixture(t, test.role)
			for team, role := range map[string]string{f.owners: test.ownersRole, f.translators: test.translatorsRole} {
				if role == "" {
					continue
				}
				_, err := f.scope.Pool.Exec(t.Context(), `insert into team_memberships (team_id, user_id, role) values ($1, $2, $3)`, team, f.scope.UserID, role)
				require.NoError(t, err)
			}
			var grantID string
			require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
                insert into project_access_grants (organization_id, project_id, team_id, role, locales)
                values ($1, $2, $3, 'manager', '{}') returning id`, f.scope.OrganizationID, f.scope.ProjectID, f.translators).Scan(&grantID))
			_, workosUserID := f.mustPerson(t)

			for _, request := range []struct {
				method, path, body string
				status             int
			}{
				{http.MethodGet, f.path, "", http.StatusOK},
				{http.MethodPost, f.path, `{"workosUserId":"` + workosUserID + `"}`, http.StatusCreated},
				{http.MethodPatch, f.path + "/" + grantID, `{"role":"translator"}`, http.StatusOK},
				{http.MethodDelete, f.path + "/" + grantID, "", http.StatusNoContent},
			} {
				rec := f.request(request.method, request.path, request.body)
				if test.allowed {
					require.Equal(t, request.status, rec.Code, "%s: %s", request.method, rec.Body.String())
					continue
				}
				requireRefused(t, rec, http.StatusNotFound, "project_not_found")
			}
		})
	}

	t.Run("an admin of another workspace", func(t *testing.T) {
		f, elsewhere := newProjectGrantFixture(t, "admin"), newProjectGrantFixture(t, "admin")
		path := f.scope.OrgPath("/projects/" + elsewhere.scope.ProjectID + "/access-grants")
		requireRefused(t, f.request(http.MethodGet, path, ""), http.StatusNotFound, "project_not_found")
		requireRefused(t, f.request(http.MethodPost, path, `{"teamId":"`+f.translators+`"}`), http.StatusNotFound, "project_not_found")
	})
}

func TestTeamProjectGrantsNeedsTeam(t *testing.T) {
	f := newProjectGrantFixture(t, "translator")
	for _, team := range []string{f.translators, uuid.NewString(), "translators"} {
		rec := f.request(http.MethodGet, f.scope.OrgPath("/teams/"+team+"/project-grants"), "")
		requireRefused(t, rec, http.StatusNotFound, "team_not_found")
	}
}
