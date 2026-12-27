package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

type writeDeadlineRecorder struct {
	http.ResponseWriter
	deadline time.Time
}

func (w *writeDeadlineRecorder) SetWriteDeadline(deadline time.Time) error {
	w.deadline = deadline
	return nil
}

type trackingFlusher struct {
	http.ResponseWriter
	flushes int
}

func (t *trackingFlusher) Flush() {
	t.flushes++
}

func TestStatusRecorderForwardsFlush(t *testing.T) {
	inner := &trackingFlusher{ResponseWriter: httptest.NewRecorder()}
	wrapped := &servicelog.ResponseRecorder{ResponseWriter: inner}
	_, ok := any(wrapped).(http.Flusher)
	require.True(t, ok)
	wrapped.Flush()
	require.Equal(t, 1, inner.flushes)
}

func TestStatusRecorderUnwrapsWriteDeadline(t *testing.T) {
	inner := &writeDeadlineRecorder{}
	wrapped := &servicelog.ResponseRecorder{ResponseWriter: &servicelog.ResponseRecorder{ResponseWriter: inner}}
	deadline := time.Now().Add(time.Minute)

	require.NoError(t, http.NewResponseController(wrapped).SetWriteDeadline(deadline))
	require.Equal(t, deadline, inner.deadline)
}

func TestStatusRecorderWriteDeadlineSurvivesServerTimeout(t *testing.T) {
	for _, tc := range []struct {
		name   string
		extend bool
		wantOK bool
	}{
		{name: "extends past server write timeout", extend: true, wantOK: true},
		{name: "keeps server write timeout", extend: false, wantOK: false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			handler := tracingMiddleware(requestLogMiddleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				if tc.extend {
					require.NoError(t, http.NewResponseController(w).SetWriteDeadline(time.Now().Add(2*time.Second)))
				}
				time.Sleep(400 * time.Millisecond)
				_, err := w.Write([]byte("ok"))
				if tc.wantOK {
					require.NoError(t, err)
				}
			})))

			listener, err := net.Listen("tcp", "127.0.0.1:0")
			require.NoError(t, err)
			srv := &http.Server{Handler: handler, WriteTimeout: 150 * time.Millisecond}
			serveErr := make(chan error, 1)
			go func() {
				serveErr <- srv.Serve(listener)
			}()
			t.Cleanup(func() {
				_ = srv.Close()
				if err := <-serveErr; err != nil && !errors.Is(err, http.ErrServerClosed) {
					t.Errorf("server exited with unexpected error: %v", err)
				}
			})

			client := &http.Client{Timeout: 3 * time.Second}
			resp, err := client.Get("http://" + listener.Addr().String() + "/v1/validate/segment")
			if !tc.wantOK {
				require.Error(t, err)
				return
			}
			require.NoError(t, err)
			defer func() { _ = resp.Body.Close() }()
			require.Equal(t, http.StatusOK, resp.StatusCode)
			body, err := io.ReadAll(resp.Body)
			require.NoError(t, err)
			require.Equal(t, "ok", string(body))
		})
	}
}

func TestRequestLogMiddlewareRecordsStatus(t *testing.T) {
	var buf bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })

	handler := requestLogMiddleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":"unauthorized"}`))
	}))

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/v1/validate/segment", nil)
	req.Header.Set("X-Vercel-Id", "iad1::abc")
	handler.ServeHTTP(rec, req)

	require.Equal(t, http.StatusUnauthorized, rec.Code)

	var entry map[string]any
	require.NoError(t, json.Unmarshal(buf.Bytes(), &entry))
	require.True(t, strings.HasPrefix(entry["msg"].(string), "POST /v1/validate/segment 401 "))
	require.Equal(t, "POST", entry["method"])
	require.Equal(t, "/v1/validate/segment", entry["path"])
	require.Equal(t, float64(http.StatusUnauthorized), entry["status"])
	require.Equal(t, "iad1::abc", entry["request_id"])
	require.NotContains(t, buf.String(), "wos-session")
}

func TestRequestAccessLogCorrelatesWithRecordedSpan(t *testing.T) {
	rec := withTestSpanRecorder(t)

	var buf bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(newTestDatadogHandler(&buf)))
	t.Cleanup(func() { slog.SetDefault(previous) })

	mux := http.NewServeMux()
	mux.HandleFunc("POST /v1/validate/segment", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	handler := tracingMiddleware(requestLogMiddleware(mux))

	req := httptest.NewRequest(http.MethodPost, "/v1/validate/segment", nil)
	handler.ServeHTTP(httptest.NewRecorder(), req)

	spans := rec.Ended()
	require.Len(t, spans, 1)
	require.Equal(t, "POST /v1/validate/segment", spans[0].Name())
	require.Equal(t, "/v1/validate/segment", requireSpanStringAttr(t, spans[0], "http.route"))
	wantTraceID := spans[0].SpanContext().TraceID().String()
	wantSpanID := spans[0].SpanContext().SpanID().String()

	entry := findLogEntryPrefix(t, &buf, "POST /v1/validate/segment 200 ")
	require.Equal(t, wantTraceID, entry["dd.trace_id"])
	require.Equal(t, wantSpanID, entry["dd.span_id"])
	require.Equal(t, "go-svc", entry["dd.service"])
}

func TestRequestAccessLogPathBounding(t *testing.T) {
	tests := []struct {
		name       string
		method     string
		path       string
		wantLogged string
	}{
		{
			name:       "unbounded route keeps full public path",
			method:     http.MethodPost,
			path:       "/v1/validate/segment",
			wantLogged: "/v1/validate/segment",
		},
		{
			name:       "bounded org route keeps prefix and bounding",
			method:     http.MethodGet,
			path:       "/v1/orgs/acme-corp/dictionaries",
			wantLogged: "/v1/orgs/{organizationSlug}/dictionaries/{resource}",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			rec := withTestSpanRecorder(t)

			var buf bytes.Buffer
			previous := slog.Default()
			slog.SetDefault(slog.New(newTestDatadogHandler(&buf)))
			t.Cleanup(func() { slog.SetDefault(previous) })

			mux := http.NewServeMux()
			mux.HandleFunc("POST /v1/validate/segment", func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(http.StatusOK)
			})
			mux.HandleFunc("GET /v1/orgs/{organizationSlug}/dictionaries", func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(http.StatusOK)
			})
			handler := tracingMiddleware(requestLogMiddleware(mux))

			req := httptest.NewRequest(tc.method, tc.path, nil)
			handler.ServeHTTP(httptest.NewRecorder(), req)

			spans := rec.Ended()
			require.Len(t, spans, 1)
			wantTraceID := spans[0].SpanContext().TraceID().String()
			wantSpanID := spans[0].SpanContext().SpanID().String()

			entry := findLogEntryPrefix(t, &buf, tc.method+" ")
			require.Contains(t, entry["msg"], " 200 ")
			require.Equal(t, tc.wantLogged, entry["path"])
			require.NotContains(t, entry["path"], "acme-corp")
			require.Equal(t, wantTraceID, entry["dd.trace_id"])
			require.Equal(t, wantSpanID, entry["dd.span_id"])
		})
	}
}

func TestRequestLogMiddlewarePreservesMuxPatternForTracing(t *testing.T) {
	rec := withTestSpanRecorder(t)
	mux := http.NewServeMux()
	mux.HandleFunc("POST /v1/validate/segment", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	handler := tracingMiddleware(requestLogMiddleware(corsMiddleware(mux)))

	req := httptest.NewRequest(http.MethodPost, "/v1/validate/segment", nil)
	handler.ServeHTTP(httptest.NewRecorder(), req)

	spans := rec.Ended()
	require.Len(t, spans, 1)
	require.Equal(t, "POST /v1/validate/segment", spans[0].Name())
	require.Equal(t, "/v1/validate/segment", requireSpanStringAttr(t, spans[0], "http.route"))
}

func TestRequestLogMiddlewareSkipsHealth(t *testing.T) {
	var buf bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })

	handler := requestLogMiddleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	handler.ServeHTTP(rec, req)

	require.Equal(t, http.StatusOK, rec.Code)
	require.Empty(t, buf.String())
}

func TestRequestLogCarriesHandlerOutcome(t *testing.T) {
	var buf bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })

	mux := http.NewServeMux()
	mux.HandleFunc("GET /v1/orgs/{organizationSlug}/projects/{projectId}/files/detail/cat/queue", func(w http.ResponseWriter, r *http.Request) {
		noteRequest(r,
			"queue_kind", "text",
			"target_locale", "de-DE",
			"queue_filter", "all",
			"segments", 20,
			"total", 140,
		)
		logRequestFailure(r, "editor_cat_request_failed", "handle", editorCatFailure(404, "project_not_found", "Project not found"),
			"status", 404, "code", "project_not_found")
		w.WriteHeader(http.StatusNotFound)
	})
	handler := requestLogMiddleware(mux)

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/v1/orgs/acme/projects/project_1/files/detail/cat/queue?sourcePath=lang/en-US.json&search=hello", nil)
	handler.ServeHTTP(rec, req)

	require.Equal(t, http.StatusNotFound, rec.Code)
	lines := strings.Split(strings.TrimSpace(buf.String()), "\n")
	require.Len(t, lines, 1)

	var entry map[string]any
	require.NoError(t, json.Unmarshal([]byte(lines[0]), &entry))
	message := entry["msg"].(string)
	require.Contains(t, message, "GET /v1/orgs/{organizationSlug}/projects/{projectId}/files/detail/cat/queue 404 ")
	require.Contains(t, message, "editor_cat_request_failed")
	require.Contains(t, message, "phase=handle")
	require.Contains(t, message, "code=project_not_found")
	require.Contains(t, message, "queue_filter=all")
	require.Contains(t, message, "target_locale=de-DE")
	require.Contains(t, message, "segments=20")
	require.Contains(t, message, "total=140")
	require.NotContains(t, message, "lang/en-US.json")
	require.NotContains(t, message, "hello")
	require.NotContains(t, message, "acme")
	require.Equal(t, "WARN", entry["level"])
	require.Equal(t, "project_not_found", entry["code"])
	require.Equal(t, float64(20), entry["segments"])
}

func findLogEntryPrefix(t *testing.T, buf *bytes.Buffer, prefix string) map[string]any {
	t.Helper()
	for line := range strings.SplitSeq(strings.TrimSpace(buf.String()), "\n") {
		if line == "" {
			continue
		}
		var entry map[string]any
		require.NoError(t, json.Unmarshal([]byte(line), &entry))
		message, _ := entry["msg"].(string)
		if strings.HasPrefix(message, prefix) {
			return entry
		}
	}
	t.Fatalf("no log line with prefix %q found in: %s", prefix, buf.String())
	return nil
}

type rowFunc func(dest ...any) error

func (f rowFunc) Scan(dest ...any) error { return f(dest...) }

// memberDB answers the one query that resolves a workspace member.
type memberDB struct{ dictionaryDB }

func (memberDB) QueryRow(context.Context, string, ...any) pgx.Row {
	return rowFunc(func(dest ...any) error {
		for i, value := range []string{"user-1", "org-1", "membership-1", "workos-org-1"} {
			*dest[i].(*string) = value
		}
		return nil
	})
}

func TestRequestLogNamesTheOrganizationAndProject(t *testing.T) {
	const projectID = "project_11111111-1111-4111-8111-111111111111"
	var buf bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })

	mux := http.NewServeMux()
	mux.HandleFunc("GET /v1/orgs/{organizationSlug}/projects/{projectId}", func(w http.ResponseWriter, r *http.Request) {
		logAuthOK(r, "workos-user-1")
		// The organization is named even when the person turns out not to have access to it.
		_, err := resolveOrganizationActor(r.Context(), memberDB{}, nil, AuthClaims{UserID: "workos-user-1"}, r.PathValue("organizationSlug"))
		require.Error(t, err)
		w.WriteHeader(http.StatusForbidden)
	})
	requestLogMiddleware(mux).ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/v1/orgs/acme/projects/"+projectID, nil))

	lines := strings.Split(strings.TrimSpace(buf.String()), "\n")
	var entry map[string]any
	require.NoError(t, json.Unmarshal([]byte(lines[len(lines)-1]), &entry))
	require.Equal(t, "org-1", entry["organization_id"])
	require.Equal(t, projectID, entry["project_id"])
	require.Equal(t, "workos-user-1", entry["user_id"])
}

func TestWriteJSONNamesTheErrorOnTheAccessLine(t *testing.T) {
	for _, tc := range []struct {
		name   string
		status int
		body   any
		noted  string
		want   any
	}{
		{name: "code", status: 503, body: map[string]string{"error": "service_unavailable", "message": "Anna"}, want: "service_unavailable"},
		{name: "code beside other fields", status: 409, body: map[string]any{"error": "conflict", "count": 2}, want: "conflict"},
		{name: "code the handler noted", status: 500, body: map[string]string{"error": "internal_error"}, noted: "disk_full", want: "disk_full"},
		{name: "success", status: 200, body: map[string]string{"error": "none"}, want: nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			buf := captureAccessLog(t)
			requestLogMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if tc.noted != "" {
					noteRequest(r, "code", tc.noted)
				}
				writeJSON(w, tc.status, tc.body)
			})).ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/v1/orgs/acme/iris/models", nil))

			require.Equal(t, tc.want, decodeLogLine(t, buf)["code"])
			require.NotContains(t, buf.String(), "Anna")
		})
	}
}

func captureAccessLog(t *testing.T) *bytes.Buffer {
	t.Helper()
	var buf bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })
	return &buf
}
