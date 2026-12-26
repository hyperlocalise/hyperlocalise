package servicelog

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// captureLog swaps the default logger. The test must not run in parallel.
func captureLog(t *testing.T) *bytes.Buffer {
	t.Helper()
	var buf bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, &slog.HandlerOptions{Level: slog.LevelDebug})))
	t.Cleanup(func() { slog.SetDefault(previous) })
	return &buf
}

func serve(options Options, pattern, path string, handler http.HandlerFunc) {
	mux := http.NewServeMux()
	mux.HandleFunc(pattern, handler)
	options.Middleware(mux).ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, path, nil))
}

func TestRouteFromPattern(t *testing.T) {
	tests := []struct {
		pattern string
		want    string
	}{
		{pattern: "", want: UnmatchedRoute},
		{pattern: "/", want: UnmatchedRoute},
		{pattern: "/v1/orgs/{organizationSlug}/dictionaries", want: "/v1/orgs/{organizationSlug}/dictionaries"},
		{pattern: "GET /v1/orgs/{organizationSlug}/dictionaries", want: "/v1/orgs/{organizationSlug}/dictionaries"},
		{pattern: "POST /v1/validate/segment", want: "/v1/validate/segment"},
		{pattern: "GET example.com/v1/orgs/{organizationSlug}/dictionaries", want: "example.com/v1/orgs/{organizationSlug}/dictionaries"},
	}
	for _, tc := range tests {
		require.Equal(t, tc.want, RouteFromPattern(tc.pattern), tc.pattern)
	}
}

func TestMiddlewareWritesOneLine(t *testing.T) {
	buf := captureLog(t)

	serve(Options{}, "GET /v1/projects/{projectId}", "/v1/projects/secret-project?search=secret-text", func(w http.ResponseWriter, r *http.Request) {
		Note(r, "organization_id", "org_1")
		NoteCode(w, "conflict")
		NoteCode(w, "second_code")
		w.WriteHeader(http.StatusConflict)
		_, _ = w.Write([]byte("12345"))
	})

	entry := decodeLogLine(t, buf)
	require.Regexp(t, `^GET /v1/projects/\{projectId\} 409 \d+ms code=conflict$`, entry["msg"])
	require.Equal(t, "WARN", entry["level"])
	require.Equal(t, "/v1/projects/{projectId}", entry["route"])
	require.EqualValues(t, http.StatusConflict, entry["status"])
	require.EqualValues(t, 5, entry["bytes"])
	require.Equal(t, "conflict", entry["code"])
	require.Equal(t, "org_1", entry["organization_id"])
	require.NotContains(t, entry, "path", "the path is only logged by a service that bounds it")
	require.NotContains(t, buf.String(), "secret")
}

func TestMiddlewareAttachesFailure(t *testing.T) {
	buf := captureLog(t)

	serve(Options{Path: func(string) string { return "/bounded" }}, "GET /v1/jobs", "/v1/jobs", func(w http.ResponseWriter, r *http.Request) {
		Fail(r, "jobs_failed", "list", errors.New("connection refused: db"), "status", 500)
		w.WriteHeader(http.StatusInternalServerError)
	})

	entry := decodeLogLine(t, buf)
	require.Equal(t, "ERROR", entry["level"])
	require.Equal(t, "jobs_failed", entry["event"])
	require.Equal(t, "list", entry["phase"])
	require.Equal(t, "/bounded", entry["path"])
	require.Contains(t, entry["msg"], "jobs_failed phase=list error=connection refused: db")
}

func TestMiddlewareLevels(t *testing.T) {
	quiet := Options{SuccessLevel: func(string) slog.Level { return slog.LevelDebug }}
	for _, tc := range []struct {
		options Options
		status  int
		want    string
	}{
		{Options{}, http.StatusSwitchingProtocols, "INFO"},
		{Options{}, http.StatusOK, "INFO"},
		{Options{}, http.StatusNotFound, "WARN"},
		{Options{}, http.StatusNotImplemented, "WARN"},
		{Options{}, http.StatusServiceUnavailable, "ERROR"},
		{quiet, http.StatusOK, "DEBUG"},
		{quiet, http.StatusServiceUnavailable, "ERROR"},
	} {
		buf := captureLog(t)
		serve(tc.options, "GET /v1/jobs", "/v1/jobs", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(tc.status) })
		entry := decodeLogLine(t, buf)
		require.Equal(t, tc.want, entry["level"], tc.status)
		require.EqualValues(t, tc.status, entry["status"])
	}
}

func TestMiddlewareRecordsClientGone(t *testing.T) {
	canceled, cancel := context.WithCancel(t.Context())
	cancel()
	expired, stop := context.WithDeadline(t.Context(), time.Unix(0, 0))
	defer stop()

	for name, tc := range map[string]struct {
		ctx    context.Context
		status int
		want   int
		level  string
	}{
		"left, 500":     {canceled, http.StatusInternalServerError, StatusClientClosedRequest, "WARN"},
		"left, 503":     {canceled, http.StatusServiceUnavailable, StatusClientClosedRequest, "WARN"},
		"left, 404":     {canceled, http.StatusNotFound, http.StatusNotFound, "WARN"},
		"deadline, 503": {expired, http.StatusServiceUnavailable, http.StatusServiceUnavailable, "ERROR"},
		"waiting, 500":  {t.Context(), http.StatusInternalServerError, http.StatusInternalServerError, "ERROR"},
	} {
		t.Run(name, func(t *testing.T) {
			buf := captureLog(t)
			response := httptest.NewRecorder()
			handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				Fail(r, "jobs_failed", "list", errors.New("query stopped"))
				w.WriteHeader(tc.status)
			})
			Options{}.Middleware(handler).ServeHTTP(response, httptest.NewRequestWithContext(tc.ctx, http.MethodGet, "/v1/jobs", nil))

			entry := decodeLogLine(t, buf)
			require.Equal(t, tc.want, response.Code, "outer middleware reads the same status")
			require.EqualValues(t, tc.want, entry["status"])
			require.Equal(t, tc.level, entry["level"])
			require.Equal(t, "query stopped", entry["error"])
		})
	}
}

func TestRequestID(t *testing.T) {
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	require.Empty(t, RequestID(r))
	for _, header := range []string{"X-Amzn-Trace-Id", "X-Request-Id", "X-Vercel-Id"} {
		r.Header.Set(header, header)
		require.Equal(t, header, RequestID(r))
	}
}
