package main

import (
	"errors"
	"maps"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
	"github.com/workos/workos-go/v11"
)

func TestAdfLinkedText(t *testing.T) {
	link := func(address string) string {
		return `{"type":"text","text":"` + address + `","marks":[{"type":"link","attrs":{"href":"` + address + `"}}]}`
	}
	for line, want := range map[string]string{
		"No link.":               `[{"type":"text","text":"No link."}]`,
		"https://a.test/x?y=1#z": `[` + link("https://a.test/x?y=1#z") + `]`,
		"See https://a.test/x. Then (http://b.test/y)!": `[{"type":"text","text":"See "},` + link("https://a.test/x") +
			`,{"type":"text","text":". Then ("},` + link("http://b.test/y") + `,{"type":"text","text":")!"}]`,
	} {
		require.JSONEq(t, want, devToolsJSON(t, adfLinkedText(line)), line)
	}
}

func TestIssueDraftWithTextOnly(t *testing.T) {
	draft := workflowIssuePayload{Title: " Fix\nthe file ", Description: "\nLine 1\nLine 2 ", Priority: "low"}.draft()
	require.Equal(t, "Fix the file", draft.title)
	require.Equal(t, issuePriorityLow, draft.priority)
	require.Equal(t, "Line 1\nLine 2", draft.markdown())
	require.JSONEq(t, `{"type":"doc","version":1,"content":[{"type":"paragraph","content":[
        {"type":"text","text":"Line 1"},{"type":"hardBreak"},{"type":"text","text":"Line 2"}]}]}`, devToolsJSON(t, draft.atlassianDocument()))
	require.JSONEq(t, `{"type":"doc","version":1,"content":[]}`, devToolsJSON(t, issueDraft{}.atlassianDocument()))
}

// The test below uses the database and runs in CI.

func TestWorkflowIssues(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", testCookiePassword)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	const teamID = "11111111-1111-4111-8111-111111111111"
	linear := func(call devToolsCall) (int, string, error) {
		if strings.Contains(call.body, "teams(") {
			return 200, `{"data":{"teams":{"nodes":[{"id":"` + teamID + `","key":"LOC","name":"Localization"}],"pageInfo":{"hasNextPage":false}}}}`, nil
		}
		return 200, `{"data":{"issueCreate":{"success":true,"issue":{"identifier":"LOC-1","url":"https://linear.app/i/LOC-1"}}}}`, nil
	}
	send := func(tracker string, provider *devToolsProvider, accounts *stubPipesAccounts, change map[string]any) *httptest.ResponseRecorder {
		body := map[string]any{
			"organizationId": scope.OrganizationID, "workosUserId": scope.WorkOSUserID,
			"destination": "loc", "title": "2 errors in app.json", "description": "See the file.", "priority": "high",
		}
		maps.Copy(body, change)
		h, _ := devToolsHandler(scope, scope.Role, accounts, provider)
		mux := http.NewServeMux()
		registerRoutes(mux, h, stubSessionVerifier{})
		req := httptest.NewRequest(http.MethodPost, "/internal/issue-trackers/"+tracker+"/issues", strings.NewReader(devToolsJSON(t, body)))
		if change["token"] == nil {
			req.Header.Set(serverCallTokenHeader, serverCallToken())
		}
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec
	}
	lastBody := func(provider *devToolsProvider) string { return provider.calls[len(provider.calls)-1].body }

	// A team can be written as its key or as its ID.
	for _, destination := range []string{"loc", teamID} {
		provider, accounts := &devToolsProvider{answer: linear}, &stubPipesAccounts{}
		rec := send("linear", provider, accounts, map[string]any{"destination": destination})
		require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"issue":{"identifier":"LOC-1","url":"https://linear.app/i/LOC-1"}}`, rec.Body.String())
		require.Contains(t, lastBody(provider), `"teamId":"`+teamID+`","title":"2 errors in app.json","description":"See the file.","priority":2`)
		require.Equal(t, scope.WorkOSUserID, accounts.tokenParams[0].UserID)
	}
	for _, destination := range []string{"loc", "site-1:10000"} {
		provider := jiraServer(nil)
		rec := send("jira", provider, &stubPipesAccounts{}, map[string]any{"destination": destination})
		require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"issue":{"identifier":"LOC-1","url":"https://acme.atlassian.net/browse/LOC-1"}}`, rec.Body.String())
		require.Contains(t, lastBody(provider), `"summary":"2 errors in app.json"`)
	}

	twoSites := jiraServer(map[string]string{
		"/accessible-resources": `200 [
        {"id":"site-1","name":"A","url":"https://a.atlassian.net","scopes":["read:jira-work"]},
        {"id":"site-2","name":"B","url":"https://b.atlassian.net","scopes":["read:jira-work"]}]`,
		"/project/search": `200 {"isLast":true,"values":[{"id":"10000","key":"LOC","name":"Localization"}]}`,
	})
	inactive := false
	notConnected := &stubPipesAccounts{accessToken: &workos.DataIntegrationAccessTokenResponse{Active: &inactive}}
	for name, test := range map[string]struct {
		tracker  string
		provider *devToolsProvider
		accounts *stubPipesAccounts
		change   map[string]any
		status   int
		code     string
	}{
		"no token":         {"linear", nil, nil, map[string]any{"token": "none"}, 401, "unauthorized"},
		"other tracker":    {"asana", nil, nil, nil, 404, "unknown_issue_tracker"},
		"no title":         {"linear", nil, nil, map[string]any{"title": " \n"}, 400, "invalid_issue_payload"},
		"no destination":   {"jira", nil, nil, map[string]any{"destination": " "}, 400, "invalid_issue_payload"},
		"other priority":   {"jira", nil, nil, map[string]any{"priority": "P1"}, 400, "invalid_issue_payload"},
		"someone unknown":  {"linear", nil, nil, map[string]any{"workosUserId": "user_gone"}, 403, "forbidden"},
		"not connected":    {"linear", nil, notConnected, nil, 400, "linear_not_connected"},
		"unknown team":     {"linear", &devToolsProvider{answer: linear}, nil, map[string]any{"destination": "OPS"}, 400, "linear_team_not_found"},
		"unknown project":  {"jira", jiraServer(nil), nil, map[string]any{"destination": "OPS"}, 400, "jira_project_not_found"},
		"not a project":    {"jira", nil, nil, map[string]any{"destination": "site-1:LOC"}, 400, "jira_project_not_found"},
		"key on two sites": {"jira", twoSites, nil, nil, 400, "jira_project_ambiguous"},
		"no answer":        {"linear", &devToolsProvider{answer: func(devToolsCall) (int, string, error) { return 0, "", errors.New("timeout") }}, nil, map[string]any{"destination": teamID}, 503, "issue_outcome_unknown"},
		"linear refuses":   {"linear", devToolsAnswer(429, ``), nil, map[string]any{"destination": teamID}, 429, "linear_rate_limited"},
	} {
		t.Run(name, func(t *testing.T) {
			accounts := test.accounts
			if accounts == nil {
				accounts = &stubPipesAccounts{}
			}
			requirePipesError(t, send(test.tracker, test.provider, accounts, test.change), test.status, test.code)
		})
	}

	// Their role is the one they have now, not the one they had when they saved the step.
	scope.SetRole(t, "translator")
	scope.Role = "translator"
	requirePipesError(t, send("linear", nil, &stubPipesAccounts{}, nil), http.StatusForbidden, "forbidden")
}
