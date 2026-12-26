package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

// captureAccessLog swaps the default logger for one writing JSON at debug level, and returns the
// lines written. The test must not run in parallel.
func captureAccessLog(t *testing.T) func() []map[string]any {
	t.Helper()
	var buf bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, &slog.HandlerOptions{Level: slog.LevelDebug})))
	t.Cleanup(func() { slog.SetDefault(previous) })
	return func() []map[string]any {
		var lines []map[string]any
		for _, raw := range strings.Split(strings.TrimSpace(buf.String()), "\n") {
			if raw == "" {
				continue
			}
			var line map[string]any
			require.NoError(t, json.Unmarshal([]byte(raw), &line))
			lines = append(lines, line)
		}
		return lines
	}
}

func accessLine(t *testing.T, lines []map[string]any) map[string]any {
	t.Helper()
	for _, line := range lines {
		if _, ok := line["duration_ms"]; ok {
			return line
		}
	}
	t.Fatalf("no access line in %v", lines)
	return nil
}

func TestRequestLogRecordsErrorCodeAndCaller(t *testing.T) {
	lines := captureAccessLog(t)
	handler := newHandler(authFunc(func(context.Context, string) (principal, error) {
		return principal{TokenID: "tok_1", UserID: "user_1", OrganizationID: "org_1", Permissions: []string{}}, nil
	}))

	req := httptest.NewRequest(http.MethodGet, "/v1/projects?search=secret-name", nil)
	req.Header.Set("X-Api-Key", "hl_test")
	req.Header.Set("X-Request-Id", "req_1")
	handler.ServeHTTP(httptest.NewRecorder(), req)

	line := accessLine(t, lines())
	require.Equal(t, "WARN", line["level"])
	require.Equal(t, "/v1/projects", line["route"])
	require.EqualValues(t, http.StatusForbidden, line["status"])
	require.Equal(t, "forbidden", line["code"])
	require.Equal(t, "org_1", line["organization_id"])
	require.Equal(t, "tok_1", line["credential_id"])
	require.Equal(t, "req_1", line["request_id"])
	encoded, err := json.Marshal(line)
	require.NoError(t, err)
	require.NotContains(t, string(encoded), "secret-name")
	require.NotContains(t, string(encoded), "hl_test")
}

func TestRequestLogNamesTheProject(t *testing.T) {
	const projectID = "project_11111111-1111-4111-8111-111111111111"
	lines := captureAccessLog(t)
	handler := newHandler(authFunc(func(context.Context, string) (principal, error) {
		return principal{TokenID: "tok_1", UserID: "user_1", OrganizationID: "org_1", Permissions: []string{}}, nil
	}))

	req := httptest.NewRequest(http.MethodGet, "/v1/projects/"+projectID+"/strings", nil)
	req.Header.Set("X-Api-Key", "hl_test")
	handler.ServeHTTP(httptest.NewRecorder(), req)

	line := accessLine(t, lines())
	require.Equal(t, projectID, line["project_id"])
	require.Equal(t, "org_1", line["organization_id"])
}

func TestRequestLogAuthenticationOutage(t *testing.T) {
	lines := captureAccessLog(t)
	handler := newHandler(authFunc(func(context.Context, string) (principal, error) {
		return principal{}, errors.New("database is down")
	}))

	req := httptest.NewRequest(http.MethodGet, "/v1/me", nil)
	req.Header.Set("X-Api-Key", "hl_test")
	handler.ServeHTTP(httptest.NewRecorder(), req)

	line := accessLine(t, lines())
	require.Equal(t, "ERROR", line["level"])
	require.EqualValues(t, http.StatusServiceUnavailable, line["status"])
	require.Equal(t, "authentication_unavailable", line["code"])
	require.Equal(t, "database is down", line["error"])
}

func TestRequestLogHidesUnmatchedPaths(t *testing.T) {
	lines := captureAccessLog(t)
	handler := newHandler(nil)

	handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/private/customer-file.md", nil))
	handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/health", nil))

	all := lines()
	require.Len(t, all, 1, "health checks are not logged")
	line := accessLine(t, all)
	require.Equal(t, "unmatched", line["route"])
	require.Equal(t, "not_found", line["code"])
	require.NotContains(t, line["msg"], "customer-file")
}

func TestRequestLogRecordsPanics(t *testing.T) {
	lines := captureAccessLog(t)
	handler := requestLogMiddleware(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		panic("boom")
	}))

	require.PanicsWithValue(t, http.ErrAbortHandler, func() {
		handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/v1/me", nil))
	})

	line := accessLine(t, lines())
	require.Equal(t, "ERROR", line["level"])
	require.EqualValues(t, http.StatusInternalServerError, line["status"])
	require.Equal(t, "boom", line["panic"])
}

func TestRequestLogCarriesFailureCause(t *testing.T) {
	serve := func(t *testing.T, handle http.HandlerFunc) map[string]any {
		t.Helper()
		lines := captureAccessLog(t)
		requestLogMiddleware(handle).ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/v1/me", nil))
		all := lines()
		require.Len(t, all, 1, "the cause is on the access line, not on a line of its own")
		return accessLine(t, all)
	}

	t.Run("store error", func(t *testing.T) {
		line := serve(t, func(w http.ResponseWriter, _ *http.Request) {
			writeStoreError(w, &pgconn.PgError{Severity: "ERROR", Code: "57014", Message: "canceling statement"}, "list glossary terms")
		})
		require.Equal(t, "ERROR", line["level"])
		require.Equal(t, "store_request_failed", line["event"])
		require.Equal(t, "list_glossary_terms", line["phase"])
		require.Equal(t, "service_unavailable", line["code"])
		require.Equal(t, "57014", line["pg_code"])
		require.Contains(t, line["error"], "canceling statement")
	})

	t.Run("mapped 5xx", func(t *testing.T) {
		line := serve(t, func(w http.ResponseWriter, _ *http.Request) {
			writeProjectAdminStoreError(w, fmt.Errorf("%w: %w", errProjectLimitCheck, errors.New("autumn is down")), "create project")
		})
		require.Equal(t, "workspace_resource_limit_check_failed", line["code"])
		require.Contains(t, line["error"], "autumn is down")
	})

	t.Run("mapped 4xx has no failure", func(t *testing.T) {
		line := serve(t, func(w http.ResponseWriter, _ *http.Request) {
			writeProjectAdminStoreError(w, errProjectLimitReached, "create project")
		})
		require.Equal(t, "WARN", line["level"])
		require.NotContains(t, line, "event")
	})

	t.Run("platform error hides the URL", func(t *testing.T) {
		line := serve(t, func(w http.ResponseWriter, _ *http.Request) {
			err := &url.Error{Op: "Get", URL: "https://app.test/x?path=secret.json", Err: errors.New("connection refused")}
			logRequestFailure(w, "platform_request_failed", "send", platformError(err))
			writeError(w, http.StatusServiceUnavailable, "public_api_unavailable", "Unavailable")
		})
		require.Equal(t, "Get: connection refused", line["error"])
	})
}
