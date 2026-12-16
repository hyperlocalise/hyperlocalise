package main

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"runtime/debug"
	"strings"
	"time"
)

// Every request except /health ends in one access line: method, route, status, duration, the
// error code the handler answered with, and the caller once authenticated. Handlers add facts
// with noteRequest. The raw path and query are never logged: they carry file paths, locales,
// search text and other caller input; the route pattern names the endpoint instead.

type requestLogStateKey struct{}

type requestLogState struct {
	status    int
	bytes     int64
	errorCode string
	notes     []any
}

func requestLogStateFrom(r *http.Request) *requestLogState {
	if r == nil {
		return nil
	}
	state, _ := r.Context().Value(requestLogStateKey{}).(*requestLogState)
	return state
}

// noteRequest attaches operational facts to this request's access line: ids, counts, reasons,
// upstream statuses. Do not pass customer text, file contents, source paths or tokens.
func noteRequest(r *http.Request, attrs ...any) {
	if state := requestLogStateFrom(r); state != nil && len(attrs) > 0 {
		state.notes = append(state.notes, attrs...)
	}
}

// errorCodeRecorder is implemented by the access log's writer, so writeError can name the code it
// answered with without every handler passing the request along.
type errorCodeRecorder interface {
	recordErrorCode(code string)
}

type accessLogWriter struct {
	http.ResponseWriter
	state       *requestLogState
	wroteHeader bool
}

func (w *accessLogWriter) WriteHeader(code int) {
	if !w.wroteHeader && code >= http.StatusOK {
		w.state.status = code
		w.wroteHeader = true
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *accessLogWriter) Write(b []byte) (int, error) {
	if !w.wroteHeader {
		w.state.status = http.StatusOK
		w.wroteHeader = true
	}
	n, err := w.ResponseWriter.Write(b)
	w.state.bytes += int64(n)
	return n, err
}

func (w *accessLogWriter) Flush() {
	if f, ok := w.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}

// Unwrap lets http.ResponseController reach the connection, for extended write deadlines.
func (w *accessLogWriter) Unwrap() http.ResponseWriter {
	return w.ResponseWriter
}

func (w *accessLogWriter) recordErrorCode(code string) {
	if w.state.errorCode == "" {
		w.state.errorCode = code
	}
}

func requestID(r *http.Request) string {
	for _, name := range []string{"X-Request-Id", "X-Vercel-Id", "X-Amzn-Trace-Id"} {
		if id := strings.TrimSpace(r.Header.Get(name)); id != "" {
			return id
		}
	}
	return ""
}

func requestLogMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/health" {
			next.ServeHTTP(w, r)
			return
		}
		state := &requestLogState{}
		logged := r.WithContext(context.WithValue(r.Context(), requestLogStateKey{}, state))
		writer := &accessLogWriter{ResponseWriter: w, state: state}
		started := time.Now()
		defer func() {
			recovered := recover()
			if recovered != nil && recovered != http.ErrAbortHandler {
				state.status = http.StatusInternalServerError
				noteRequest(logged, "panic", fmt.Sprint(recovered), "stack", string(debug.Stack()))
			}
			logRequest(logged, state, time.Since(started))
			if recovered != nil {
				// The panic is logged above; ErrAbortHandler stops net/http logging it again.
				panic(http.ErrAbortHandler)
			}
		}()
		next.ServeHTTP(writer, logged)
	})
}

func logRequest(r *http.Request, state *requestLogState, duration time.Duration) {
	status := state.status
	if status == 0 {
		// The handler wrote nothing; net/http answers 200 with an empty body.
		status = http.StatusOK
	}
	route := requestRoute(r)
	attrs := []any{
		"method", r.Method,
		"route", route,
		"status", status,
		"duration_ms", duration.Milliseconds(),
		"bytes", state.bytes,
	}
	if id := requestID(r); id != "" {
		attrs = append(attrs, "request_id", id)
	}
	if state.errorCode != "" {
		attrs = append(attrs, "error_code", state.errorCode)
	}
	if r.Context().Err() != nil {
		attrs = append(attrs, "client_gone", true)
	}
	attrs = append(attrs, state.notes...)

	message := fmt.Sprintf("%s %s %d %dms", r.Method, route, status, duration.Milliseconds())
	if state.errorCode != "" {
		message += " " + state.errorCode
	}
	slog.Log(r.Context(), accessLogLevel(route, status), message, attrs...)
}

// requestRoute is the matched pattern without its method, or "unmatched" for a path no route
// claims, so a mistyped or probing path is not logged as given.
func requestRoute(r *http.Request) string {
	pattern := r.Pattern
	if _, path, ok := strings.Cut(pattern, " "); ok {
		pattern = path
	}
	if pattern == "" || pattern == "/" {
		return "unmatched"
	}
	return pattern
}

func accessLogLevel(route string, status int) slog.Level {
	switch {
	case status >= http.StatusInternalServerError:
		return slog.LevelError
	case status >= http.StatusBadRequest:
		return slog.LevelWarn
	case strings.HasPrefix(route, "/ota/") || strings.HasPrefix(route, "/ofrep/"):
		// Apps poll these unauthenticated routes at volume; their successes are debug.
		return slog.LevelDebug
	default:
		return slog.LevelInfo
	}
}
