package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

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
	require.Equal(t, "forbidden", line["error_code"])
	require.Equal(t, "org_1", line["organization_id"])
	require.Equal(t, "tok_1", line["token_id"])
	require.Equal(t, "req_1", line["request_id"])
	encoded, err := json.Marshal(line)
	require.NoError(t, err)
	require.NotContains(t, string(encoded), "secret-name")
	require.NotContains(t, string(encoded), "hl_test")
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
	require.Equal(t, "authentication_unavailable", line["error_code"])
	require.Equal(t, "database is down", line["auth_error"])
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
	require.Equal(t, "not_found", line["error_code"])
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
