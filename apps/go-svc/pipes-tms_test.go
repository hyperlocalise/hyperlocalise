package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
	"github.com/workos/workos-go/v11"
)

// smartlingServer sends requests for Smartling's hosts to a local server and records what it gets.
type smartlingServer struct {
	server *httptest.Server
	hosts  []string
	keys   []smartlingKey
	status int
	body   string
}

func newSmartlingServer(t *testing.T, status int, body string) *smartlingServer {
	t.Helper()
	s := &smartlingServer{status: status, body: body}
	s.server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var key smartlingKey
		if r.URL.Path != "/auth-api/v2/authenticate" || json.NewDecoder(r.Body).Decode(&key) != nil {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		s.keys = append(s.keys, key)
		w.WriteHeader(s.status)
		_, _ = io.WriteString(w, s.body)
	}))
	t.Cleanup(s.server.Close)
	return s
}

func (s *smartlingServer) Do(req *http.Request) (*http.Response, error) {
	s.hosts = append(s.hosts, req.URL.Host)
	target, err := url.Parse(s.server.URL)
	if err != nil {
		return nil, err
	}
	req.URL.Scheme, req.URL.Host = target.Scheme, target.Host
	return http.DefaultClient.Do(req)
}

const (
	smartlingSignedIn = `{"response":{"code":"SUCCESS","data":{"accessToken":"token"}}}`
	smartlingKeyBody  = `{"secret":"{\"userIdentifier\":\"user-1\",\"userSecret\":\"secret:1\",\"accountUid\":\"account-1\"}"}`
)

func TestPipesMembersConnectTheirOwnTMSAccount(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "member"})
	accounts := &stubPipesAccounts{
		accounts:     map[string]*workos.ConnectedAccount{"phrase": {State: workos.ConnectedAccountStateConnected}},
		methods:      map[string][]workos.ConnectedAccountAuthMethod{"hubspot": {workos.ConnectedAccountAuthMethodOAuth}},
		authorizeURL: "https://workos.test/authorize",
	}
	h := pipesHandler(scope, "member", accounts)
	log := &recordingActivityLogPublisher{}
	h.pipes.activityLog = log

	for _, provider := range []string{"lokalise", "phrase", "phrase-us"} {
		rec := pipesRequest(t, h, scope, http.MethodGet, scope.OrgPath("/pipes/"+provider+"/authorize-url"), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	}
	rec := pipesRequest(t, h, scope, http.MethodDelete, scope.OrgPath("/pipes/phrase"), "")
	require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())
	require.Equal(t, []string{"phrase"}, accounts.deleted)
	// The workspace's TMS is still connected, so its activity log says nothing.
	require.Empty(t, log.recorded())

	rec = pipesRequest(t, h, scope, http.MethodGet, scope.OrgPath("/pipes/hubspot/authorize-url"), "")
	requirePipesError(t, rec, http.StatusForbidden, "forbidden")
}

func TestPipesSmartlingKeyIsCheckedBeforeItIsSaved(t *testing.T) {
	put := func(t *testing.T, scope *testenv.Scope, smartling *smartlingServer, body string) (*httptest.ResponseRecorder, *stubPipesAccounts) {
		accounts := &stubPipesAccounts{}
		h := pipesHandler(scope, "member", accounts)
		h.pipes.providerHTTP = smartling
		return pipesRequest(t, h, scope, http.MethodPut, scope.OrgPath("/pipes/smartling"), body), accounts
	}

	t.Run("accepted", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "member"})
		smartling := newSmartlingServer(t, http.StatusOK, smartlingSignedIn)
		rec, accounts := put(t, scope, smartling, smartlingKeyBody)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.NotContains(t, rec.Body.String(), "secret:1")
		// The account UID is ours to keep: Smartling's sign-in takes only the other two.
		require.Equal(t, []smartlingKey{{UserIdentifier: "user-1", UserSecret: "secret:1"}}, smartling.keys)
		require.Equal(t, []string{"api.smartling.com"}, smartling.hosts)
		require.Equal(t, []string{"smartling"}, accounts.updated)
	})

	for name, test := range map[string]struct {
		status       int
		answer, body string
		wantStatus   int
		wantCode     string
	}{
		"refused":     {http.StatusUnauthorized, `{"response":{"code":"AUTHENTICATION_ERROR"}}`, smartlingKeyBody, http.StatusBadRequest, "smartling_credentials_invalid"},
		"unavailable": {http.StatusServiceUnavailable, "", smartlingKeyBody, http.StatusBadGateway, "smartling_unavailable"},
		"busy":        {http.StatusTooManyRequests, "", smartlingKeyBody, http.StatusBadGateway, "smartling_unavailable"},
		"incomplete":  {http.StatusOK, smartlingSignedIn, `{"secret":"{\"userIdentifier\":\"user-1\"}"}`, http.StatusBadRequest, "smartling_credentials_invalid"},
		"not a key":   {http.StatusOK, smartlingSignedIn, `{"secret":"user-1:secret"}`, http.StatusBadRequest, "smartling_credentials_invalid"},
	} {
		t.Run(name, func(t *testing.T) {
			scope := testenv.Seed(t, testenv.Options{Role: "member"})
			rec, accounts := put(t, scope, newSmartlingServer(t, test.status, test.answer), test.body)
			requirePipesError(t, rec, test.wantStatus, test.wantCode)
			require.Empty(t, accounts.updated)
		})
	}

	t.Run("only goes to Smartling", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "member"})
		mustProviderCredential(t, scope, "smartling")
		save := func(baseURL string) {
			_, err := scope.Pool.Exec(t.Context(), `update organization_external_tms_provider_credentials set base_url=$2 where organization_id=$1`, scope.OrganizationID, baseURL)
			require.NoError(t, err)
		}
		smartling := newSmartlingServer(t, http.StatusOK, smartlingSignedIn)

		save("https://smartling.com.attacker.test/auth-api/v2")
		rec, accounts := put(t, scope, smartling, smartlingKeyBody)
		requirePipesError(t, rec, http.StatusBadRequest, "provider_base_url_invalid")
		require.Empty(t, smartling.keys)
		require.Empty(t, accounts.updated)

		save("https://api.eu.smartling.com/auth-api/v2")
		rec, _ = put(t, scope, smartling, smartlingKeyBody)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Equal(t, []string{"api.eu.smartling.com"}, smartling.hosts)
	})
}
