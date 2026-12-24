package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
	"github.com/workos/workos-go/v11"
)

type devToolsCall struct {
	method, url, auth, body string
}

// devToolsProvider answers provider requests in a test and keeps what was sent.
type devToolsProvider struct {
	mu     sync.Mutex
	calls  []devToolsCall
	answer func(call devToolsCall) (int, string, error)
}

func (p *devToolsProvider) Do(req *http.Request) (*http.Response, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	call := devToolsCall{method: req.Method, url: req.URL.String(), auth: req.Header.Get("Authorization")}
	if req.Body != nil {
		raw, _ := io.ReadAll(req.Body)
		call.body = string(raw)
	}
	p.calls = append(p.calls, call)
	status, body, err := p.answer(call)
	if err != nil {
		return nil, err
	}
	return &http.Response{StatusCode: status, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(body)), Request: req}, nil
}

func devToolsAnswer(status int, body string) *devToolsProvider {
	return &devToolsProvider{answer: func(devToolsCall) (int, string, error) { return status, body, nil }}
}

func devToolsActor() pipesActor {
	return pipesActor{userID: "user-1", organizationID: "org-1", workosOrganizationID: "org_workos", role: "admin", workosUserID: "user_me"}
}

func devToolsJSON(t *testing.T, value any) string {
	t.Helper()
	raw, err := json.Marshal(value)
	require.NoError(t, err)
	return string(raw)
}

func devToolsRequest(method, body string) *http.Request {
	r := httptest.NewRequest(method, "/v1/orgs/acme/x", strings.NewReader(body))
	r.SetPathValue("organizationSlug", "acme")
	return r
}

func bitbucketAccount(state workos.ConnectedAccountState, establishedBy, reason, name string) map[string]*workos.ConnectedAccount {
	account := &workos.ConnectedAccount{State: state}
	if establishedBy != "" {
		account.EstablishedByUserID = &establishedBy
	}
	if reason != "" {
		stateReason := workos.ConnectedAccountStateReason(reason)
		account.StateReason = &stateReason
	}
	if name != "" {
		account.AccountDisplayName = &name
	}
	return map[string]*workos.ConnectedAccount{"bitbucket": account}
}

func TestBitbucketConnection(t *testing.T) {
	tests := map[string]struct {
		accounts map[string]*workos.ConnectedAccount
		want     string
	}{
		"none":      {nil, `{"connected":false,"needsReconnect":false,"connectorLeft":false,"accountName":null}`},
		"connected": {bitbucketAccount(workos.ConnectedAccountStateConnected, "user_admin", "", " Acme "), `{"connected":true,"needsReconnect":false,"connectorLeft":false,"accountName":"Acme"}`},
		"no known connector": {
			bitbucketAccount(workos.ConnectedAccountStateConnected, "", "", ""),
			`{"connected":false,"needsReconnect":false,"connectorLeft":false,"accountName":null}`,
		},
		"lapsed": {
			bitbucketAccount(workos.ConnectedAccountStateNeedsReauthorization, "user_admin", "", ""),
			`{"connected":false,"needsReconnect":true,"connectorLeft":false,"accountName":null}`,
		},
		"connector left": {
			bitbucketAccount(workos.ConnectedAccountStateNeedsReauthorization, "", pipesEstablisherLeft, ""),
			`{"connected":false,"needsReconnect":true,"connectorLeft":true,"accountName":null}`,
		},
	}
	for name, test := range tests {
		t.Run(name, func(t *testing.T) {
			api := &pipesAPI{accounts: &stubPipesAccounts{orgAccounts: test.accounts}}
			value, status, err := api.getBitbucketConnection(devToolsRequest(http.MethodGet, ""), devToolsActor())
			require.NoError(t, err)
			require.Equal(t, http.StatusOK, status)
			require.JSONEq(t, `{"bitbucketConnection":`+test.want+`}`, devToolsJSON(t, value))
		})
	}

	_, _, err := (&pipesAPI{}).getBitbucketConnection(devToolsRequest(http.MethodGet, ""), devToolsActor())
	requirePipesFailure(t, err, http.StatusServiceUnavailable, "bitbucket_unavailable")
}

func TestBitbucketAuthorizeURL(t *testing.T) {
	t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "https://app.test")
	accounts := &stubPipesAccounts{authorizeURL: "https://workos.test/authorize"}
	value, status, err := (&pipesAPI{accounts: accounts}).getBitbucketAuthorizeURL(devToolsRequest(http.MethodGet, ""), devToolsActor())
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, status)
	require.JSONEq(t, `{"url":"https://workos.test/authorize"}`, devToolsJSON(t, value))
	params := accounts.authorizeParams[0]
	require.Equal(t, workos.CreateDataIntegrationOwnershipOrganization, *params.ConnectionOwner)
	require.Equal(t, "user_me", params.UserID)
	require.Equal(t, "https://app.test/org/acme/integrations?pipesCallback=bitbucket", *params.ReturnTo)

	for _, api := range []*pipesAPI{{}, {accounts: &stubPipesAccounts{}}} {
		_, _, err := api.getBitbucketAuthorizeURL(devToolsRequest(http.MethodGet, ""), devToolsActor())
		requirePipesFailure(t, err, http.StatusServiceUnavailable, "bitbucket_unavailable")
	}
}

func TestDeleteBitbucketConnection(t *testing.T) {
	accounts := &stubPipesAccounts{orgAccounts: bitbucketAccount(workos.ConnectedAccountStateConnected, "user_admin", "", "")}
	api := &pipesAPI{accounts: accounts}
	// The second call finds nothing to remove, which counts as done.
	for range 2 {
		_, status, err := api.deleteBitbucketConnection(devToolsRequest(http.MethodDelete, ""), devToolsActor())
		require.NoError(t, err)
		require.Equal(t, http.StatusNoContent, status)
		require.Empty(t, accounts.orgAccounts)
	}
	_, _, err := (&pipesAPI{}).deleteBitbucketConnection(devToolsRequest(http.MethodDelete, ""), devToolsActor())
	requirePipesFailure(t, err, http.StatusServiceUnavailable, "bitbucket_unavailable")
}

func TestListBitbucketRepositories(t *testing.T) {
	connected := bitbucketAccount(workos.ConnectedAccountStateConnected, "user_admin", "", "")

	const workspaces = `{"values":[{"administrator":true,"workspace":{"slug":"acme"}},{"administrator":false,"workspace":{"slug":"harbour"}}]}`
	list := func(provider *devToolsProvider, accounts *stubPipesAccounts) (any, int, error) {
		return (&pipesAPI{accounts: accounts, providerHTTP: provider}).listBitbucketRepositories(devToolsRequest(http.MethodGet, ""), devToolsActor())
	}

	t.Run("reads each workspace with the token of who connected it, newest first", func(t *testing.T) {
		accounts := &stubPipesAccounts{orgAccounts: connected}
		provider := &devToolsProvider{answer: func(call devToolsCall) (int, string, error) {
			switch {
			case strings.Contains(call.url, "/2.0/user/workspaces"):
				return 200, workspaces, nil
			case strings.Contains(call.url, "page=2"):
				return 200, `{"values":[{"uuid":"{b}","full_name":"acme/docs","updated_on":"2026-01-01T00:00:00.000000+00:00"},{"uuid":"","full_name":"acme/skipped"}]}`, nil
			case strings.Contains(call.url, "/2.0/repositories/acme"):
				return 200, `{"next":"https://api.bitbucket.org/2.0/repositories/acme?page=2","values":[{"uuid":"{a}","full_name":"acme/web","mainbranch":{"name":"main"},"updated_on":"2026-03-01T00:00:00.000000+00:00"}]}`, nil
			case strings.Contains(call.url, "/2.0/repositories/harbour"):
				return 200, `{"values":[{"uuid":"{c}","full_name":"harbour/shop","updated_on":"2026-02-01T00:00:00.000000+00:00"}]}`, nil
			}
			return 404, `{}`, nil
		}}
		value, status, err := list(provider, accounts)
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, status)
		require.JSONEq(t, `{"connected":true,"repositories":[
            {"uuid":"{a}","fullName":"acme/web","mainBranch":"main"},
            {"uuid":"{c}","fullName":"harbour/shop","mainBranch":null},
            {"uuid":"{b}","fullName":"acme/docs","mainBranch":null}]}`, devToolsJSON(t, value))
		require.Len(t, provider.calls, 4)
		for _, call := range provider.calls {
			require.Equal(t, "Bearer drive-token", call.auth)
			target, err := url.Parse(call.url)
			require.NoError(t, err)
			// Bitbucket removed the list across workspaces.
			require.NotEqual(t, "/2.0/repositories", target.Path)
			if strings.HasPrefix(target.Path, "/2.0/repositories/") && target.Query().Get("page") == "" {
				require.Equal(t, "member", target.Query().Get("role"))
				require.Equal(t, "-updated_on", target.Query().Get("sort"))
			}
		}
		require.Equal(t, "user_admin", accounts.tokenParams[0].UserID)
		require.Equal(t, workos.CreateDataIntegrationOwnershipOrganization, *accounts.tokenParams[0].ConnectionOwner)
	})

	t.Run("leaves out a workspace that refuses the account", func(t *testing.T) {
		provider := &devToolsProvider{answer: func(call devToolsCall) (int, string, error) {
			switch {
			case strings.Contains(call.url, "/2.0/user/workspaces"):
				return 200, workspaces, nil
			case strings.Contains(call.url, "/2.0/repositories/acme"):
				return 403, `{}`, nil
			}
			return 200, `{"values":[{"uuid":"{c}","full_name":"harbour/shop"}]}`, nil
		}}
		value, _, err := list(provider, &stubPipesAccounts{orgAccounts: connected})
		require.NoError(t, err)
		require.JSONEq(t, `{"connected":true,"repositories":[{"uuid":"{c}","fullName":"harbour/shop","mainBranch":null}]}`, devToolsJSON(t, value))
	})

	t.Run("fails when every workspace refuses the account", func(t *testing.T) {
		provider := &devToolsProvider{answer: func(call devToolsCall) (int, string, error) {
			if strings.Contains(call.url, "/2.0/user/workspaces") {
				return 200, workspaces, nil
			}
			return 403, `{}`, nil
		}}
		_, _, err := list(provider, &stubPipesAccounts{orgAccounts: connected})
		requirePipesFailure(t, err, http.StatusServiceUnavailable, "bitbucket_unavailable")
	})

	t.Run("stops after three pages of a list", func(t *testing.T) {
		provider := devToolsAnswer(200, `{"next":"https://api.bitbucket.org/2.0/user/workspaces?page=9","values":[]}`)
		value, _, err := list(provider, &stubPipesAccounts{orgAccounts: connected})
		require.NoError(t, err)
		require.JSONEq(t, `{"connected":true,"repositories":[]}`, devToolsJSON(t, value))
		require.Len(t, provider.calls, 3)
	})

	inactive := false
	notInstalled := &workos.DataIntegrationAccessTokenResponse{Active: &inactive}
	for name, accounts := range map[string]*stubPipesAccounts{
		"not connected": {},
		"lapsed":        {orgAccounts: bitbucketAccount(workos.ConnectedAccountStateNeedsReauthorization, "user_admin", "", "")},
		"no token":      {orgAccounts: connected, accessToken: notInstalled},
	} {
		t.Run(name, func(t *testing.T) {
			value, _, err := (&pipesAPI{accounts: accounts}).listBitbucketRepositories(devToolsRequest(http.MethodGet, ""), devToolsActor())
			require.NoError(t, err)
			require.JSONEq(t, `{"connected":false,"repositories":[]}`, devToolsJSON(t, value))
		})
	}

	for name, provider := range map[string]*devToolsProvider{
		"refused":      devToolsAnswer(500, `{}`),
		"not json":     devToolsAnswer(200, `<html>`),
		"foreign link": devToolsAnswer(200, `{"next":"https://evil.test/steal","values":[]}`),
		"unreachable":  {answer: func(devToolsCall) (int, string, error) { return 0, "", errors.New("dial") }},
	} {
		t.Run(name, func(t *testing.T) {
			_, _, err := (&pipesAPI{accounts: &stubPipesAccounts{orgAccounts: connected}, providerHTTP: provider}).listBitbucketRepositories(devToolsRequest(http.MethodGet, ""), devToolsActor())
			requirePipesFailure(t, err, http.StatusServiceUnavailable, "bitbucket_unavailable")
			require.Len(t, provider.calls, 1)
		})
	}

	t.Run("sign-in service down", func(t *testing.T) {
		accounts := &stubPipesAccounts{orgAccounts: connected, accessTokenErr: errors.New("down")}
		_, _, err := (&pipesAPI{accounts: accounts}).listBitbucketRepositories(devToolsRequest(http.MethodGet, ""), devToolsActor())
		requirePipesFailure(t, err, http.StatusServiceUnavailable, "bitbucket_unavailable")
	})
}

func TestListLinearTeams(t *testing.T) {
	provider := &devToolsProvider{answer: func(call devToolsCall) (int, string, error) {
		if strings.Contains(call.body, `"after":"cursor"`) {
			return 200, `{"data":{"teams":{"nodes":[{"id":"t2","key":"OPS","name":"Ops"}],"pageInfo":{"hasNextPage":false,"endCursor":null}}}}`, nil
		}
		return 200, `{"data":{"teams":{"nodes":[{"id":"t1","key":"ENG","name":"Engineering"}],"pageInfo":{"hasNextPage":true,"endCursor":"cursor"}}}}`, nil
	}}
	value, status, err := (&pipesAPI{accounts: &stubPipesAccounts{}, providerHTTP: provider}).listLinearTeams(devToolsRequest(http.MethodGet, ""), devToolsActor())
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, status)
	require.JSONEq(t, `{"teams":[{"id":"t1","key":"ENG","name":"Engineering"},{"id":"t2","key":"OPS","name":"Ops"}]}`, devToolsJSON(t, value))
	require.Equal(t, linearGraphQLURL, provider.calls[0].url)
	require.Equal(t, "Bearer drive-token", provider.calls[0].auth)
}

func TestLinearErrors(t *testing.T) {
	tests := map[string]struct {
		provider *devToolsProvider
		status   int
		code     string
	}{
		"unauthorized":     {devToolsAnswer(401, ``), 400, "linear_credentials_invalid"},
		"forbidden":        {devToolsAnswer(403, ``), 400, "linear_credentials_invalid"},
		"rate limited":     {devToolsAnswer(429, ``), 429, "linear_rate_limited"},
		"server error":     {devToolsAnswer(500, `oops`), 503, "linear_request_failed"},
		"empty":            {devToolsAnswer(200, `{}`), 503, "linear_request_failed"},
		"graphql auth":     {devToolsAnswer(200, `{"errors":[{"message":"No","extensions":{"code":"AUTHENTICATION_ERROR"}}]}`), 400, "linear_credentials_invalid"},
		"graphql limit":    {devToolsAnswer(400, `{"errors":[{"message":"Slow","extensions":{"code":"RATELIMITED"}}]}`), 429, "linear_rate_limited"},
		"graphql rejected": {devToolsAnswer(200, `{"errors":[{"message":"Bad"}]}`), 503, "linear_request_failed"},
		"unreachable":      {&devToolsProvider{answer: func(devToolsCall) (int, string, error) { return 0, "", errors.New("dial") }}, 503, "linear_request_failed"},
	}
	for name, test := range tests {
		t.Run(name, func(t *testing.T) {
			_, _, err := (&pipesAPI{accounts: &stubPipesAccounts{}, providerHTTP: test.provider}).listLinearTeams(devToolsRequest(http.MethodGet, ""), devToolsActor())
			requirePipesFailure(t, err, test.status, test.code)
		})
	}
}

func TestLinearTokenErrors(t *testing.T) {
	inactive := false
	reauthorize := workos.DataIntegrationAccessTokenResponseErrorNeedsReauthorization
	tests := map[string]struct {
		api    *pipesAPI
		status int
		code   string
	}{
		"not set up":      {&pipesAPI{}, 503, "linear_pipes_unavailable"},
		"not connected":   {&pipesAPI{accounts: &stubPipesAccounts{accessToken: &workos.DataIntegrationAccessTokenResponse{Active: &inactive}}}, 400, "linear_not_connected"},
		"needs reconnect": {&pipesAPI{accounts: &stubPipesAccounts{accessToken: &workos.DataIntegrationAccessTokenResponse{Active: &inactive, Error: &reauthorize}}}, 400, "linear_pipes_needs_reauthorization"},
	}
	for name, test := range tests {
		t.Run(name, func(t *testing.T) {
			_, _, err := test.api.listLinearTeams(devToolsRequest(http.MethodGet, ""), devToolsActor())
			requirePipesFailure(t, err, test.status, test.code)
		})
	}
}

func TestLinearQaFindingIssuePayload(t *testing.T) {
	id := "00000000-0000-4000-8000-000000000001"
	for name, body := range map[string]string{
		"empty":         ``,
		"no team":       `{"teamId":" ","findingIds":["` + id + `"]}`,
		"long team":     `{"teamId":"` + strings.Repeat("a", 129) + `","findingIds":["` + id + `"]}`,
		"no findings":   `{"teamId":"t1","findingIds":[]}`,
		"bad finding":   `{"teamId":"t1","findingIds":["nope"]}`,
		"many findings": `{"teamId":"t1","findingIds":["` + strings.Repeat(id+`","`, 25) + id + `"]}`,
	} {
		t.Run(name, func(t *testing.T) {
			_, _, err := (&pipesAPI{}).createLinearQaFindingIssues(devToolsRequest(http.MethodPost, body), devToolsActor())
			requirePipesFailure(t, err, http.StatusBadRequest, "invalid_linear_issue_payload")
		})
	}
}

func TestCreateLinearIssue(t *testing.T) {
	provider := devToolsAnswer(200, `{"data":{"issueCreate":{"success":true,"issue":{"identifier":"ENG-1","url":"https://linear.app/i/ENG-1"}}}}`)
	issue, err := (&pipesAPI{providerHTTP: provider}).createLinearIssue(context.Background(), "token", "finding", linearIssueInput{TeamID: "t1", Title: "T"})
	require.NoError(t, err)
	require.Equal(t, &linearCreatedIssue{FindingID: "finding", Identifier: "ENG-1", URL: "https://linear.app/i/ENG-1"}, issue)
	require.NotContains(t, provider.calls[0].body, "priority")

	_, err = (&pipesAPI{providerHTTP: devToolsAnswer(200, `{"data":{"issueCreate":{"success":false,"issue":null}}}`)}).createLinearIssue(context.Background(), "token", "finding", linearIssueInput{})
	requirePipesFailure(t, err, http.StatusServiceUnavailable, "linear_request_failed")
}

func TestBuildLinearQaFindingIssue(t *testing.T) {
	path := "src/en.json"
	issue := buildLinearQaFindingIssue(linearQaFinding{
		projectName: "Web", key: "checkout.pay", targetLocale: "fr", checkType: "placeholder_mismatch", severity: "error",
		message: "A placeholder is missing.", sourceText: "Pay {amount}", targetText: "Payer ``` now", sourcePath: &path,
	}, "https://app.test/org/acme/projects/p/qa")
	require.Equal(t, "Placeholder mismatch in fr: checkout.pay", issue.Title)
	require.Equal(t, 2, issue.Priority)
	require.Equal(t, strings.Join([]string{
		"A placeholder is missing.", "", "**Project:** Web", "**String:** `src/en.json` · `checkout.pay`",
		"**Language:** fr", "**Severity:** error", "", "**Source**", "```\nPay {amount}\n```", "",
		"**Translation**", "```\nPayer ʼʼʼ now\n```", "", "[Open QA in Hyperlocalise](https://app.test/org/acme/projects/p/qa)",
	}, "\n"), issue.Description)

	plain := buildLinearQaFindingIssue(linearQaFinding{checkType: "length", severity: "warning", key: strings.Repeat("k", 300)}, "")
	require.Equal(t, 3, plain.Priority)
	require.Equal(t, linearIssueTitleMax, utf16Length(plain.Title))
	require.NotContains(t, plain.Description, "Open QA")
	require.Zero(t, buildLinearQaFindingIssue(linearQaFinding{severity: "info"}, "").Priority)
}

func TestTruncateLinearText(t *testing.T) {
	require.Equal(t, "abc", truncateLinearText("abc", 3))
	require.Equal(t, "ab…", truncateLinearText("abcd", 3))
	// An emoji is two UTF-16 units and is never cut in half.
	require.Equal(t, "a…", truncateLinearText("a😀bc", 3))
}

func TestLinearQaPageURL(t *testing.T) {
	t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "https://app.test/")
	require.Equal(t, "https://app.test/org/acme/projects/a%2Fb/qa", linearQaPageURL("acme", "a/b"))
	t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "")
	require.Empty(t, linearQaPageURL("acme", "p"))
}

func TestFigmaConnectionPayload(t *testing.T) {
	key := "00000000-0000-4000-8000-000000000001"
	for name, test := range map[string]struct {
		body   string
		create bool
		valid  bool
	}{
		"create":          {`{"displayName":" Figma ","apiKeyId":"` + key + `"}`, true, true},
		"create no key":   {`{"displayName":"Figma"}`, true, false},
		"create no name":  {`{"apiKeyId":"` + key + `"}`, true, false},
		"blank name":      {`{"displayName":"  "}`, false, false},
		"long name":       {`{"displayName":"` + strings.Repeat("a", 257) + `"}`, false, false},
		"bad key":         {`{"apiKeyId":"nope"}`, false, false},
		"update nothing":  {`{}`, false, true},
		"update enabled":  {`{"enabled":false}`, false, true},
		"not json":        {`{`, false, false},
		"trailing values": {`{}{}`, false, false},
	} {
		t.Run(name, func(t *testing.T) {
			var body figmaConnectionBody
			err := body.read(devToolsRequest(http.MethodPost, test.body), test.create)
			if test.valid {
				require.NoError(t, err)
				return
			}
			requirePipesFailure(t, err, http.StatusBadRequest, "invalid_figma_connection_payload")
		})
	}
	var body figmaConnectionBody
	require.NoError(t, body.read(devToolsRequest(http.MethodPost, `{"displayName":" Figma ","apiKeyId":"`+key+`"}`), true))
	require.Equal(t, "Figma", *body.DisplayName)
}

func TestNewFigmaConnectionToken(t *testing.T) {
	token, hash, err := newFigmaConnectionToken()
	require.NoError(t, err)
	require.Regexp(t, `^hl_figma_[A-Za-z0-9_-]{43}$`, token)
	require.Len(t, hash, 64)
	other, _, err := newFigmaConnectionToken()
	require.NoError(t, err)
	require.NotEqual(t, token, other)
}

func TestFigmaRoutesRejectBadIDs(t *testing.T) {
	api := &pipesAPI{}
	for _, handler := range []func(*http.Request, pipesActor) (any, int, error){
		api.getFigmaConnection, api.updateFigmaConnection, api.deleteFigmaConnection, api.regenerateFigmaConnectionToken,
	} {
		r := devToolsRequest(http.MethodPost, `{}`)
		r.SetPathValue("connectionId", "nope")
		_, _, err := handler(r, devToolsActor())
		requirePipesFailure(t, err, http.StatusNotFound, "figma_connection_not_found")
	}
}

func TestEmailAgentAlias(t *testing.T) {
	for slug, want := range map[string]string{
		"Acme Inc.":             "acme-inc",
		"":                      "org",
		"***":                   "org",
		strings.Repeat("a", 40): strings.Repeat("a", 24),
	} {
		alias, err := newEmailAgentAlias(slug)
		require.NoError(t, err)
		require.Regexp(t, `^`+want+`-[0-9a-f]{32}$`, alias)
		require.False(t, weakEmailAgentAlias.MatchString(alias))
	}
	require.True(t, weakEmailAgentAlias.MatchString("acme-ABCDEF"))
}

func TestEmailAgentView(t *testing.T) {
	require.JSONEq(t, `{"emailAgent":{"enabled":true,"inboundEmailAddress":"acme-1@inbox.hyperlocalise.com"}}`,
		devToolsJSON(t, emailAgentConnector{enabled: true, alias: "acme-1"}.view()))
	require.JSONEq(t, `{"emailAgent":{"enabled":false,"inboundEmailAddress":null}}`,
		devToolsJSON(t, emailAgentConnector{alias: "acme-1"}.view()))
}

func TestEmailAgentPayload(t *testing.T) {
	for _, body := range []string{``, `{}`, `{"enabled":"yes"}`} {
		_, _, err := (&pipesAPI{}).updateEmailAgent(devToolsRequest(http.MethodPatch, body), devToolsActor())
		requirePipesFailure(t, err, http.StatusBadRequest, "invalid_email_agent_payload")
	}
}

// The tests below use the database and run in CI.

func devToolsHandler(scope *testenv.Scope, role string, accounts pipesAccounts, provider integrationHTTP) (*handler, *recordingIntegrationAnalytics) {
	h := pipesHandler(scope, role, accounts)
	h.pipes.providerHTTP = provider
	analytics := &recordingIntegrationAnalytics{}
	h.pipes.analytics = analytics
	return h, analytics
}

type recordingIntegrationAnalytics struct{ events []map[string]string }

func (a *recordingIntegrationAnalytics) Track(_ context.Context, _ string, params map[string]string) {
	a.events = append(a.events, params)
}

func TestDevToolsPermissions(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "developer"})
	id := "00000000-0000-4000-8000-000000000001"
	h, _ := devToolsHandler(scope, "developer", &stubPipesAccounts{}, nil)
	for _, route := range []struct{ method, path string }{
		{http.MethodDelete, "/bitbucket/connection"},
		{http.MethodGet, "/bitbucket/connection/authorize-url"},
		{http.MethodPost, "/figma-connections"},
		{http.MethodPatch, "/figma-connections/" + id},
		{http.MethodDelete, "/figma-connections/" + id},
		{http.MethodPost, "/figma-connections/" + id + "/regenerate-token"},
		{http.MethodPatch, "/agent-email"},
	} {
		requirePipesError(t, pipesRequest(t, h, scope, route.method, scope.OrgPath(route.path), `{}`), http.StatusForbidden, "forbidden")
	}
	require.Equal(t, http.StatusOK, pipesRequest(t, h, scope, http.MethodGet, scope.OrgPath("/figma-connections"), "").Code)

	translator, _ := devToolsHandler(scope, "translator", &stubPipesAccounts{}, nil)
	for _, path := range []string{"/bitbucket/connection", "/bitbucket/repositories", "/linear/teams", "/figma-connections", "/agent-email"} {
		requirePipesError(t, pipesRequest(t, translator, scope, http.MethodGet, scope.OrgPath(path), ""), http.StatusForbidden, "forbidden")
	}
}

func seedFigmaAPIKey(t *testing.T, scope *testenv.Scope, permissions string) string {
	t.Helper()
	var id string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        insert into organization_api_keys (organization_id, name, key_hash, key_prefix, permissions, created_by_user_id)
        values ($1, 'Figma', gen_random_uuid()::text, 'hl_test', $2::jsonb, $3) returning id`,
		scope.OrganizationID, permissions, scope.UserID).Scan(&id))
	return id
}

func TestFigmaConnectionLifecycle(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	h, analytics := devToolsHandler(scope, "admin", &stubPipesAccounts{}, nil)
	base := scope.OrgPath("/figma-connections")
	key := seedFigmaAPIKey(t, scope, `["files:read","files:write","jobs:read","jobs:write"]`)
	weakKey := seedFigmaAPIKey(t, scope, `["files:read"]`)

	requirePipesError(t, pipesRequest(t, h, scope, http.MethodPost, base, `{"displayName":"Figma","apiKeyId":"00000000-0000-4000-8000-000000000009"}`), 404, "figma_api_key_not_found")
	requirePipesError(t, pipesRequest(t, h, scope, http.MethodPost, base, `{"displayName":"Figma","apiKeyId":"`+weakKey+`"}`), 400, "figma_api_key_missing_permissions")

	type secret struct {
		FigmaConnection figmaConnection `json:"figmaConnection"`
		ConnectionToken string          `json:"connectionToken"`
	}
	rec := pipesRequest(t, h, scope, http.MethodPost, base, `{"displayName":"Figma","apiKeyId":"`+key+`"}`)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var created secret
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &created))
	require.True(t, created.FigmaConnection.Enabled)
	require.Equal(t, created.ConnectionToken[:figmaTokenPrefixLength], created.FigmaConnection.ConnectionTokenPrefix)
	require.Equal(t, []map[string]string{{"status": "created", "source": "figma"}}, analytics.events)

	one := base + "/" + created.FigmaConnection.ID
	rec = pipesRequest(t, h, scope, http.MethodPatch, one, `{"enabled":false}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var updated secret
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &updated))
	require.False(t, updated.FigmaConnection.Enabled)
	require.Equal(t, "Figma", updated.FigmaConnection.DisplayName)

	rec = pipesRequest(t, h, scope, http.MethodPost, one+"/regenerate-token", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var rotated secret
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &rotated))
	require.NotEqual(t, created.ConnectionToken, rotated.ConnectionToken)

	require.Equal(t, http.StatusOK, pipesRequest(t, h, scope, http.MethodGet, one, "").Code)
	require.Equal(t, http.StatusNoContent, pipesRequest(t, h, scope, http.MethodDelete, one, "").Code)
	for _, method := range []string{http.MethodGet, http.MethodPatch, http.MethodDelete} {
		requirePipesError(t, pipesRequest(t, h, scope, method, one, `{}`), 404, "figma_connection_not_found")
	}
}

func TestEmailAgentLifecycle(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	h, analytics := devToolsHandler(scope, "admin", nil, nil)
	path := scope.OrgPath("/agent-email")
	read := func(rec *httptest.ResponseRecorder) (bool, string) {
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			EmailAgent struct {
				Enabled bool    `json:"enabled"`
				Address *string `json:"inboundEmailAddress"`
			} `json:"emailAgent"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		if body.EmailAgent.Address == nil {
			return body.EmailAgent.Enabled, ""
		}
		return body.EmailAgent.Enabled, *body.EmailAgent.Address
	}

	enabled, address := read(pipesRequest(t, h, scope, http.MethodGet, path, ""))
	require.False(t, enabled)
	require.Empty(t, address)
	requirePipesError(t, pipesRequest(t, h, scope, http.MethodPatch, path, `{"enabled":false}`), 404, "organization_not_found")

	enabled, address = read(pipesRequest(t, h, scope, http.MethodPatch, path, `{"enabled":true}`))
	require.True(t, enabled)
	require.Regexp(t, `-[0-9a-f]{32}@inbox\.hyperlocalise\.com$`, address)

	enabled, hidden := read(pipesRequest(t, h, scope, http.MethodPatch, path, `{"enabled":false}`))
	require.False(t, enabled)
	require.Empty(t, hidden)
	_, again := read(pipesRequest(t, h, scope, http.MethodPatch, path, `{"enabled":true}`))
	require.Equal(t, address, again)
	_, _ = read(pipesRequest(t, h, scope, http.MethodPatch, path, `{"enabled":true}`))
	require.Len(t, analytics.events, 2)

	_, err := scope.Pool.Exec(t.Context(), `update connectors set config='{"inboundEmailAlias":"acme-abcdef"}' where organization_id=$1 and kind='email'`, scope.OrganizationID)
	require.NoError(t, err)
	enabled, replaced := read(pipesRequest(t, h, scope, http.MethodGet, path, ""))
	require.True(t, enabled)
	require.Regexp(t, `-[0-9a-f]{32}@inbox\.hyperlocalise\.com$`, replaced)
}

func TestLinearQaFindingIssues(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "reviewer", WithProject: true})
	var runID string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        insert into translation_qa_runs (organization_id, project_id, trigger, summary) values ($1, $2, 'manual', '{}') returning id`,
		scope.OrganizationID, scope.ProjectID).Scan(&runID))
	finding := func(key, status string) string {
		var id string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
            insert into translation_qa_findings (run_id, organization_id, project_id, key, target_locale, check_type,
                severity, category, status, message, source_text, target_text)
            values ($1, $2, $3, $4, 'fr', 'length', 'warning', 'style', $5, 'Too long', 'Pay', 'Payer') returning id`,
			runID, scope.OrganizationID, scope.ProjectID, key, status).Scan(&id))
		return id
	}
	good, bad, ignored := finding("good", "open"), finding("bad", "open"), finding("ignored", "ignored")
	provider := &devToolsProvider{answer: func(call devToolsCall) (int, string, error) {
		if strings.Contains(call.body, "fr: bad") {
			return 429, ``, nil
		}
		return 200, `{"data":{"issueCreate":{"success":true,"issue":{"identifier":"ENG-1","url":"https://linear.app/i/ENG-1"}}}}`, nil
	}}
	path := scope.OrgPath("/linear/qa-finding-issues")
	send := func(role string, ids ...string) *httptest.ResponseRecorder {
		scope.SetRole(t, role)
		h, _ := devToolsHandler(scope, role, &stubPipesAccounts{}, provider)
		return pipesRequest(t, h, scope, http.MethodPost, path, devToolsJSON(t, map[string]any{"teamId": "t1", "findingIds": ids}))
	}

	rec := send("admin", good, bad, ignored)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"issues":[{"findingId":"`+good+`","identifier":"ENG-1","url":"https://linear.app/i/ENG-1"}],"alreadySent":[],"failedCount":1,"skippedCount":1}`, rec.Body.String())
	requirePipesError(t, send("admin", bad), http.StatusTooManyRequests, "linear_rate_limited")
	requirePipesError(t, send("admin", ignored), http.StatusBadRequest, "linear_findings_unavailable")
	// A reviewer outside the project's team cannot reach its findings.
	requirePipesError(t, send("reviewer", good), http.StatusBadRequest, "linear_findings_unavailable")
}

// linearFindingFixture seeds scans whose findings TestLinearQaFindingIssueReuse sends.
type linearFindingFixture struct {
	t     *testing.T
	scope *testenv.Scope
	keyID string
}

func (f linearFindingFixture) scan() string {
	f.t.Helper()
	var id string
	require.NoError(f.t, f.scope.Pool.QueryRow(f.t.Context(), `
        insert into translation_qa_runs (organization_id, project_id, trigger, status, summary)
        values ($1, $2, 'manual', 'succeeded', '{}') returning id`, f.scope.OrganizationID, f.scope.ProjectID).Scan(&id))
	return id
}

func (f linearFindingFixture) finding(runID, locale, checkType, message string, passageID *string) string {
	f.t.Helper()
	var id string
	require.NoError(f.t, f.scope.Pool.QueryRow(f.t.Context(), `
        insert into translation_qa_findings (run_id, organization_id, project_id, translation_key_id, key, target_locale,
            check_type, severity, category, message, passage_id, source_text, target_text)
        values ($1, $2, $3, $4, 'pay', $5, $6, 'warning', 'style', $7, $8, 'Pay', 'Payer') returning id`,
		runID, f.scope.OrganizationID, f.scope.ProjectID, f.keyID, locale, checkType, message, passageID).Scan(&id))
	return id
}

func TestLinearQaFindingIssueReuse(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	fixture := linearFindingFixture{t: t, scope: scope}
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        insert into project_translation_keys (organization_id, project_id, key, source_text, normalized_source_text)
        values ($1, $2, 'pay', 'Pay', 'pay') returning id`, scope.OrganizationID, scope.ProjectID).Scan(&fixture.keyID))
	var made atomic.Int64
	provider := &devToolsProvider{answer: func(devToolsCall) (int, string, error) {
		number := made.Add(1)
		return 200, fmt.Sprintf(`{"data":{"issueCreate":{"success":true,"issue":{"identifier":"ENG-%d","url":"https://linear.app/i/ENG-%d"}}}}`, number, number), nil
	}}
	h, _ := devToolsHandler(scope, "admin", &stubPipesAccounts{}, provider)
	type answer struct {
		Issues, AlreadySent       []linearCreatedIssue
		FailedCount, SkippedCount int
	}
	send := func(status int, ids ...string) answer {
		t.Helper()
		rec := pipesRequest(t, h, scope, http.MethodPost, scope.OrgPath("/linear/qa-finding-issues"),
			devToolsJSON(t, map[string]any{"teamId": "t1", "findingIds": ids}))
		require.Equal(t, status, rec.Code, rec.Body.String())
		var body answer
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body
	}
	shown := func(id string) any {
		t.Helper()
		finding := map[string]any{"id": id}
		require.NoError(t, (&qaReportAPI{pool: scope.Pool}).enrichQaFindings(t.Context(), scope.OrganizationID, []map[string]any{finding}))
		return finding["linearIssue"]
	}
	eng1 := map[string]any{"identifier": "ENG-1", "url": "https://linear.app/i/ENG-1"}

	first := fixture.scan()
	length := fixture.finding(first, "fr", "length", "Too long", nil)
	twin := fixture.finding(first, "fr", "length", "Too long", nil)
	require.Nil(t, shown(length))
	require.Len(t, send(http.StatusCreated, length).Issues, 1)
	require.Equal(t, eng1, shown(length))
	// Two problems of one scan are two findings, also when they read the same.
	require.Nil(t, shown(twin))

	again := send(http.StatusOK, length)
	require.Empty(t, again.Issues)
	require.Equal(t, []linearCreatedIssue{{FindingID: length, Identifier: "ENG-1", URL: "https://linear.app/i/ENG-1"}}, again.AlreadySent)

	// The next scan finds the same problem again, and others.
	passage := "passage-1"
	second := fixture.scan()
	same := fixture.finding(second, "fr", "length", "Too long", nil)
	otherLanguage := fixture.finding(second, "de", "length", "Too long", nil)
	otherMessage := fixture.finding(second, "fr", "length", "Way too long", nil)
	guideline := fixture.finding(second, "fr", "guideline", "Say tu", &passage)
	require.Equal(t, eng1, shown(same))
	mixed := send(http.StatusCreated, same, otherLanguage, otherMessage, guideline)
	require.Len(t, mixed.Issues, 3)
	require.Len(t, mixed.AlreadySent, 1)
	require.Zero(t, mixed.FailedCount+mixed.SkippedCount)
	// The guideline check words its message anew each time.
	reworded := fixture.finding(fixture.scan(), "fr", "guideline", "Use tu here", &passage)
	require.Equal(t, shown(guideline), shown(reworded))

	// Fixed, then broken again: a new problem.
	_, err := scope.Pool.Exec(t.Context(), `update translation_qa_findings set status = 'resolved' where id = any($1::uuid[])`, []string{length, twin, same})
	require.NoError(t, err)
	back := fixture.finding(fixture.scan(), "fr", "length", "Too long", nil)
	require.Nil(t, shown(back))
	require.Equal(t, eng1, shown(length))

	// Two people send it at the same moment.
	before := made.Load()
	var group sync.WaitGroup
	for range 4 {
		group.Go(func() {
			pipesRequest(t, h, scope, http.MethodPost, scope.OrgPath("/linear/qa-finding-issues"),
				devToolsJSON(t, map[string]any{"teamId": "t1", "findingIds": []string{back}}))
		})
	}
	group.Wait()
	require.Equal(t, before+1, made.Load())

	// Someone else's request holds the finding, then never comes back.
	stuck := fixture.finding(fixture.scan(), "it", "length", "Too long", nil)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into issue_tracker_links (tracker, organization_id, project_id, finding_id, target_locale, check_type)
        values ('linear', $1, $2, $3, 'it', 'length')`, scope.OrganizationID, scope.ProjectID, stuck)
	require.NoError(t, err)
	require.Nil(t, shown(stuck))
	requirePipesError(t, pipesRequest(t, h, scope, http.MethodPost, scope.OrgPath("/linear/qa-finding-issues"),
		devToolsJSON(t, map[string]any{"teamId": "t1", "findingIds": []string{stuck}})), http.StatusConflict, "linear_issues_in_progress")
	_, err = scope.Pool.Exec(t.Context(), `update issue_tracker_links set created_at = now() - interval '11 minutes' where finding_id = $1`, stuck)
	require.NoError(t, err)
	require.Len(t, send(http.StatusCreated, stuck).Issues, 1)
}

func TestLinearQueryIssue(t *testing.T) {
	t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "https://app.test")
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	fixture := linearFindingFixture{t: t, scope: scope}
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        insert into project_translation_keys (organization_id, project_id, key, source_text, normalized_source_text)
        values ($1, $2, 'pay', 'Pay', 'pay') returning id`, scope.OrganizationID, scope.ProjectID).Scan(&fixture.keyID))
	number := 0
	query := func(status, metadata string) string {
		t.Helper()
		number++
		var id string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
            insert into issue_sheet_issues (organization_id, project_id, number, identifier, title, description, status, target_locale, translation_key_id, metadata)
            values ($1, $2, $3, 'WEB-' || $3::int, 'Which pay?', 'Verb or noun?', $4, 'fr', $5, $6::jsonb) returning id`,
			scope.OrganizationID, scope.ProjectID, number, status, fixture.keyID, metadata).Scan(&id))
		return id
	}
	var made atomic.Int64
	down := false
	provider := &devToolsProvider{answer: func(devToolsCall) (int, string, error) {
		if down {
			return 500, ``, nil
		}
		issue := made.Add(1)
		return 200, fmt.Sprintf(`{"data":{"issueCreate":{"success":true,"issue":{"identifier":"ENG-%d","url":"https://linear.app/i/ENG-%d"}}}}`, issue, issue), nil
	}}
	send := func(role, id string) *httptest.ResponseRecorder {
		scope.SetRole(t, role)
		h, _ := devToolsHandler(scope, role, &stubPipesAccounts{}, provider)
		return pipesRequest(t, h, scope, http.MethodPost, scope.OrgPath("/linear/query-issues"),
			devToolsJSON(t, map[string]any{"teamId": "t1", "projectId": scope.ProjectID, "queryId": id}))
	}
	shown := func(role, id string) (linearIssue, canSend any) {
		t.Helper()
		issue, err := (&issueSheetAPI{pool: scope.Pool}).loadIssue(t.Context(),
			issueSheetActor{userID: scope.UserID, organizationID: scope.OrganizationID, role: role}, issueSheetProject{ID: scope.ProjectID}, id)
		require.NoError(t, err)
		return issue["linearIssue"], issue["canSendToLinear"]
	}
	eng := func(number int) map[string]any {
		return map[string]any{"identifier": fmt.Sprintf("ENG-%d", number), "url": fmt.Sprintf("https://linear.app/i/ENG-%d", number)}
	}

	plain := query("open", `{}`)
	issue, canSend := shown("reviewer", plain)
	require.Nil(t, issue)
	require.Equal(t, true, canSend)
	_, canSend = shown("translator", plain)
	require.Equal(t, false, canSend)

	// Linear fails, so the query can be sent again.
	down = true
	requirePipesError(t, send("admin", plain), http.StatusServiceUnavailable, "linear_request_failed")
	down = false
	rec := send("admin", plain)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"issue":{"identifier":"ENG-1","url":"https://linear.app/i/ENG-1"},"alreadySent":false}`, rec.Body.String())
	sent := provider.calls[len(provider.calls)-1].body
	require.Contains(t, sent, "Which pay?")
	require.Contains(t, sent, "Verb or noun?")
	require.Contains(t, sent, "/projects/"+scope.ProjectID+"/issue-sheet/WEB-1")
	issue, _ = shown("admin", plain)
	require.Equal(t, eng(1), issue)
	rec = send("admin", plain)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"issue":{"identifier":"ENG-1","url":"https://linear.app/i/ENG-1"},"alreadySent":true}`, rec.Body.String())

	// A finding and the query made from it share one issue, whichever is sent first.
	run := fixture.scan()
	finding := fixture.finding(run, "fr", "length", "Too long", nil)
	fromFinding := query("in_progress", `{"qaFinding":{"findingId":"`+finding+`"}}`)
	require.Equal(t, http.StatusCreated, send("admin", fromFinding).Code)
	enriched := map[string]any{"id": finding}
	require.NoError(t, (&qaReportAPI{pool: scope.Pool}).enrichQaFindings(t.Context(), scope.OrganizationID, []map[string]any{enriched}))
	require.Equal(t, eng(2), enriched["linearIssue"])

	other := fixture.finding(run, "de", "length", "Too long", nil)
	h, _ := devToolsHandler(scope, "admin", &stubPipesAccounts{}, provider)
	rec = pipesRequest(t, h, scope, http.MethodPost, scope.OrgPath("/linear/qa-finding-issues"),
		devToolsJSON(t, map[string]any{"teamId": "t1", "findingIds": []string{other}}))
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	fromOther := query("open", `{"qaFinding":{"findingId":"`+other+`"}}`)
	issue, _ = shown("admin", fromOther)
	require.Equal(t, eng(3), issue)
	require.Equal(t, http.StatusOK, send("admin", fromOther).Code)
	require.EqualValues(t, 3, made.Load())

	requirePipesError(t, send("admin", query("resolved", `{}`)), http.StatusBadRequest, "linear_query_unavailable")
	requirePipesError(t, send("admin", "not-a-query"), http.StatusBadRequest, "invalid_linear_issue_payload")
	open := query("open", `{}`)
	requirePipesError(t, send("translator", open), http.StatusForbidden, "forbidden")
	// A reviewer outside the project's team cannot reach its queries.
	requirePipesError(t, send("reviewer", open), http.StatusBadRequest, "linear_query_unavailable")
}

func TestBuildLinearQueryIssue(t *testing.T) {
	path, key, locale, source := "app.json", "pay", "fr", "Pay"
	require.Equal(t, linearIssueInput{
		Title:       "Which pay?",
		Description: "Verb or noun?\n\n**Project:** Web\n**String:** `app.json` · `pay`\n**Language:** fr\n\n**Source**\n```\nPay\n```\n\n[Open WEB-1 in Hyperlocalise](https://app.test/q)",
		Priority:    1,
	}, buildLinearQueryIssue(linearQuery{identifier: "WEB-1", projectName: "Web", title: "Which pay?", description: " Verb or noun?\n", priority: "P0",
		sourcePath: &path, key: &key, targetLocale: &locale, sourceText: &source}, "https://app.test/q"))
	require.Equal(t, linearIssueInput{Title: "Tone", Description: "**Project:** Web"}, buildLinearQueryIssue(linearQuery{projectName: "Web", title: "Tone"}, ""))
}

func TestIntegrationLimit(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &pipesAPI{pool: scope.Pool}
	actor := pipesActor{userID: scope.UserID, organizationID: scope.OrganizationID, role: "admin"}
	require.NoError(t, api.allowIntegration(t.Context(), scope.Pool, actor.organizationID, 1))
	err := api.allowIntegration(t.Context(), scope.Pool, actor.organizationID, 2)
	requirePipesFailure(t, err, http.StatusConflict, "workspace_resource_limit_reached")
	_, err = countWorkspaceResourceUsage(t.Context(), scope.Pool, scope.OrganizationID)
	require.NoError(t, err)
}

// A vendor reaches only their own tasks, so the integration routes refuse one whatever their role.
func TestIntegrationRoutesRefuseVendors(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	h, _ := devToolsHandler(scope, "admin", &stubPipesAccounts{}, nil)
	require.Equal(t, http.StatusOK, pipesRequest(t, h, scope, http.MethodGet, scope.OrgPath("/figma-connections"), "").Code)

	mustVendorTeam(t, scope, scope.UserID)
	for _, path := range []string{
		"/pipes/google-drive/folders", "/pipes/braze/settings", "/braze/library", "/webflow-connections",
		"/sanity/projects", "/intercom/help-centers", "/bitbucket/connection", "/linear/teams",
		"/figma-connections", "/agent-email",
	} {
		rec := pipesRequest(t, h, scope, http.MethodGet, scope.OrgPath(path), "")
		require.Equal(t, http.StatusForbidden, rec.Code, path+": "+rec.Body.String())
	}
}
