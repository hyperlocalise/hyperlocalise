package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestValidateGitLabForwardRejectsPrivateHosts(t *testing.T) {
	_, err := validateGitLabForward(gitlabForwardRequest{
		BaseURL:     "https://127.0.0.1",
		Path:        "/api/v4/projects",
		Method:      http.MethodGet,
		AccessToken: "token",
	})
	if err == nil {
		t.Fatal("expected private host to be rejected")
	}
}

func TestValidateGitLabForwardRejectsBadPath(t *testing.T) {
	allowPrivateGitLabHost(t)
	_, err := validateGitLabForward(gitlabForwardRequest{
		BaseURL:     "https://gitlab.example.com",
		Path:        "/api/v3/projects",
		Method:      http.MethodGet,
		AccessToken: "token",
	})
	if err == nil {
		t.Fatal("expected non-v4 path to be rejected")
	}
}

func TestGitLabForwardRoundTrip(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "this-is-a-test-cookie-password-at-least-32-characters")
	allowPrivateGitLabHost(t)

	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v4/projects" {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		if r.Header.Get("Authorization") != "Bearer gl-token" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"id":1}]`))
	}))
	defer upstream.Close()

	h := newHandler()
	body, _ := json.Marshal(gitlabForwardRequest{
		BaseURL:     upstream.URL,
		Path:        "/api/v4/projects",
		Method:      http.MethodGet,
		AccessToken: "gl-token",
		Accept:      "application/json",
	})
	req := httptest.NewRequest(http.MethodPost, "/internal/gitlab/forward", strings.NewReader(string(body)))
	req.Header.Set("X-Go-Svc-Research-Token", serverCallToken())
	rec := httptest.NewRecorder()
	h.gitlabForward(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var out gitlabForwardResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if out.Status != http.StatusOK {
		t.Fatalf("expected upstream 200, got %d", out.Status)
	}
	raw, err := base64.StdEncoding.DecodeString(out.BodyBase64)
	if err != nil {
		t.Fatalf("decode body: %v", err)
	}
	if string(raw) != `[{"id":1}]` {
		t.Fatalf("unexpected body %q", raw)
	}
}

func TestGitLabForwardKeepsEncodedPathSegments(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "this-is-a-test-cookie-password-at-least-32-characters")
	allowPrivateGitLabHost(t)

	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// A namespaced project arrives encoded; %2F must not become %252F,
		// which GitLab would answer with 404.
		if r.URL.EscapedPath() != "/api/v4/projects/acme%2Fweb" {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		if r.URL.Query().Get("ref") != "main" {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":7}`))
	}))
	defer upstream.Close()

	h := newHandler()
	body, _ := json.Marshal(gitlabForwardRequest{
		BaseURL:     upstream.URL,
		Path:        "/api/v4/projects/acme%2Fweb",
		Method:      http.MethodGet,
		Query:       "ref=main",
		AccessToken: "gl-token",
		Accept:      "application/json",
	})
	req := httptest.NewRequest(http.MethodPost, "/internal/gitlab/forward", strings.NewReader(string(body)))
	req.Header.Set("X-Go-Svc-Research-Token", serverCallToken())
	rec := httptest.NewRecorder()
	h.gitlabForward(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var out gitlabForwardResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if out.Status != http.StatusOK {
		t.Fatalf("expected upstream 200, got %d", out.Status)
	}
}

func TestGitLabForwardRejectsDotDotAfterDecoding(t *testing.T) {
	for _, path := range []string{
		"/api/v4/projects/acme/..%2Fweb",
		"/api/v4/projects/%2e%2e/web",
	} {
		if _, err := validateGitLabForward(gitlabForwardRequest{
			BaseURL:     "https://gitlab.example.com",
			Path:        path,
			Method:      http.MethodGet,
			AccessToken: "token",
		}); err == nil {
			t.Fatalf("expected path %q to be rejected", path)
		}
	}
}

func TestRedactGitLabQuery(t *testing.T) {
	redacted := redactGitLabQuery("ref=main&private_token=secret&per_page=10")
	if strings.Contains(redacted, "secret") {
		t.Fatalf("token leaked into redacted query %q", redacted)
	}
	if !strings.Contains(redacted, "ref=main") || !strings.Contains(redacted, "per_page=10") {
		t.Fatalf("redaction dropped safe parameters %q", redacted)
	}
	if got := redactGitLabQuery(""); got != "" {
		t.Fatalf("expected empty redaction, got %q", got)
	}
}

func TestGitLabForwardRequiresServiceToken(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "this-is-a-test-cookie-password-at-least-32-characters")
	h := newHandler()
	req := httptest.NewRequest(http.MethodPost, "/internal/gitlab/forward", strings.NewReader(`{}`))
	rec := httptest.NewRecorder()
	h.gitlabForward(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", rec.Code)
	}
}

func gitlabEgressOrgRequest(api *gitlabEgressAPI, workosUserID, method, path string, cookie bool) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: workosUserID}})
	req := httptest.NewRequest(method, path, nil)
	if cookie {
		req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

// allowPrivateGitLabHost sets ALLOW_PRIVATE_GITLAB=true for the duration of
// the test so local httptest servers pass the SSRF check.
func allowPrivateGitLabHost(t *testing.T) {
	t.Helper()
	t.Setenv("ALLOW_PRIVATE_GITLAB", "true")
}

func stubNATParameter(t *testing.T, value string, err error) {
	t.Helper()
	gitlabEgressMu.Lock()
	gitlabEgressCached = nil
	original := readNATParameterValue
	readNATParameterValue = func(context.Context, string) (string, error) { return value, err }
	gitlabEgressMu.Unlock()
	t.Cleanup(func() {
		gitlabEgressMu.Lock()
		readNATParameterValue = original
		gitlabEgressMu.Unlock()
	})
}

func TestGitLabOrgEgressRequiresDatabase(t *testing.T) {
	rec := gitlabEgressOrgRequest(&gitlabEgressAPI{}, "user_live", http.MethodGet, "/v1/orgs/acme/gitlab/egress", true)
	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
	require.Contains(t, rec.Body.String(), `"gitlab_egress_unavailable"`)
}

func TestGitLabOrgEgressRequiresSession(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &gitlabEgressAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	rec := gitlabEgressOrgRequest(api, scope.WorkOSUserID, http.MethodGet, scope.OrgPath("/gitlab/egress"), false)
	require.Equal(t, http.StatusUnauthorized, rec.Code)
}

func TestGitLabOrgEgressReturnsAllowlist(t *testing.T) {
	stubNATParameter(t, "203.0.113.10, 203.0.113.11", nil)
	for _, role := range []string{"admin", "localization_manager", "developer"} {
		t.Run(role, func(t *testing.T) {
			scope := testenv.Seed(t, testenv.Options{Role: role})
			api := &gitlabEgressAPI{pool: scope.Pool, membership: scope.Membership(role)}
			rec := gitlabEgressOrgRequest(api, scope.WorkOSUserID, http.MethodGet, scope.OrgPath("/gitlab/egress"), true)
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			require.JSONEq(t, `{"egress":{"allowlist":["203.0.113.10","203.0.113.11"]}}`, rec.Body.String())
		})
	}
}

func TestGitLabOrgEgressForbiddenRoles(t *testing.T) {
	stubNATParameter(t, "203.0.113.10", nil)
	for _, role := range []string{"reviewer", "translator", "member"} {
		t.Run(role, func(t *testing.T) {
			scope := testenv.Seed(t, testenv.Options{Role: role})
			api := &gitlabEgressAPI{pool: scope.Pool, membership: scope.Membership(role)}
			rec := gitlabEgressOrgRequest(api, scope.WorkOSUserID, http.MethodGet, scope.OrgPath("/gitlab/egress"), true)
			require.Equal(t, http.StatusForbidden, rec.Code)
		})
	}
}

func TestGitLabOrgEgressOrganizationIsolation(t *testing.T) {
	stubNATParameter(t, "203.0.113.10", nil)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	other := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &gitlabEgressAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	rec := gitlabEgressOrgRequest(api, scope.WorkOSUserID, http.MethodGet, other.OrgPath("/gitlab/egress"), true)
	require.Equal(t, http.StatusForbidden, rec.Code)
}

func TestGitLabOrgEgressUnavailableWhenParameterUnreadable(t *testing.T) {
	stubNATParameter(t, "", errors.New("access denied"))
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &gitlabEgressAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	rec := gitlabEgressOrgRequest(api, scope.WorkOSUserID, http.MethodGet, scope.OrgPath("/gitlab/egress"), true)
	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
	require.Contains(t, rec.Body.String(), `"gitlab_egress_unavailable"`)
}

func TestSplitGitLabEgressAddresses(t *testing.T) {
	got := splitGitLabEgressAddresses(" 203.0.113.10, , 198.51.100.8, junk ")
	if len(got) != 2 || got[0] != "203.0.113.10" || got[1] != "198.51.100.8" {
		t.Fatalf("unexpected split %v", got)
	}
}

func TestValidateGitLabArchive(t *testing.T) {
	allowPrivateGitLabHost(t)
	_, depth, err := validateGitLabArchive(gitlabArchiveRequest{
		BaseURL:            "https://gitlab.example.com",
		RepositoryFullName: "group/sub/repo",
		Revision:           "main",
		Depth:              0,
		AccessToken:        "token",
	})
	if err != nil {
		t.Fatalf("expected valid archive request: %v", err)
	}
	if depth != 1 {
		t.Fatalf("expected default depth 1, got %d", depth)
	}
	if _, _, err := validateGitLabArchive(gitlabArchiveRequest{
		BaseURL:            "https://gitlab.example.com",
		RepositoryFullName: "../escape",
		Revision:           "main",
		AccessToken:        "token",
	}); err == nil {
		t.Fatal("expected bad repo name to be rejected")
	}
}

func TestBuildGitLabArchive(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(dir+"/a.txt", []byte("hello"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(dir+"/sub", 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(dir+"/sub/b.txt", []byte("world"), 0o600); err != nil {
		t.Fatal(err)
	}
	archive, count, err := buildGitLabArchive(dir)
	if err != nil {
		t.Fatalf("build archive: %v", err)
	}
	if count != 2 || len(archive) == 0 {
		t.Fatalf("expected 2 files, got %d", count)
	}
	_ = os.Getenv("")
}

func TestGitLabDialControlRejectsPrivateAddresses(t *testing.T) {
	t.Setenv("ALLOW_PRIVATE_GITLAB", "")
	require.Error(t, gitlabDialControl("tcp", "127.0.0.1:443", nil))
	require.Error(t, gitlabDialControl("tcp", "10.0.0.5:443", nil))
	require.Error(t, gitlabDialControl("tcp", "[::1]:443", nil))
	require.NoError(t, gitlabDialControl("tcp", "8.8.8.8:443", nil))

	allowPrivateGitLabHost(t)
	require.NoError(t, gitlabDialControl("tcp", "127.0.0.1:443", nil))
}

func TestGitLabHTTPClientRefusesPrivateConnection(t *testing.T) {
	t.Setenv("ALLOW_PRIVATE_GITLAB", "")
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	defer upstream.Close()

	resp, err := gitlabHTTPClient.Get(upstream.URL)
	if resp != nil {
		_ = resp.Body.Close()
	}
	require.Error(t, err)
	require.Contains(t, err.Error(), "must be a public host")
}

func TestGitLabGitEnvBlocksRedirectsAndCredentialHelpers(t *testing.T) {
	env := gitlabGitEnv()
	require.Contains(t, env, "GIT_TERMINAL_PROMPT=0")
	require.Contains(t, env, "GIT_ALLOW_PROTOCOL=http:https")
	require.Contains(t, env, "GIT_CONFIG_KEY_0=credential.helper")
	require.Contains(t, env, "GIT_CONFIG_KEY_1=http.followRedirects")
	require.Contains(t, env, "GIT_CONFIG_VALUE_1=false")
}

func TestValidateGitLabBaseURLKeepsSubpathPrefix(t *testing.T) {
	allowPrivateGitLabHost(t)
	for _, raw := range []string{"https://git.acme.example/gitlab", "https://git.acme.example/gitlab/", "http://git.acme.example/tools/gitlab"} {
		base, err := validateGitLabBaseURL(raw)
		require.NoError(t, err, raw)
		require.Equal(t, strings.TrimSuffix(strings.SplitN(raw, ".example", 2)[1], "/"), base.Path, raw)
	}

	base, err := validateGitLabBaseURL("https://gitlab.com/")
	require.NoError(t, err)
	require.Empty(t, base.Path)

	for _, raw := range []string{
		"https://git.acme.example/../admin",
		"https://git.acme.example/gitlab/./x",
		"https://git.acme.example/a%2Fb",
		"https://git.acme.example/a%2e%2e",
		"https://git.acme.example/a;b",
		"https://git.acme.example//gitlab",
		"https://git.acme.example/" + strings.Repeat("a", gitlabBasePathMaxLength),
	} {
		_, err := validateGitLabBaseURL(raw)
		require.Error(t, err, raw)
	}
}

func TestGitLabForwardUnderSubpath(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "this-is-a-test-cookie-password-at-least-32-characters")
	allowPrivateGitLabHost(t)

	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.EscapedPath() != "/gitlab/api/v4/projects/acme%2Fweb" {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":7}`))
	}))
	defer upstream.Close()

	upstreamURL, err := validateGitLabForward(gitlabForwardRequest{
		BaseURL:     upstream.URL + "/gitlab/",
		Path:        "/api/v4/projects/acme%2Fweb",
		Method:      http.MethodGet,
		AccessToken: "token",
	})
	require.NoError(t, err)
	require.Equal(t, upstream.URL+"/gitlab/api/v4/projects/acme%2Fweb", upstreamURL.String())

	resp, err := gitlabHTTPClient.Get(upstreamURL.String())
	require.NoError(t, err)
	defer func() { _ = resp.Body.Close() }()
	require.Equal(t, http.StatusOK, resp.StatusCode)
}

func TestGitLabCloneURLKeepsSubpathPrefix(t *testing.T) {
	allowPrivateGitLabHost(t)
	base, _, err := validateGitLabArchive(gitlabArchiveRequest{
		BaseURL:            "https://git.acme.example/gitlab",
		RepositoryFullName: "acme/web",
		Revision:           "main",
		AccessToken:        "token",
	})
	require.NoError(t, err)
	require.Equal(t, "https://oauth2:secret@git.acme.example/gitlab/acme/web.git", gitlabCloneURL(base, "acme/web", "secret"))

	root, _, err := validateGitLabArchive(gitlabArchiveRequest{
		BaseURL:            "https://gitlab.com",
		RepositoryFullName: "acme/web",
		Revision:           "main",
		AccessToken:        "token",
	})
	require.NoError(t, err)
	require.Equal(t, "https://oauth2:secret@gitlab.com/acme/web.git", gitlabCloneURL(root, "acme/web", "secret"))
}

func TestGitLabCloneDepthArgUsesFixedValues(t *testing.T) {
	require.Equal(t, "--depth=1", gitlabCloneDepthArg(0))
	require.Equal(t, "--depth=1", gitlabCloneDepthArg(1))
	require.Equal(t, "--depth=50", gitlabCloneDepthArg(2))
	require.Equal(t, "--depth=50", gitlabCloneDepthArg(gitlabCloneDepthMax))
}
