package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
	"github.com/workos/workos-go/v11"
)

const (
	jiraTestSites = `[
        {"id":"site-1","name":"Acme","url":"https://acme.atlassian.net","scopes":["read:jira-work","write:jira-work"]},
        {"id":"site-1","name":"Acme","url":"https://acme.atlassian.net","scopes":["read:confluence-content.all"]}]`
	jiraTestTypes = `{"total":4,"issueTypes":[
        {"id":"1","name":"Epic","hierarchyLevel":1},{"id":"2","name":"Subtask","subtask":true,"hierarchyLevel":-1},
        {"id":"3","name":"Bug","hierarchyLevel":0},{"id":"4","name":"Task","hierarchyLevel":0}]}`
	jiraTestFields = `{"total":5,"fields":[
        {"fieldId":"summary","name":"Summary","required":true},{"fieldId":"reporter","name":"Reporter","required":true},
        {"fieldId":"description","name":"Description","required":false},{"fieldId":"customfield_1","name":"Squad","required":true,"hasDefaultValue":true},
        {"fieldId":"priority","name":"Priority","required":false,"allowedValues":[{"id":"20","name":"High"},{"id":"30","name":"Medium"}]}]}`
)

// jiraServer answers as a Jira Cloud site with one project does. Tests replace answers by the end
// of the path.
func jiraServer(answers map[string]string) *devToolsProvider {
	number := 0
	return &devToolsProvider{answer: func(call devToolsCall) (int, string, error) {
		address, err := url.Parse(call.url)
		if err != nil {
			return 0, "", err
		}
		for suffix, answer := range answers {
			if strings.HasSuffix(address.Path, suffix) {
				var status int
				var body string
				_, _ = fmt.Sscanf(answer, "%d", &status)
				if _, after, ok := strings.Cut(answer, " "); ok {
					body = after
				}
				return status, body, nil
			}
		}
		switch path := strings.TrimPrefix(address.Path, "/ex/jira/site-1/rest/api/3"); {
		case path == "/oauth/token/accessible-resources":
			return 200, jiraTestSites, nil
		case path == "/project/search":
			return 200, `{"isLast":true,"values":[{"id":"10000","key":"LOC","name":"Localization"}]}`, nil
		case path == "/issue/createmeta/10000/issuetypes":
			return 200, jiraTestTypes, nil
		case strings.HasPrefix(path, "/issue/createmeta/10000/issuetypes/"):
			return 200, jiraTestFields, nil
		case path == "/issue":
			number++
			return 201, fmt.Sprintf(`{"id":"1","key":"LOC-%d","self":"https://api.atlassian.com/x"}`, number), nil
		}
		return 404, `{"errorMessages":["No route"]}`, nil
	}}
}

func TestListJiraProjects(t *testing.T) {
	provider := &devToolsProvider{answer: func(call devToolsCall) (int, string, error) {
		switch {
		case strings.HasSuffix(call.url, "/accessible-resources"):
			return 200, `[{"id":"a","name":"Acme","url":"https://acme.atlassian.net","scopes":["read:jira-work"]},
                {"id":"b","name":"Old","url":"https://old.atlassian.net","scopes":["read:jira-work"]},
                {"id":"c","name":"Wiki","url":"https://wiki.atlassian.net","scopes":["read:confluence-space.summary"]}]`, nil
		case strings.Contains(call.url, "/ex/jira/b/"):
			return 403, `{"errorMessages":["Suspended"]}`, nil
		case strings.Contains(call.url, "startAt=1"):
			return 200, `{"isLast":true,"values":[{"id":"2","key":"OPS","name":"Ops"}]}`, nil
		}
		return 200, `{"isLast":false,"values":[{"id":"1","key":"ENG","name":"Engineering"}]}`, nil
	}}
	value, status, err := (&pipesAPI{accounts: &stubPipesAccounts{}, providerHTTP: provider}).listJiraProjects(devToolsRequest(http.MethodGet, ""), devToolsActor())
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, status)
	require.JSONEq(t, `{"projects":[{"siteId":"a","siteName":"Acme","id":"1","key":"ENG","name":"Engineering"},
        {"siteId":"a","siteName":"Acme","id":"2","key":"OPS","name":"Ops"}]}`, devToolsJSON(t, value))
	require.Equal(t, "Bearer drive-token", provider.calls[0].auth)
	for _, call := range provider.calls[1:] {
		require.Contains(t, call.url, "action=create")
		require.NotContains(t, call.url, "/ex/jira/c/")
	}

	value, _, err = (&pipesAPI{accounts: &stubPipesAccounts{}, providerHTTP: devToolsAnswer(200, `[]`)}).listJiraProjects(devToolsRequest(http.MethodGet, ""), devToolsActor())
	require.NoError(t, err)
	require.JSONEq(t, `{"projects":[]}`, devToolsJSON(t, value))
}

func TestJiraErrors(t *testing.T) {
	inactive := false
	reauthorize := workos.DataIntegrationAccessTokenResponseErrorNeedsReauthorization
	connected := &stubPipesAccounts{}
	tests := map[string]struct {
		api    *pipesAPI
		status int
		code   string
	}{
		"not set up":      {&pipesAPI{}, 503, "jira_pipes_unavailable"},
		"not connected":   {&pipesAPI{accounts: &stubPipesAccounts{accessToken: &workos.DataIntegrationAccessTokenResponse{Active: &inactive}}}, 400, "jira_not_connected"},
		"needs reconnect": {&pipesAPI{accounts: &stubPipesAccounts{accessToken: &workos.DataIntegrationAccessTokenResponse{Active: &inactive, Error: &reauthorize}}}, 400, "jira_pipes_needs_reauthorization"},
		"unauthorized":    {&pipesAPI{accounts: connected, providerHTTP: devToolsAnswer(401, `{"code":401,"message":"Unauthorized"}`)}, 400, "jira_credentials_invalid"},
		"rate limited":    {&pipesAPI{accounts: connected, providerHTTP: devToolsAnswer(429, ``)}, 429, "jira_rate_limited"},
		"server error":    {&pipesAPI{accounts: connected, providerHTTP: devToolsAnswer(500, `oops`)}, 503, "jira_request_failed"},
		"not json":        {&pipesAPI{accounts: connected, providerHTTP: devToolsAnswer(200, `<html>`)}, 503, "jira_request_failed"},
		"unreachable":     {&pipesAPI{accounts: connected, providerHTTP: &devToolsProvider{answer: func(devToolsCall) (int, string, error) { return 0, "", errors.New("dial") }}}, 503, "jira_request_failed"},
		"site suspended":  {&pipesAPI{accounts: connected, providerHTTP: jiraServer(map[string]string{"/project/search": "403"})}, 400, "jira_project_unavailable"},
	}
	for name, test := range tests {
		t.Run(name, func(t *testing.T) {
			_, _, err := test.api.listJiraProjects(devToolsRequest(http.MethodGet, ""), devToolsActor())
			requirePipesFailure(t, err, test.status, test.code)
		})
	}
}

func TestJiraIssuePayload(t *testing.T) {
	id := "00000000-0000-4000-8000-000000000001"
	for name, body := range map[string]string{
		"not json":      `{`,
		"no site":       `{"jiraProjectId":"1","findingIds":["` + id + `"]}`,
		"project a key": `{"siteId":"s","jiraProjectId":"../LOC","findingIds":["` + id + `"]}`,
		"no findings":   `{"siteId":"s","jiraProjectId":"1","findingIds":[]}`,
		"bad finding":   `{"siteId":"s","jiraProjectId":"1","findingIds":["nope"]}`,
	} {
		t.Run(name, func(t *testing.T) {
			_, _, err := (&pipesAPI{}).createJiraQaFindingIssues(devToolsRequest(http.MethodPost, body), devToolsActor())
			requirePipesFailure(t, err, http.StatusBadRequest, "invalid_jira_issue_payload")
		})
	}
	_, _, err := (&pipesAPI{}).createJiraQueryIssue(devToolsRequest(http.MethodPost, `{"siteId":"s","jiraProjectId":"1","projectId":"p","queryId":"nope"}`), devToolsActor())
	requirePipesFailure(t, err, http.StatusBadRequest, "invalid_jira_issue_payload")
}

func TestCreateJiraIssue(t *testing.T) {
	to := jiraDestination{SiteID: "site-1", JiraProjectID: "10000"}
	path := "src/en.json"
	draft := draftQaFindingIssue(trackerQaFinding{
		projectName: "Web", key: "pay\nnow", targetLocale: "fr", checkType: "length", severity: "error",
		message: "Too long.\nMax 5.", sourceText: "Pay", sourcePath: &path,
	}, "https://app.test/qa")
	create := func(provider *devToolsProvider, to jiraDestination) (*trackerIssue, error) {
		t.Helper()
		make, err := (&pipesAPI{accounts: &stubPipesAccounts{}, providerHTTP: provider}).jiraIssueCreator(devToolsActor(), to)(context.Background())
		if err != nil {
			return nil, err
		}
		return make(context.Background(), draft)
	}

	provider := jiraServer(nil)
	issue, err := create(provider, to)
	require.NoError(t, err)
	require.Equal(t, &trackerIssue{"LOC-1", "https://acme.atlassian.net/browse/LOC-1"}, issue)
	require.JSONEq(t, `{"fields":{
        "project":{"id":"10000"},"issuetype":{"id":"4"},"priority":{"id":"20"},"summary":"Length in fr: pay now",
        "description":{"type":"doc","version":1,"content":[
          {"type":"paragraph","content":[{"type":"text","text":"Too long."},{"type":"hardBreak"},{"type":"text","text":"Max 5."}]},
          {"type":"paragraph","content":[
            {"type":"text","text":"Project: ","marks":[{"type":"strong"}]},{"type":"text","text":"Web"},{"type":"hardBreak"},
            {"type":"text","text":"String: ","marks":[{"type":"strong"}]},{"type":"text","text":"src/en.json","marks":[{"type":"code"}]},{"type":"text","text":" · "},{"type":"text","text":"pay\nnow","marks":[{"type":"code"}]},{"type":"hardBreak"},
            {"type":"text","text":"Language: ","marks":[{"type":"strong"}]},{"type":"text","text":"fr"},{"type":"hardBreak"},
            {"type":"text","text":"Severity: ","marks":[{"type":"strong"}]},{"type":"text","text":"error"}]},
          {"type":"paragraph","content":[{"type":"text","text":"Source","marks":[{"type":"strong"}]}]},
          {"type":"codeBlock","content":[{"type":"text","text":"Pay"}]},
          {"type":"paragraph","content":[{"type":"text","text":"Translation","marks":[{"type":"strong"}]}]},
          {"type":"codeBlock"},
          {"type":"paragraph","content":[{"type":"text","text":"Open QA in Hyperlocalise","marks":[{"type":"link","attrs":{"href":"https://app.test/qa"}}]}]}
        ]}}}`, provider.calls[len(provider.calls)-1].body)

	squad := `200 {"total":1,"fields":[{"fieldId":"customfield_1","name":"Squad","required":true}]}`
	// Task needs a field we cannot fill, so the issue is a bug. It has no place for a description
	// or a priority there.
	provider = jiraServer(map[string]string{"/issuetypes/4": squad, "/issuetypes/3": `200 {"total":1,"fields":[{"fieldId":"summary","name":"Summary","required":true}]}`})
	_, err = create(provider, to)
	require.NoError(t, err)
	require.JSONEq(t, `{"fields":{"project":{"id":"10000"},"issuetype":{"id":"3"},"summary":"Length in fr: pay now"}}`, provider.calls[len(provider.calls)-1].body)

	_, err = create(jiraServer(map[string]string{"/issuetypes/4": squad, "/issuetypes/3": squad}), to)
	requirePipesFailure(t, err, http.StatusBadRequest, "jira_required_fields")
	var failure *pipesError
	require.ErrorAs(t, err, &failure)
	require.Equal(t, map[string]any{"fields": []string{"Squad"}}, failure.details)

	_, err = create(jiraServer(map[string]string{"/issuetypes": `200 {"total":1,"issueTypes":[{"id":"1","name":"Epic","hierarchyLevel":1}]}`}), to)
	requirePipesFailure(t, err, http.StatusBadRequest, "jira_project_unavailable")
	_, err = create(jiraServer(nil), jiraDestination{SiteID: "site-2", JiraProjectID: "10000"})
	requirePipesFailure(t, err, http.StatusBadRequest, "jira_project_unavailable")
	_, err = create(jiraServer(nil), jiraDestination{SiteID: "site-1", JiraProjectID: "9"})
	requirePipesFailure(t, err, http.StatusBadRequest, "jira_project_unavailable")
	_, err = create(jiraServer(map[string]string{"/3/issue": `400 {"errorMessages":[],"errors":{"summary":"Too long."}}`}), to)
	requirePipesFailure(t, err, http.StatusServiceUnavailable, "jira_request_failed")
	require.ErrorAs(t, err, &failure)
	require.Equal(t, "summary: Too long.", failure.message)
	_, err = create(jiraServer(map[string]string{"/3/issue": `201 {}`}), to)
	requirePipesFailure(t, err, http.StatusServiceUnavailable, "jira_request_failed")
}

// The test below uses the database and runs in CI.

func TestJiraIssues(t *testing.T) {
	t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "https://app.test")
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	fixture := linearFindingFixture{t: t, scope: scope}
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        insert into project_translation_keys (organization_id, project_id, key, source_text, normalized_source_text)
        values ($1, $2, 'pay', 'Pay', 'pay') returning id`, scope.OrganizationID, scope.ProjectID).Scan(&fixture.keyID))
	finding := fixture.finding(fixture.scan(), "fr", "length", "Too long", nil)
	var query string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        insert into issue_sheet_issues (organization_id, project_id, number, identifier, title, description, status, metadata)
        values ($1, $2, 1, 'WEB-1', 'Which pay?', '', 'open', $3::jsonb) returning id`,
		scope.OrganizationID, scope.ProjectID, `{"qaFinding":{"findingId":"`+finding+`"}}`).Scan(&query))

	answers := map[string]string{}
	provider := jiraServer(answers)
	h, _ := devToolsHandler(scope, "admin", &stubPipesAccounts{}, provider)
	send := func(path string, body map[string]any) *httptest.ResponseRecorder {
		body["siteId"], body["jiraProjectId"] = "site-1", "10000"
		return pipesRequest(t, h, scope, http.MethodPost, scope.OrgPath(path), devToolsJSON(t, body))
	}
	sendFinding := func() *httptest.ResponseRecorder {
		return send("/jira/qa-finding-issues", map[string]any{"findingIds": []string{finding}})
	}
	sendQuery := func() *httptest.ResponseRecorder {
		return send("/jira/query-issues", map[string]any{"projectId": scope.ProjectID, "queryId": query})
	}

	// A finding that is in Linear can still go to Jira.
	_, err := scope.Pool.Exec(t.Context(), `
        insert into issue_tracker_links (tracker, organization_id, project_id, finding_id, target_locale, check_type, identifier, url)
        values ('linear', $1, $2, $3, 'fr', 'length', 'ENG-1', 'https://linear.app/i/ENG-1')`, scope.OrganizationID, scope.ProjectID, finding)
	require.NoError(t, err)
	// Jira refuses, so the finding stays free.
	answers["/3/issue"] = "500"
	requirePipesError(t, sendFinding(), http.StatusServiceUnavailable, "jira_request_failed")
	delete(answers, "/3/issue")

	link := "https://acme.atlassian.net/browse/LOC-1"
	rec := sendFinding()
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"issues":[{"findingId":"`+finding+`","identifier":"LOC-1","url":"`+link+`"}],"alreadySent":[],"failedCount":0,"skippedCount":0}`, rec.Body.String())
	require.Contains(t, provider.calls[len(provider.calls)-1].body, "/projects/"+scope.ProjectID+"/qa")
	rec = sendFinding()
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	// The query made from the finding shares its issue.
	rec = sendQuery()
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"issue":{"identifier":"LOC-1","url":"`+link+`"},"alreadySent":true}`, rec.Body.String())

	enriched := map[string]any{"id": finding}
	require.NoError(t, (&qaReportAPI{pool: scope.Pool}).enrichQaFindings(t.Context(), scope.OrganizationID, []map[string]any{enriched}))
	require.Equal(t, &trackerIssue{"LOC-1", link}, enriched["jiraIssue"])
	require.Equal(t, &trackerIssue{"ENG-1", "https://linear.app/i/ENG-1"}, enriched["linearIssue"])
	issue, err := (&issueSheetAPI{pool: scope.Pool}).loadIssue(t.Context(),
		issueSheetActor{userID: scope.UserID, organizationID: scope.OrganizationID, role: "admin"}, issueSheetProject{ID: scope.ProjectID}, query)
	require.NoError(t, err)
	raw, err := json.Marshal(issue["jiraIssue"])
	require.NoError(t, err)
	require.JSONEq(t, `{"identifier":"LOC-1","url":"`+link+`"}`, string(raw))

	// A query of its own.
	_, err = scope.Pool.Exec(t.Context(), `update issue_sheet_issues set metadata = '{}' where id = $1`, query)
	require.NoError(t, err)
	rec = sendQuery()
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.Contains(t, provider.calls[len(provider.calls)-1].body, "/issue-sheet/WEB-1")
}
