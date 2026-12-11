package main

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	cryptorand "crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/cgi"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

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
	t.Setenv("HTTPS_PROXY", "http://proxy.internal:3128")
	env := gitlabGitEnv(gitlabGitNetwork{})
	require.Contains(t, env, "GIT_TERMINAL_PROMPT=0")
	require.Contains(t, env, "GIT_ALLOW_PROTOCOL=http:https")
	require.Contains(t, env, "GIT_CONFIG_COUNT=2")
	require.Contains(t, env, "GIT_CONFIG_KEY_0=credential.helper")
	require.Contains(t, env, "GIT_CONFIG_KEY_1=http.followRedirects")
	require.Contains(t, env, "GIT_CONFIG_VALUE_1=false")
	for _, kv := range env {
		require.False(t, strings.HasPrefix(kv, "HTTPS_PROXY="), "proxy env must be dropped")
	}
}

func TestGitLabGitEnvPinsAddressAndSendsToken(t *testing.T) {
	env := gitlabGitEnv(gitlabGitNetwork{
		resolve:       "git.acme.example:443:203.0.113.10",
		authorization: gitlabBasicAuthorization("secret"),
	})
	require.Contains(t, env, "GIT_CONFIG_COUNT=4")
	require.Contains(t, env, "GIT_CONFIG_KEY_2=http.curloptResolve")
	require.Contains(t, env, "GIT_CONFIG_VALUE_2=git.acme.example:443:203.0.113.10")
	require.Contains(t, env, "GIT_CONFIG_KEY_3=http.extraHeader")
	require.Contains(t, env, "GIT_CONFIG_VALUE_3=Authorization: Basic "+base64.StdEncoding.EncodeToString([]byte("oauth2:secret")))
}

func TestGitLabResolvePin(t *testing.T) {
	t.Setenv("ALLOW_PRIVATE_GITLAB", "")
	literal, err := url.Parse("https://203.0.113.10")
	require.NoError(t, err)
	pin, err := gitlabResolvePin(context.Background(), literal)
	require.NoError(t, err)
	require.Empty(t, pin, "an IP literal needs no pin")

	local, err := url.Parse("http://localhost:8080")
	require.NoError(t, err)
	_, err = gitlabResolvePin(context.Background(), local)
	require.Error(t, err, "a name resolving to loopback must be refused")

	allowPrivateGitLabHost(t)
	pin, err = gitlabResolvePin(context.Background(), local)
	require.NoError(t, err)
	require.Contains(t, []string{"localhost:8080:127.0.0.1", "localhost:8080:[::1]"}, pin)
}

func TestGitLabFetchedBranch(t *testing.T) {
	name, ok := gitlabFetchedBranch("abc123\t\tbranch 'release/1.2' of https://git.acme.example/acme/web\n")
	require.True(t, ok)
	require.Equal(t, "release/1.2", name)

	for _, fetchHead := range []string{
		"abc123\t\ttag 'v1.2' of https://git.acme.example/acme/web\n",
		"abc123\t\thttps://git.acme.example/acme/web\n",
		"abc123\t\tbranch '-x' of https://git.acme.example/acme/web\n",
		"",
	} {
		_, ok := gitlabFetchedBranch(fetchHead)
		require.False(t, ok, fetchHead)
	}
}

func TestBuildGitLabArchiveKeepsGitDirAndExecutableBits(t *testing.T) {
	root := t.TempDir()
	require.NoError(t, os.MkdirAll(filepath.Join(root, ".git"), 0o755))
	require.NoError(t, os.WriteFile(filepath.Join(root, ".git", "HEAD"), []byte("ref: refs/heads/main\n"), 0o644))
	require.NoError(t, os.WriteFile(filepath.Join(root, "build.sh"), []byte("#!/bin/sh\n"), 0o755))
	require.NoError(t, os.WriteFile(filepath.Join(root, "messages.json"), []byte("{}"), 0o600))

	archive, count, err := buildGitLabArchive(root)
	require.NoError(t, err)
	require.Equal(t, 3, count)

	gz, err := gzip.NewReader(bytes.NewReader(archive))
	require.NoError(t, err)
	modes := map[string]int64{}
	tr := tar.NewReader(gz)
	for {
		header, err := tr.Next()
		if errors.Is(err, io.EOF) {
			break
		}
		require.NoError(t, err)
		modes[header.Name] = header.Mode
	}
	require.Equal(t, map[string]int64{".git/HEAD": 0o644, "build.sh": 0o755, "messages.json": 0o644}, modes)
}

func TestGitLabForwardPathAllowsDotsInsideSegments(t *testing.T) {
	allowPrivateGitLabHost(t)
	valid := gitlabForwardRequest{
		BaseURL:     "https://gitlab.example.com",
		Path:        "/api/v4/projects/1/repository/files/locales%2Fen..json/raw",
		Method:      http.MethodGet,
		AccessToken: "token",
	}
	_, err := validateGitLabForward(valid)
	require.NoError(t, err)

	for _, path := range []string{"/api/v4/projects/../users", "/api/v4/projects/a%2F..%2Fusers", "/api/v4/./projects"} {
		bad := valid
		bad.Path = path
		_, err := validateGitLabForward(bad)
		require.Error(t, err, path)
	}
}

func TestGitLabUpstreamTimedOut(t *testing.T) {
	require.True(t, gitlabUpstreamTimedOut(context.Background(), fmt.Errorf("wrapped: %w", context.DeadlineExceeded)))
	expired, cancel := context.WithTimeout(context.Background(), -time.Second)
	defer cancel()
	require.True(t, gitlabUpstreamTimedOut(expired, errors.New("request failed")))
	require.False(t, gitlabUpstreamTimedOut(context.Background(), errors.New("connection refused")))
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
	require.Equal(t, "https://git.acme.example/gitlab/acme/web.git", gitlabCloneURL(base, "acme/web"))

	root, _, err := validateGitLabArchive(gitlabArchiveRequest{
		BaseURL:            "https://gitlab.com",
		RepositoryFullName: "acme/web",
		Revision:           "main",
		AccessToken:        "token",
	})
	require.NoError(t, err)
	require.Equal(t, "https://gitlab.com/acme/web.git", gitlabCloneURL(root, "acme/web"))
}

func TestGitLabCloneDepthArgUsesFixedValues(t *testing.T) {
	require.Equal(t, "--depth=1", gitlabCloneDepthArg(0))
	require.Equal(t, "--depth=1", gitlabCloneDepthArg(1))
	require.Equal(t, "--depth=50", gitlabCloneDepthArg(2))
	require.Equal(t, "--depth=50", gitlabCloneDepthArg(gitlabCloneDepthMax))
}

func TestCloneGitLabArchiveChecksOutBranchesAndKeepsHistory(t *testing.T) {
	gitPath, err := exec.LookPath("git")
	if err != nil {
		t.Skip("git is not installed")
	}
	allowPrivateGitLabHost(t)
	root := t.TempDir()
	work := filepath.Join(root, "work")
	require.NoError(t, os.MkdirAll(work, 0o755))
	run := func(dir string, args ...string) {
		t.Helper()
		cmd := exec.Command(gitPath, args...)
		cmd.Dir = dir
		cmd.Env = append(os.Environ(),
			"GIT_AUTHOR_NAME=test", "GIT_AUTHOR_EMAIL=test@example.com",
			"GIT_COMMITTER_NAME=test", "GIT_COMMITTER_EMAIL=test@example.com",
		)
		out, err := cmd.CombinedOutput()
		require.NoError(t, err, string(out))
	}
	run(work, "init", "-q", "-b", "main")
	require.NoError(t, os.WriteFile(filepath.Join(work, "main.txt"), []byte("main"), 0o644))
	run(work, "add", ".")
	run(work, "commit", "-q", "-m", "main")
	run(work, "checkout", "-q", "-b", "release/1.2")
	require.NoError(t, os.WriteFile(filepath.Join(work, "release.txt"), []byte("release"), 0o644))
	run(work, "add", ".")
	run(work, "commit", "-q", "-m", "release")
	run(work, "checkout", "-q", "main")
	run(root, "clone", "-q", "--bare", work, filepath.Join(root, "acme", "web.git"))

	server := httptest.NewServer(&cgi.Handler{
		Path: gitPath,
		Args: []string{"http-backend"},
		Env:  []string{"GIT_PROJECT_ROOT=" + root, "GIT_HTTP_EXPORT_ALL=1"},
	})
	defer server.Close()
	base, err := url.Parse(server.URL)
	require.NoError(t, err)

	for _, tc := range []struct{ revision, file, head string }{
		{"main", "main.txt", "ref: refs/heads/main"},
		{"release/1.2", "release.txt", "ref: refs/heads/release/1.2"},
	} {
		archive, _, err := cloneGitLabArchive(context.Background(), base, gitlabArchiveRequest{
			RepositoryFullName: "acme/web",
			Revision:           tc.revision,
			AccessToken:        "token",
		}, 1)
		require.NoError(t, err, tc.revision)
		files := map[string]string{}
		gz, err := gzip.NewReader(bytes.NewReader(archive))
		require.NoError(t, err)
		tr := tar.NewReader(gz)
		for {
			header, err := tr.Next()
			if errors.Is(err, io.EOF) {
				break
			}
			require.NoError(t, err)
			data, err := io.ReadAll(tr)
			require.NoError(t, err)
			files[header.Name] = string(data)
		}
		require.Contains(t, files, tc.file, tc.revision)
		require.Equal(t, tc.head, strings.TrimSpace(files[".git/HEAD"]), tc.revision)
		require.NotContains(t, files[".git/config"], "token", "the token must not be stored in the archive")
	}
}

func TestGitLabArchiveReportsMissingGit(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "this-is-a-test-cookie-password-at-least-32-characters")
	t.Setenv("PATH", t.TempDir())
	h := newHandler()
	body, err := json.Marshal(gitlabArchiveRequest{
		BaseURL:            "https://gitlab.com",
		RepositoryFullName: "acme/web",
		Revision:           "main",
		AccessToken:        "token",
	})
	require.NoError(t, err)
	req := httptest.NewRequest(http.MethodPost, "/internal/gitlab/archive", bytes.NewReader(body))
	req.Header.Set("X-Go-Svc-Research-Token", serverCallToken())
	rec := httptest.NewRecorder()
	h.gitlabArchive(rec, req)

	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
	require.Contains(t, rec.Body.String(), `"gitlab_archive_unavailable"`)
}

func TestGitLabGitOutputTailKeepsEnd(t *testing.T) {
	require.Equal(t, "fatal: oops", gitlabGitOutputTail([]byte("  fatal: oops\n")))
	long := strings.Repeat("a", gitlabGitOutputTailBytes) + "END"
	tail := gitlabGitOutputTail([]byte(long))
	require.Len(t, tail, gitlabGitOutputTailBytes)
	require.True(t, strings.HasSuffix(tail, "END"))
}

func TestGitLabGitOutputTailRedactsRemote(t *testing.T) {
	base, err := url.Parse("https://gitlab.customer.corp/gitlab")
	require.NoError(t, err)
	cloneURL := gitlabCloneURL(base, "secret-team/payments")
	out := []byte("fatal: unable to access '" + cloneURL + "/': The requested URL returned error: 403\n" +
		"remote: gitlab.customer.corp denied secret-team/payments\n")
	tail := gitlabGitOutputTail(out, gitlabGitRedactions(base, cloneURL, "secret-team/payments")...)
	require.NotContains(t, tail, "gitlab.customer.corp")
	require.NotContains(t, tail, "secret-team")
	require.Contains(t, tail, "returned error: 403")
}

func TestGitLabGitOutputTailStaysValidUTF8(t *testing.T) {
	// Each "機" is 3 bytes, so a 512-byte cut lands inside a rune.
	tail := gitlabGitOutputTail([]byte("x" + strings.Repeat("機", gitlabGitOutputTailBytes)))
	require.True(t, utf8.ValidString(tail))
	require.LessOrEqual(t, len(tail), gitlabGitOutputTailBytes)
	require.True(t, utf8.ValidString(gitlabGitOutputTail([]byte{'a', 0xff, 'b'})))
}

func setGitLabArchiveLimits(t *testing.T, workFiles int, workBytes int64, gitFiles int, gitBytes int64) {
	t.Helper()
	original := gitlabArchiveLimits
	gitlabArchiveLimits.workFiles = workFiles
	gitlabArchiveLimits.workBytes = workBytes
	gitlabArchiveLimits.gitFiles = gitFiles
	gitlabArchiveLimits.gitBytes = gitBytes
	t.Cleanup(func() { gitlabArchiveLimits = original })
}

func writeGitLabArchiveTestFile(t *testing.T, path string, size int) {
	t.Helper()
	require.NoError(t, os.MkdirAll(filepath.Dir(path), 0o755))
	require.NoError(t, os.WriteFile(path, bytes.Repeat([]byte("x"), size), 0o644))
}

func TestBuildGitLabArchiveCountsGitApartFromWorkTree(t *testing.T) {
	root := t.TempDir()
	writeGitLabArchiveTestFile(t, filepath.Join(root, ".git", "objects", "pack", "pack-1.pack"), 800)
	writeGitLabArchiveTestFile(t, filepath.Join(root, "messages.json"), 800)
	// Each part fits its own 1000-byte budget, although together they do not.
	setGitLabArchiveLimits(t, 10, 1000, 10, 1000)
	_, count, err := buildGitLabArchive(root)
	require.NoError(t, err)
	require.Equal(t, 2, count)
}

func TestBuildGitLabArchiveReportsWhichPartIsTooLarge(t *testing.T) {
	for _, tc := range []struct {
		name    string
		file    string
		history bool
	}{
		{"history", filepath.Join(".git", "objects", "pack", "pack-1.pack"), true},
		{"work tree", filepath.Join("assets", "big.bin"), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			root := t.TempDir()
			writeGitLabArchiveTestFile(t, filepath.Join(root, tc.file), 2000)
			setGitLabArchiveLimits(t, 10, 1000, 10, 1000)
			_, _, err := buildGitLabArchive(root)
			var tooLarge *gitlabArchiveTooLargeError
			require.ErrorAs(t, err, &tooLarge)
			require.Equal(t, tc.history, tooLarge.history)
		})
	}
}

func TestBuildGitLabArchiveLimitsFileCountPerPart(t *testing.T) {
	root := t.TempDir()
	for i := range 3 {
		writeGitLabArchiveTestFile(t, filepath.Join(root, ".git", "refs", fmt.Sprintf("r%d", i)), 1)
	}
	setGitLabArchiveLimits(t, 10, 1000, 2, 1000)
	_, _, err := buildGitLabArchive(root)
	var tooLarge *gitlabArchiveTooLargeError
	require.ErrorAs(t, err, &tooLarge)
	require.True(t, tooLarge.history)
}

func TestIsGitLabArchiveGitPath(t *testing.T) {
	require.True(t, isGitLabArchiveGitPath(".git/HEAD"))
	require.False(t, isGitLabArchiveGitPath(".github/workflows/ci.yml"))
	require.False(t, isGitLabArchiveGitPath("docs/.git/HEAD"))
	require.False(t, isGitLabArchiveGitPath(".gitignore"))
}

func TestGitLabArchiveTooLargeMessage(t *testing.T) {
	require.Contains(t, gitlabArchiveTooLargeMessage(&gitlabArchiveTooLargeError{history: true}), "history")
	require.Contains(t, gitlabArchiveTooLargeMessage(&gitlabArchiveTooLargeError{}), "5000 files")
}

// gitlabArchiveTestRemote serves a bare repository built by setup over git's
// smart HTTP protocol, as "acme/web".
func gitlabArchiveTestRemote(t *testing.T, setup func(work string, run func(args ...string))) *url.URL {
	t.Helper()
	gitPath, err := exec.LookPath("git")
	if err != nil {
		t.Skip("git is not installed")
	}
	allowPrivateGitLabHost(t)
	root := t.TempDir()
	work := filepath.Join(root, "work")
	require.NoError(t, os.MkdirAll(work, 0o755))
	run := func(dir string, args ...string) {
		t.Helper()
		cmd := exec.Command(gitPath, args...)
		cmd.Dir = dir
		cmd.Env = append(os.Environ(),
			"GIT_AUTHOR_NAME=test", "GIT_AUTHOR_EMAIL=test@example.com",
			"GIT_COMMITTER_NAME=test", "GIT_COMMITTER_EMAIL=test@example.com",
		)
		out, err := cmd.CombinedOutput()
		require.NoError(t, err, string(out))
	}
	run(work, "init", "-q", "-b", "main")
	setup(work, func(args ...string) { run(work, args...) })
	run(root, "clone", "-q", "--bare", work, filepath.Join(root, "acme", "web.git"))
	server := httptest.NewServer(&cgi.Handler{
		Path: gitPath,
		Args: []string{"http-backend"},
		Env:  []string{"GIT_PROJECT_ROOT=" + root, "GIT_HTTP_EXPORT_ALL=1"},
	})
	t.Cleanup(server.Close)
	base, err := url.Parse(server.URL)
	require.NoError(t, err)
	return base
}

func gitlabArchiveTestFiles(t *testing.T, archive []byte) map[string]string {
	t.Helper()
	gz, err := gzip.NewReader(bytes.NewReader(archive))
	require.NoError(t, err)
	tr := tar.NewReader(gz)
	files := map[string]string{}
	for {
		header, err := tr.Next()
		if errors.Is(err, io.EOF) {
			return files
		}
		require.NoError(t, err)
		data, err := io.ReadAll(tr)
		require.NoError(t, err)
		files[header.Name] = string(data)
	}
}

// historyHeavyRemote has a large file in an older commit only, so a deep
// clone's pack is large while a depth-1 clone's is small.
func historyHeavyRemote(t *testing.T) *url.URL {
	return gitlabArchiveTestRemote(t, func(work string, run func(args ...string)) {
		noise := make([]byte, 64<<10)
		_, err := cryptorand.Read(noise) // random bytes do not compress
		require.NoError(t, err)
		require.NoError(t, os.WriteFile(filepath.Join(work, "big.bin"), noise, 0o644))
		run("add", ".")
		run("commit", "-q", "-m", "big")
		require.NoError(t, os.Remove(filepath.Join(work, "big.bin")))
		require.NoError(t, os.WriteFile(filepath.Join(work, "main.txt"), []byte("main"), 0o644))
		run("add", "-A")
		run("commit", "-q", "-m", "small")
	})
}

func TestArchiveGitLabRepositoryFallsBackToDepthOneWhenHistoryIsTooLarge(t *testing.T) {
	base := historyHeavyRemote(t)
	setGitLabArchiveLimits(t, gitlabArchiveMaxFiles, gitlabArchiveMaxBytes, gitlabArchiveGitMaxFiles, 32<<10)
	req := gitlabArchiveRequest{RepositoryFullName: "acme/web", Revision: "main", AccessToken: "token"}

	archive, _, depth, err := archiveGitLabRepository(context.Background(), base, req, 50)
	require.NoError(t, err)
	require.Equal(t, 1, depth)
	files := gitlabArchiveTestFiles(t, archive)
	require.Equal(t, "main", files["main.txt"])
	require.Equal(t, "ref: refs/heads/main", strings.TrimSpace(files[".git/HEAD"]))
	for name := range files {
		require.False(t, strings.HasPrefix(name, ".git/hooks/"), "sample hooks must not be archived: %s", name)
	}
}

func TestArchiveGitLabRepositoryKeepsRequestedDepthWhenHistoryFits(t *testing.T) {
	base := historyHeavyRemote(t)
	req := gitlabArchiveRequest{RepositoryFullName: "acme/web", Revision: "main", AccessToken: "token"}

	_, _, depth, err := archiveGitLabRepository(context.Background(), base, req, 50)
	require.NoError(t, err)
	require.Equal(t, gitlabCloneDepthMax, depth)
}

func TestArchiveGitLabRepositoryDoesNotRetryWhenWorkTreeIsTooLarge(t *testing.T) {
	base := historyHeavyRemote(t)
	setGitLabArchiveLimits(t, gitlabArchiveMaxFiles, 1, gitlabArchiveGitMaxFiles, gitlabArchiveGitMaxBytes)
	req := gitlabArchiveRequest{RepositoryFullName: "acme/web", Revision: "main", AccessToken: "token"}

	_, _, _, err := archiveGitLabRepository(context.Background(), base, req, 50)
	var tooLarge *gitlabArchiveTooLargeError
	require.ErrorAs(t, err, &tooLarge)
	require.False(t, tooLarge.history)
}
