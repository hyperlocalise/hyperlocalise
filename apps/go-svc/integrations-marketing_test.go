package main

import (
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
	"github.com/workos/workos-go/v11"
)

// stubMarketingHTTP plays a provider's API. answer gets the URL without its scheme, as host/path?query.
type stubMarketingHTTP struct {
	answer func(url string) (int, string)
	err    error

	mu       sync.Mutex
	urls     []string
	requests []*http.Request
}

func (s *stubMarketingHTTP) Do(req *http.Request) (*http.Response, error) {
	url := strings.TrimPrefix(req.URL.String(), "https://")
	s.mu.Lock()
	s.urls = append(s.urls, url)
	s.requests = append(s.requests, req)
	s.mu.Unlock()
	if s.err != nil {
		return nil, s.err
	}
	status, body := s.answer(url)
	if status == 0 {
		return nil, errors.New("connection refused")
	}
	return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(body)), Header: http.Header{}, Request: req}, nil
}

func marketingAnswers(answers map[string]string) *stubMarketingHTTP {
	return &stubMarketingHTTP{answer: func(url string) (int, string) {
		if body, ok := answers[url]; ok {
			return http.StatusOK, body
		}
		return http.StatusNotFound, `{"message":"unexpected ` + url + `"}`
	}}
}

func marketingStatus(status int) *stubMarketingHTTP {
	return &stubMarketingHTTP{answer: func(string) (int, string) { return status, `{}` }}
}

var marketingActor = pipesActor{
	userID: "user-1", organizationID: "org-1", workosOrganizationID: "org_workos", role: "admin", workosUserID: "user_workos",
}

func connectedAccount() *workos.ConnectedAccount {
	last4 := "9999"
	return &workos.ConnectedAccount{State: workos.ConnectedAccountStateConnected, APIKeyLast4: &last4}
}

// marketingTestAPI has a member connected to every provider and the scripted database calls.
func marketingTestAPI(t *testing.T, provider *stubMarketingHTTP, steps ...dbStep) (*pipesAPI, *stubPipesAccounts) {
	t.Helper()
	accounts := &stubPipesAccounts{accounts: map[string]*workos.ConnectedAccount{}, apiKeys: map[string]string{}}
	for _, slug := range []string{"braze", "customer-io", "iterable", "loops"} {
		accounts.accounts[slug] = connectedAccount()
		accounts.apiKeys[slug] = "stored-key"
	}
	pool := &scriptPool{steps: steps}
	t.Cleanup(func() {
		require.NoError(t, pool.failed)
		require.Equal(t, len(steps), pool.n, "every scripted database call runs")
	})
	return &pipesAPI{pool: pool, accounts: accounts, providerHTTP: provider}, accounts
}

func savedSetting(value string) dbStep { return dbStep{op: opQueryRow, scan: []any{value}} }

func noSavedSetting() dbStep { return dbStep{op: opQueryRow, err: pgx.ErrNoRows} }

func marketingGet(path string) *http.Request { return httptest.NewRequest(http.MethodGet, path, nil) }

func requireMarketingMessage(t *testing.T, err error, status int, code, message string) {
	t.Helper()
	requirePipesFailure(t, err, status, code)
	var failure *pipesError
	require.ErrorAs(t, err, &failure)
	require.Equal(t, message, failure.message)
}

func TestMarketingConnectionFailures(t *testing.T) {
	for _, tc := range []struct {
		provider marketingProvider
		status   int
	}{
		{brazeProvider, http.StatusNotFound},
		{customerIoProvider, http.StatusNotFound},
		{iterableProvider, http.StatusNotFound},
		{loopsProvider, http.StatusNotFound},
		{hubspotProvider, http.StatusBadRequest},
		{mailchimpProvider, http.StatusBadRequest},
	} {
		t.Run(tc.provider.slug, func(t *testing.T) {
			p := tc.provider
			requireMarketingMessage(t, p.connectionFailure(pipesNotConnected()), tc.status, p.codePrefix+"_not_connected",
				"Connect "+p.name+" in Integrations before using it.")
			requireMarketingMessage(t, p.connectionFailure(pipesNeedsReauthorization()), tc.status, p.codePrefix+"_pipes_needs_reauthorization",
				"Reconnect "+p.name+" in Integrations, then try again.")
			requireMarketingMessage(t, p.connectionFailure(pipesUnavailable()), http.StatusServiceUnavailable, p.codePrefix+"_pipes_unavailable",
				p.name+" isn't available right now. Contact support if this continues.")
			other := errors.New("boom")
			require.Equal(t, other, p.connectionFailure(other))
		})
	}
}

func TestMarketingStatusErrorLeavesOutQueryAndBody(t *testing.T) {
	provider := &stubMarketingHTTP{answer: func(string) (int, string) { return http.StatusInternalServerError, "customer content" }}
	api, _ := marketingTestAPI(t, provider)
	_, err := api.bearerClient("https://example.test", "secret-token").getOK(t.Context(), "/list?start=cursor")
	require.EqualError(t, err, "request to /list failed with status 500")
	require.Equal(t, "Bearer secret-token", provider.requests[0].Header.Get("Authorization"))
}

func TestMarketingBodyLimit(t *testing.T) {
	api, _ := marketingTestAPI(t, &stubMarketingHTTP{answer: func(string) (int, string) { return http.StatusOK, "12345" }})
	client := api.bearerClient("https://example.test", "token")
	client.maxBodyBytes = 4
	_, err := client.getOK(t.Context(), "/list")
	require.ErrorIs(t, err, errIntegrationBodyTooLarge)
	client.maxBodyBytes = 5
	_, err = client.getOK(t.Context(), "/list")
	require.NoError(t, err)
}

func TestMarketingQueryIDs(t *testing.T) {
	long := strings.Repeat("a", 129)
	for _, tc := range []struct {
		query, want string
		invalid     bool
	}{
		{query: "", want: ""},
		{query: "?projectId=%20p1%20", want: "p1"},
		{query: "?projectId=", invalid: true},
		{query: "?projectId=%20", invalid: true},
		{query: "?projectId=" + long, invalid: true},
	} {
		got, err := optionalQueryID(marketingGet("/x"+tc.query), "projectId", 128)
		if tc.invalid {
			requireMarketingMessage(t, err, http.StatusBadRequest, "invalid_query_params", "Query parameters are invalid.")
			continue
		}
		require.NoError(t, err)
		require.Equal(t, tc.want, got)
	}
	got, err := optionalQueryID(marketingGet("/x?projectId="+long), "projectId", 0)
	require.NoError(t, err)
	require.Equal(t, long, got)
	_, err = requiredQueryID(marketingGet("/x"), "id", 128)
	requirePipesFailure(t, err, http.StatusBadRequest, "invalid_query_params")
}

var marketingPickerPaths = []string{
	"/braze/library", "/braze/campaigns",
	"/customer-io/broadcasts", "/customer-io/campaigns", "/customer-io/newsletters", "/customer-io/transactional",
	"/customer-io/actions?kind=broadcast&id=1",
	"/iterable/library", "/loops/library", "/hubspot/library", "/mailchimp/library",
}

func TestMarketingPickersRequireReadCapability(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "member"})
	h := pipesHandler(scope, "member", &stubPipesAccounts{})
	for _, path := range marketingPickerPaths {
		requirePipesError(t, pipesRequest(t, h, scope, http.MethodGet, scope.OrgPath(path), ""), http.StatusForbidden, "forbidden")
	}
}

func TestMarketingPickersWithoutAConnection(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "developer"})
	h := pipesHandler(scope, "developer", &stubPipesAccounts{
		accessTokenErr: &workos.APIError{StatusCode: http.StatusNotFound, Code: "not_found"},
	})
	for path, want := range map[string]struct {
		status int
		code   string
	}{
		"/braze/library":          {http.StatusNotFound, "braze_not_connected"},
		"/braze/campaigns":        {http.StatusNotFound, "braze_not_connected"},
		"/customer-io/broadcasts": {http.StatusBadRequest, "customer_io_region_missing"},
		"/iterable/library":       {http.StatusNotFound, "iterable_not_connected"},
		"/loops/library":          {http.StatusNotFound, "loops_not_connected"},
		"/hubspot/library":        {http.StatusBadRequest, "hubspot_not_connected"},
		"/mailchimp/library":      {http.StatusBadRequest, "mailchimp_not_connected"},
	} {
		requirePipesError(t, pipesRequest(t, h, scope, http.MethodGet, scope.OrgPath(path), ""), want.status, want.code)
	}
}
