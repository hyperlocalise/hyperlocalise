package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestQaReportSessionAndOrigin(t *testing.T) {
	for _, tc := range []struct {
		name, method, path, cookie, origin, site string
		status                                   int
	}{
		{name: "missing cookie", method: http.MethodGet, path: "/v1/orgs/acme/qa-reports", status: 401},
		{name: "cross origin post", method: http.MethodPost, path: "/v1/orgs/acme/qa-reports/findings/promote", cookie: "session", origin: "https://evil.example", status: 403},
		{name: "unconfigured database", method: http.MethodGet, path: "/v1/orgs/acme/qa-reports", cookie: "session", status: 503},
	} {
		t.Run(tc.name, func(t *testing.T) {
			api := &qaReportAPI{}
			mux := http.NewServeMux()
			api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: "user_live"}})
			req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(`{"findingIds":[]}`))
			if tc.method == http.MethodPost {
				req.Header.Set("Content-Type", "application/json")
			}
			if tc.cookie != "" {
				req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: tc.cookie})
			}
			req.Header.Set("Origin", tc.origin)
			req.Header.Set("Sec-Fetch-Site", tc.site)
			rec := httptest.NewRecorder()
			mux.ServeHTTP(rec, req)
			require.Equal(t, tc.status, rec.Code)
		})
	}
}

func TestQaReportPromoteForbiddenForMember(t *testing.T) {
	api, scope := qaReportTestAPI(t, "member")
	rec := qaReportRequest(api, scope, http.MethodPost, scope.OrgPath("/qa-reports/findings/promote"), `{"findingIds":["00000000-0000-4000-8000-000000000001"]}`)
	require.Equal(t, http.StatusForbidden, rec.Code)
}

func TestQaReportInvalidFindingsQuery(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	rec := qaReportRequest(api, scope, http.MethodGet, scope.OrgPath("/qa-reports/findings?limit=0"), "")
	require.Equal(t, http.StatusBadRequest, rec.Code)
}

func TestQaReportWorkspaceFindingsAppliesTeamACL(t *testing.T) {
	api, scope := qaReportTestAPI(t, "translator")
	openTeamID := scope.MustTeam(t, "open", "Open", "member")
	_, err := scope.Pool.Exec(t.Context(), `update projects set team_id=$1 where id=$2`, openTeamID, scope.ProjectID)
	require.NoError(t, err)
	visibleRun := mustQaRun(t, scope, scope.ProjectID, "succeeded", 1, 1, 0)
	visibleID := mustQaFinding(t, scope, visibleRun, scope.ProjectID, "visible")

	teamID := scope.MustTeam(t, "secret", "Secret", "")
	hiddenProjectID := "projacl_" + strings.ReplaceAll(uuid.NewString()[:8], "-", "")
	_, err = scope.Pool.Exec(t.Context(), `
        insert into projects (id, organization_id, created_by_user_id, name, identifier, source, team_id)
        values ($1, $2, $3, 'Secret', 'SECRETACL', 'native', $4)`,
		hiddenProjectID, scope.OrganizationID, scope.UserID, teamID)
	require.NoError(t, err)
	hiddenRun := mustQaRun(t, scope, hiddenProjectID, "succeeded", 1, 1, 0)
	mustQaFinding(t, scope, hiddenRun, hiddenProjectID, "hidden")

	rec := qaReportRequest(api, scope, http.MethodGet, scope.OrgPath("/qa-reports/findings"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Findings []struct {
			ID string `json:"id"`
		} `json:"findings"`
		Total int `json:"total"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, 1, body.Total)
	require.Len(t, body.Findings, 1)
	require.Equal(t, visibleID, body.Findings[0].ID)
}

func TestQaReportWorkspacePromoteDeniesInaccessibleProject(t *testing.T) {
	api, scope := qaReportTestAPI(t, "translator")
	teamID := scope.MustTeam(t, "secret", "Secret", "")
	_, err := scope.Pool.Exec(t.Context(), `update projects set team_id=$1 where id=$2`, teamID, scope.ProjectID)
	require.NoError(t, err)
	runID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 1, 1, 0)
	findingID := mustQaFinding(t, scope, runID, scope.ProjectID, "key")
	rec := qaReportRequest(api, scope, http.MethodPost, scope.OrgPath("/qa-reports/findings/promote"),
		`{"findingIds":["`+findingID+`"]}`)
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "qa_finding_not_found")
}

func TestQaReportLocalMembershipAbsent(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	rec := qaReportRequest(api, scope, http.MethodGet, "/v1/orgs/missing-slug/qa-reports", "")
	require.Equal(t, http.StatusForbidden, rec.Code)
}
