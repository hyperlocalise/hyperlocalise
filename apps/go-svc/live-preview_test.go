package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

const livePreviewTestOrigin = "https://staging.example.com"

func TestLivePreviewOrigin(t *testing.T) {
	for raw, want := range map[string]string{
		"https://staging.example.com":                       "https://staging.example.com",
		"https://Staging.Example.com:443/{locale}/shop?a=1": "https://staging.example.com",
		"https://staging.example.com:8443/?lang={locale}#x": "https://staging.example.com:8443",
		"http://localhost:3000/":                            "http://localhost:3000",
		"http://127.0.0.1:3000/":                            "http://127.0.0.1:3000",
		"http://[::1]:3000/":                                "http://[::1]:3000",
		"https://München-staging.example/{locale}":          "https://xn--mnchen-staging-gsb.example",
		"https://münchen.example:8443/":                     "https://xn--mnchen-3ya.example:8443",
		"https://xn--mnchen-3ya.example":                    "https://xn--mnchen-3ya.example",
		"https://straße.example":                            "https://xn--strae-oqa.example",
		"https://例え.テスト/":                                   "https://xn--r8jz45g.xn--zckzah",
		"https://ab--cd.example":                            "https://ab--cd.example",
	} {
		got, err := livePreviewOrigin(raw)
		require.NoError(t, err, raw)
		require.Equal(t, want, got)
	}
	for _, raw := range []string{
		"", "staging.example.com", "/shop", "http://staging.example.com", "ftp://staging.example.com",
		"javascript:alert(1)", "https://user:secret@staging.example.com", "https://*.example.com",
		"https://{locale}.example.com", "https://my_site.example", "https://xn--a.example", `https://a.example\@b.example`,
		"https://", "https://staging.example.com/" + strings.Repeat("a", livePreviewMaxURLLength),
	} {
		_, err := livePreviewOrigin(raw)
		require.ErrorIs(t, err, errLivePreviewURL, raw)
	}
}

func TestLivePreviewToken(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie")
	now := time.Now()
	token := livePreviewToken{ProjectID: "p", OrganizationID: "o", Origin: livePreviewTestOrigin, ExpiresAt: now.Add(time.Minute).Unix()}
	raw, err := signLivePreviewToken(token)
	require.NoError(t, err)
	got, err := verifyLivePreviewToken(raw, now)
	require.NoError(t, err)
	require.Equal(t, "p", got.ProjectID)

	_, err = verifyLivePreviewToken(raw, now.Add(2*time.Minute))
	require.ErrorIs(t, err, errLivePreviewToken, "expired")
	payload, signature, _ := strings.Cut(raw, ".")
	for _, changed := range []string{"", ".", payload, payload + ".", "x" + raw, payload + "." + strings.ToUpper(signature)} {
		_, err = verifyLivePreviewToken(changed, now)
		require.ErrorIs(t, err, errLivePreviewToken, changed)
	}
	// A token another feature signed with the same secret is not a session.
	upload, err := signUploadToken(uploadToken{Version: 1, ProjectID: "p", ExpiresAt: token.ExpiresAt})
	require.NoError(t, err)
	_, err = verifyLivePreviewToken(upload, now)
	require.ErrorIs(t, err, errLivePreviewToken)

	t.Setenv("WORKOS_COOKIE_PASSWORD", "")
	_, err = verifyLivePreviewToken(raw, now)
	require.ErrorIs(t, err, errLivePreviewNotConfigured)
}

type livePreviewFixture struct {
	api      *projectAPI
	scope    *testenv.Scope
	activity *recordingActivityLogPublisher
}

func newLivePreviewFixture(t *testing.T, urls ...string) livePreviewFixture {
	testenv.Require(t)
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie")
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	activity := &recordingActivityLogPublisher{}
	f := livePreviewFixture{
		api:      &projectAPI{pool: scope.Pool, membership: scope.Membership("admin"), activityLog: activity},
		scope:    scope,
		activity: activity,
	}
	if len(urls) > 0 {
		rec := f.save(urls)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	}
	return f
}

func (f livePreviewFixture) projectPath(path string) string {
	return f.scope.OrgPath("/projects/" + f.scope.ProjectID + path)
}

func (f livePreviewFixture) save(urls any) *httptest.ResponseRecorder {
	return projectMutationRequest(f.api, f.scope, http.MethodPatch, f.projectPath("/content-editor-behavior"),
		map[string]any{"livePreviewUrls": urls})
}

func (f livePreviewFixture) session(origin string) *httptest.ResponseRecorder {
	return projectMutationRequest(f.api, f.scope, http.MethodPost, f.projectPath("/live-preview/sessions"),
		map[string]any{"origin": origin})
}

func (f livePreviewFixture) token(t *testing.T) string {
	rec := f.session(livePreviewTestOrigin)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var body struct {
		LivePreviewSession struct {
			Token            string `json:"token"`
			ExpiresInSeconds int    `json:"expiresInSeconds"`
		} `json:"livePreviewSession"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, 600, body.LivePreviewSession.ExpiresInSeconds)
	return body.LivePreviewSession.Token
}

// verify calls the public route the way the page's browser does: through CORS, without a cookie.
func (f livePreviewFixture) verify(t *testing.T, origin, token string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	f.api.register(mux, stubSessionVerifier{})
	body, err := json.Marshal(map[string]string{"token": token})
	require.NoError(t, err)
	req := httptest.NewRequest(http.MethodPost, "http://api.hyperlocalise.com"+livePreviewVerifyPath, strings.NewReader(string(body)))
	if origin != "" {
		req.Header.Set("Origin", origin)
	}
	rec := httptest.NewRecorder()
	corsMiddleware(mux).ServeHTTP(rec, req)
	return rec
}

func TestLivePreviewURLsSetting(t *testing.T) {
	f := newLivePreviewFixture(t)
	require.Contains(t, projectRequest(f.api, f.scope, f.projectPath("/content-editor-behavior")).Body.String(), `"livePreviewUrls":[]`)

	rec := f.save([]string{" https://staging.example.com/{locale} ", "", "https://staging.example.com/{locale}", "http://localhost:3000"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"livePreviewUrls":["https://staging.example.com/{locale}","http://localhost:3000"]`)
	require.Equal(t, http.StatusOK, f.save([]string{"https://staging.example.com/{locale}", "http://localhost:3000"}).Code)
	require.Len(t, f.activity.recorded(), 1, "nothing changed the second time")
	require.Equal(t, "project_settings_changed", f.activity.recorded()[0].EventType)
	require.Equal(t, []string{"livePreviewUrls"}, f.activity.recorded()[0].Payload["changedFields"])

	rec = f.save([]string{"https://ok.example.com", "http://staging.example.com"})
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "invalid_live_preview_url")
	require.Contains(t, rec.Body.String(), `"url":"http://staging.example.com"`)
	many := []string{}
	for i := range livePreviewMaxURLs + 1 {
		many = append(many, "https://staging.example.com/"+strings.Repeat("a", i+1))
	}
	require.Contains(t, f.save(many).Body.String(), "too_many_live_preview_urls")
	require.Contains(t, projectRequest(f.api, f.scope, f.projectPath("/content-editor-behavior")).Body.String(), `"http://localhost:3000"`, "a refused list changes nothing")

	require.Contains(t, f.save([]string{}).Body.String(), `"livePreviewUrls":[]`)

	for _, role := range []string{"developer", "reviewer", "translator"} {
		f.api.membership = f.scope.Membership(role)
		require.Equal(t, http.StatusForbidden, f.save([]string{}).Code, role)
	}
}

func TestLivePreviewInternationalisedHost(t *testing.T) {
	f := newLivePreviewFixture(t, "https://münchen-staging.example/{locale}")
	// The browser names the website in punycode, in the editor and in the page's Origin.
	const origin = "https://xn--mnchen-staging-gsb.example"
	rec := f.session(origin)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var body struct {
		LivePreviewSession struct {
			Token string `json:"token"`
		} `json:"livePreviewSession"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	rec = f.verify(t, origin, body.LivePreviewSession.Token)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}

func TestLivePreviewSessionOnlyForListedOrigins(t *testing.T) {
	f := newLivePreviewFixture(t, livePreviewTestOrigin+"/{locale}/shop")
	for _, origin := range []string{
		"", "null", "https://evil.example", "http://staging.example.com", "https://staging.example.com:8443",
		"https://staging.example.com.evil.example", "https://www.staging.example.com", "https://staging.example.com/{locale}/shop",
	} {
		rec := f.session(origin)
		require.Equal(t, http.StatusForbidden, rec.Code, origin)
		require.Contains(t, rec.Body.String(), "live_preview_origin_not_allowed")
	}
	f.token(t)

	missing := projectMutationRequest(f.api, f.scope, http.MethodPost, f.scope.OrgPath("/projects/project_missing/live-preview/sessions"),
		map[string]any{"origin": livePreviewTestOrigin})
	require.Equal(t, http.StatusNotFound, missing.Code)

	t.Setenv("WORKOS_COOKIE_PASSWORD", "")
	require.Equal(t, http.StatusServiceUnavailable, f.session(livePreviewTestOrigin).Code)
}

// Whoever can open the project in the editor sees the button, so they can start a live preview too.
func TestLivePreviewSessionWithOnlyAProjectGrant(t *testing.T) {
	f := newLivePreviewFixture(t, livePreviewTestOrigin)
	f.api.membership = f.scope.Membership("translator")
	theirs := f.scope.MustTeam(t, "theirs", "Theirs", "")
	_, err := f.scope.Pool.Exec(t.Context(), `update projects set team_id=$2 where id=$1`, f.scope.ProjectID, theirs)
	require.NoError(t, err)
	require.Equal(t, http.StatusNotFound, f.session(livePreviewTestOrigin).Code)

	_, err = f.scope.Pool.Exec(t.Context(), `
		insert into project_access_grants (organization_id, project_id, user_id, role, locales)
		values ($1, $2, $3, 'translator', '{fr}')`, f.scope.OrganizationID, f.scope.ProjectID, f.scope.UserID)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, f.verify(t, livePreviewTestOrigin, f.token(t)).Code)
	require.Equal(t, http.StatusForbidden, f.session("https://evil.example").Code)
}

func TestLivePreviewVerify(t *testing.T) {
	f := newLivePreviewFixture(t, livePreviewTestOrigin)
	token := f.token(t)

	rec := f.verify(t, livePreviewTestOrigin, token)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, livePreviewTestOrigin, rec.Header().Get("Access-Control-Allow-Origin"))
	require.Empty(t, rec.Header().Get("Access-Control-Allow-Credentials"))
	var body struct {
		LivePreviewSession map[string]any `json:"livePreviewSession"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, f.scope.ProjectID, body.LivePreviewSession["projectId"])
	require.Equal(t, livePreviewTestOrigin, body.LivePreviewSession["origin"])
	require.InDelta(t, 600, body.LivePreviewSession["expiresInSeconds"], 5)

	// The token works only on the page it was made for.
	for _, origin := range []string{"", "null", "https://evil.example", "https://www.hyperlocalise.com"} {
		require.Equal(t, http.StatusForbidden, f.verify(t, origin, token).Code, origin)
	}
	require.Equal(t, http.StatusUnauthorized, f.verify(t, livePreviewTestOrigin, "made.up").Code)
	require.Equal(t, http.StatusUnauthorized, f.verify(t, livePreviewTestOrigin, "").Code)

	// Taking the website off the list ends sessions that were already open.
	require.Equal(t, http.StatusOK, f.save([]string{"https://other.example.com"}).Code)
	require.Equal(t, http.StatusForbidden, f.verify(t, livePreviewTestOrigin, token).Code)
}

func TestLivePreviewCORSCoversOnlyTheVerifyRoute(t *testing.T) {
	handler := corsMiddleware(http.NotFoundHandler())
	preflight := func(path, origin string) http.Header {
		req := httptest.NewRequest(http.MethodOptions, "http://api.hyperlocalise.com"+path, nil)
		req.Header.Set("Origin", origin)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		return rec.Header()
	}
	allowed := preflight(livePreviewVerifyPath, livePreviewTestOrigin)
	require.Equal(t, livePreviewTestOrigin, allowed.Get("Access-Control-Allow-Origin"))
	require.Equal(t, "POST, OPTIONS", allowed.Get("Access-Control-Allow-Methods"))
	require.Equal(t, "Content-Type", allowed.Get("Access-Control-Allow-Headers"))
	require.Empty(t, allowed.Get("Access-Control-Allow-Credentials"))
	require.Empty(t, preflight(livePreviewVerifyPath, "null").Get("Access-Control-Allow-Origin"))
	for _, path := range []string{livePreviewVerifyPath + "/x", "/v1/orgs/acme/projects/p/live-preview/sessions"} {
		require.Empty(t, preflight(path, livePreviewTestOrigin).Get("Access-Control-Allow-Origin"), path)
	}
}
