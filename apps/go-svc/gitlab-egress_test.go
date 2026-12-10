package main

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestValidateGitLabForwardRejectsPrivateHosts(t *testing.T) {
	t.Setenv("ALLOW_PRIVATE_GITLAB", "")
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
	t.Setenv("ALLOW_PRIVATE_GITLAB", "true")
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
	t.Setenv("ALLOW_PRIVATE_GITLAB", "true")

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
	t.Setenv("ALLOW_PRIVATE_GITLAB", "true")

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

func TestGitLabEgressAllowlistFromEnv(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "this-is-a-test-cookie-password-at-least-32-characters")
	t.Setenv("GITLAB_EGRESS_ALLOWLIST", "203.0.113.10, 203.0.113.11, not-an-ip")

	h := newHandler()
	req := httptest.NewRequest(http.MethodGet, "/internal/gitlab/egress", nil)
	req.Header.Set("X-Go-Svc-Research-Token", serverCallToken())
	rec := httptest.NewRecorder()
	h.gitlabEgress(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var out struct {
		Allowlist []string `json:"allowlist"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if len(out.Allowlist) != 2 || out.Allowlist[0] != "203.0.113.10" || out.Allowlist[1] != "203.0.113.11" {
		t.Fatalf("unexpected allowlist %v", out.Allowlist)
	}
}

func TestGitLabEgressRequiresServiceToken(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "this-is-a-test-cookie-password-at-least-32-characters")
	t.Setenv("GITLAB_EGRESS_ALLOWLIST", "203.0.113.10")
	h := newHandler()
	req := httptest.NewRequest(http.MethodGet, "/internal/gitlab/egress", nil)
	rec := httptest.NewRecorder()
	h.gitlabEgress(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", rec.Code)
	}
}

func TestGitLabEgressRejectsEmptyAllowlist(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "this-is-a-test-cookie-password-at-least-32-characters")
	t.Setenv("GITLAB_EGRESS_ALLOWLIST", "not-an-ip")
	h := newHandler()
	req := httptest.NewRequest(http.MethodGet, "/internal/gitlab/egress", nil)
	req.Header.Set("X-Go-Svc-Research-Token", serverCallToken())
	rec := httptest.NewRecorder()
	h.gitlabEgress(rec, req)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestSplitGitLabEgressAddresses(t *testing.T) {
	got := splitGitLabEgressAddresses(" 203.0.113.10, , 198.51.100.8, junk ")
	if len(got) != 2 || got[0] != "203.0.113.10" || got[1] != "198.51.100.8" {
		t.Fatalf("unexpected split %v", got)
	}
}

func TestValidateGitLabArchive(t *testing.T) {
	t.Setenv("ALLOW_PRIVATE_GITLAB", "true")
	depth, err := validateGitLabArchive(gitlabArchiveRequest{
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
	if _, err := validateGitLabArchive(gitlabArchiveRequest{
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
