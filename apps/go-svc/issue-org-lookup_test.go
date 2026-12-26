package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestOrgIssueSearchNarrowColumns(t *testing.T) {
	api, scope := issueSheetTestAPIRole(t, true, "admin")
	idTitleMatch, _ := mustOrgIssueFull(t, scope, scope.ProjectID, 1, "Zephyr login bug", "", "", nil)
	idDescOnlyMatch, _ := mustOrgIssueFull(t, scope, scope.ProjectID, 2, "Unrelated", "", "", nil)
	_, err := scope.Pool.Exec(t.Context(), `update issue_sheet_issues set description=$1 where id=$2`,
		"mentions zephyr in the description only", idDescOnlyMatch)
	require.NoError(t, err)

	req := issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/issue-sheet/search?q=zephyr"), "")
	rec := issueSheetServeOrg(api, scope.WorkOSUserID, req)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Contains(t, rec.Body.String(), idTitleMatch)
	require.NotContains(t, rec.Body.String(), idDescOnlyMatch, "search must not match description, only title/external_ref")
}

// issueSearchServer serves the query searches and mentions, which two APIs own.
func issueSearchServer(t *testing.T) (func(path string) *httptest.ResponseRecorder, *testenv.Scope) {
	t.Helper()
	issues, scope := issueSheetTestAPIRole(t, true, "admin")
	mentions := &notificationsAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	return func(path string) *httptest.ResponseRecorder {
		req := issueSheetAuthedRequest(http.MethodGet, scope.OrgPath(path), "")
		if strings.HasPrefix(path, "/mentions") {
			return notificationsServe(mentions, scope.WorkOSUserID, req)
		}
		return issueSheetServeOrg(issues, scope.WorkOSUserID, req)
	}, scope
}

func TestIssueSearchesReadWildcardsAsText(t *testing.T) {
	get, scope := issueSearchServer(t)
	percent, _ := mustOrgIssueFull(t, scope, scope.ProjectID, 1, "Save 50% now", "", "", nil)
	plain, _ := mustOrgIssueFull(t, scope, scope.ProjectID, 2, "Save 50 now", "", "", nil)
	underscore, _ := mustOrgIssueFull(t, scope, scope.ProjectID, 3, "Check home_page", "", "", nil)
	dash, _ := mustOrgIssueFull(t, scope, scope.ProjectID, 4, "Check home-page", "", "", nil)

	for _, path := range []string{
		"/issue-sheet/search?q=",
		"/mentions?q=",
		"/issues?search=",
	} {
		search := func(typed string) string {
			rec := get(path + url.QueryEscape(typed))
			require.Equal(t, http.StatusOK, rec.Code, path)
			return rec.Body.String()
		}
		body := search("50%")
		require.Contains(t, body, percent, path)
		require.NotContains(t, body, plain, path)
		body = search("home_page")
		require.Contains(t, body, underscore, path)
		require.NotContains(t, body, dash, path)
	}
}

// A search may have 100 characters in every script, not 100 bytes.
func TestIssueSearchesCountCharacters(t *testing.T) {
	get, _ := issueSearchServer(t)
	for _, path := range []string{"/issue-sheet/search?q=", "/mentions?q="} {
		for length, status := range map[int]int{100: http.StatusOK, 101: http.StatusBadRequest} {
			rec := get(path + url.QueryEscape(strings.Repeat("検", length)))
			require.Equal(t, status, rec.Code, "%s with %d characters", path, length)
		}
	}
}

func TestOrgIssueSearchScopedToAccessibleProjects(t *testing.T) {
	api, scope := issueSheetTestAPIRole(t, true, "member")
	projectA := scope.ProjectID
	teamA := scope.MustTeam(t, "team-a", "Team A", "member")
	teamB := scope.MustTeam(t, "team-b", "Team B", "")
	mustSetProjectTeam(t, scope, projectA, teamA)
	projectB := newOrgProject(t, scope, "Team B Project")
	mustSetProjectTeam(t, scope, projectB, teamB)

	idA, _ := mustOrgIssueFull(t, scope, projectA, 1, "Findable A", "", "", nil)
	idB, _ := mustOrgIssueFull(t, scope, projectB, 1, "Findable B", "", "", nil)

	req := issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/issue-sheet/search?q=Findable"), "")
	rec := issueSheetServeOrg(api, scope.WorkOSUserID, req)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Contains(t, rec.Body.String(), idA)
	require.NotContains(t, rec.Body.String(), idB)
}

func TestOrgIssueDetailUniform404(t *testing.T) {
	api, scope := issueSheetTestAPIRole(t, true, "member")
	projectA := scope.ProjectID
	teamA := scope.MustTeam(t, "team-a", "Team A", "member")
	teamB := scope.MustTeam(t, "team-b", "Team B", "")
	mustSetProjectTeam(t, scope, projectA, teamA)
	projectB := newOrgProject(t, scope, "Team B Project")
	mustSetProjectTeam(t, scope, projectB, teamB)
	_, crossIdentifier := mustOrgIssueFull(t, scope, projectB, 1, "Not mine", "", "", nil)

	reqMissing := issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/issue-sheet/DOES-NOT-EXIST"), "")
	recMissing := issueSheetServeOrg(api, scope.WorkOSUserID, reqMissing)
	require.Equal(t, http.StatusNotFound, recMissing.Code)
	require.Contains(t, recMissing.Body.String(), "issue_not_found")

	reqCross := issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/issue-sheet/"+crossIdentifier), "")
	recCross := issueSheetServeOrg(api, scope.WorkOSUserID, reqCross)
	require.Equal(t, http.StatusNotFound, recCross.Code)
	require.Contains(t, recCross.Body.String(), "issue_not_found")

	require.JSONEq(t, recMissing.Body.String(), recCross.Body.String(),
		"missing and cross-team-inaccessible issues must return identical bodies so existence is never leaked")
}

func TestOrgIssueDetailIncludesProjectMeta(t *testing.T) {
	api, scope := issueSheetTestAPIRole(t, true, "admin")
	_, err := scope.Pool.Exec(t.Context(), `update projects set name=$1 where id=$2`, "Nova", scope.ProjectID)
	require.NoError(t, err)
	_, identifier := mustOrgIssueFull(t, scope, scope.ProjectID, 1, "Detail check", "", "", nil)

	req := issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/issue-sheet/"+identifier), "")
	rec := issueSheetServeOrg(api, scope.WorkOSUserID, req)
	require.Equal(t, http.StatusOK, rec.Code)

	var resp struct {
		Issue map[string]any `json:"issue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Equal(t, scope.ProjectID, resp.Issue["projectId"])
	require.Equal(t, "Nova", resp.Issue["projectName"])
	require.Contains(t, resp.Issue, "isWatching")
	require.Contains(t, resp.Issue, "values")
}

func TestOrgIssueDetailAcceptsLegacyUUID(t *testing.T) {
	api, scope := issueSheetTestAPIRole(t, true, "admin")
	id, _ := mustOrgIssueFull(t, scope, scope.ProjectID, 1, "By UUID", "", "", nil)

	req := issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/issue-sheet/"+id), "")
	rec := issueSheetServeOrg(api, scope.WorkOSUserID, req)
	require.Equal(t, http.StatusOK, rec.Code)
}

func TestOrgIssueSearchInvalidQuery(t *testing.T) {
	api, scope := issueSheetTestAPIRole(t, true, "admin")
	req := issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/issue-sheet/search?limit=51"), "")
	rec := issueSheetServeOrg(api, scope.WorkOSUserID, req)
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "invalid_issue_search_query")
}

func TestOrgIssueSearchInvalidExcludeIssueId(t *testing.T) {
	api, scope := issueSheetTestAPIRole(t, true, "admin")
	req := issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/issue-sheet/search?excludeIssueId=not-a-uuid"), "")
	rec := issueSheetServeOrg(api, scope.WorkOSUserID, req)
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "invalid_issue_search_query")
}
