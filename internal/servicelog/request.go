package servicelog

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"runtime/debug"
	"strings"
	"time"
)

const (
	// UnmatchedRoute names a request no route claims, so its path is not logged as given.
	UnmatchedRoute = "unmatched"

	// StatusClientClosedRequest is recorded in place of a 5xx when the client left before the
	// answer. The number is nginx's. The client never reads it.
	StatusClientClosedRequest = 499

	healthPath = "/health"
)

// Options adapts the access line to a service.
type Options struct {
	// Path returns a path that is safe to log. It is logged as "path", and names the route of a
	// request no pattern matched. Without it the path is not logged.
	Path func(path string) string
	// SuccessLevel is the level of a request answered below 400. The default is info.
	SuccessLevel func(route string) slog.Level
}

// Note attaches operational facts to this request's access line: ids, counts, reasons,
// upstream statuses. The first value noted for a key is the one logged.
func Note(r *http.Request, attrs ...any) {
	if r != nil {
		NoteContext(r.Context(), attrs...)
	}
}

// accessWriter carries the request, so an error writer that only has the response can add to the
// access line.
type accessWriter struct {
	*ResponseRecorder
	request *http.Request
}

// WriteHeader keeps a request the client gave up on from counting as a server error: leaving
// cancels the handler's queries, and the handler reports that as a 5xx. A deadline is not a client
// leaving, so it keeps its status.
func (w *accessWriter) WriteHeader(code int) {
	if code >= http.StatusInternalServerError && errors.Is(w.request.Context().Err(), context.Canceled) {
		code = StatusClientClosedRequest
	}
	w.ResponseRecorder.WriteHeader(code)
}

// NoteCode records the error code a response carries. It does nothing outside Middleware.
func NoteCode(w http.ResponseWriter, code string) {
	if writer, ok := w.(*accessWriter); ok {
		Note(writer.request, "code", code)
	}
}

// RequestID is the caller's or the load balancer's ID for this request. Each header is read by a
// constant name, so CodeQL can tell the logged value is not a credential.
func RequestID(r *http.Request) string {
	return cmp.Or(
		strings.TrimSpace(r.Header.Get("X-Vercel-Id")),
		strings.TrimSpace(r.Header.Get("X-Request-Id")),
		strings.TrimSpace(r.Header.Get("X-Amzn-Trace-Id")),
	)
}

// RouteFromPattern returns the host and path of a ServeMux pattern ("[METHOD ][HOST]/[PATH]").
// The method is cut whatever the request method is, so HEAD on a GET route does not keep "GET".
func RouteFromPattern(pattern string) string {
	if _, rest, ok := strings.Cut(pattern, " "); ok {
		pattern = rest
	}
	// "/" is the catch-all that answers 404.
	if pattern == "" || pattern == "/" {
		return UnmatchedRoute
	}
	return pattern
}

// Route is the matched route template, or the bounded path when no pattern matched.
func (o Options) Route(r *http.Request) string {
	route := RouteFromPattern(r.Pattern)
	if route == UnmatchedRoute && o.Path != nil {
		return o.Path(r.URL.Path)
	}
	return route
}

// Middleware ends every request except /health in one access line: method, route, status,
// duration, size, and what the handler noted.
func (o Options) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == healthPath {
			next.ServeHTTP(w, r)
			return
		}
		ctx, line := NewLine(r.Context())
		logged := r.WithContext(ctx)
		recorder := &ResponseRecorder{ResponseWriter: w}
		started := time.Now()
		defer func() {
			recovered := recover()
			// ServeMux writes Pattern on the Request it served. Copy it back onto the outer
			// pointer so tracing middleware can name the span.
			r.Pattern = logged.Pattern
			status := recorder.Status()
			if recovered != nil && recovered != http.ErrAbortHandler { //nolint:errorlint // a recovered value, never wrapped
				status = http.StatusInternalServerError
				Note(logged, "panic", fmt.Sprint(recovered), "stack", string(debug.Stack()))
			}
			o.logRequest(logged, line, status, recorder.Bytes(), time.Since(started))
			if recovered != nil {
				// The panic is logged above; ErrAbortHandler stops net/http logging it again.
				panic(http.ErrAbortHandler)
			}
		}()
		next.ServeHTTP(&accessWriter{ResponseRecorder: recorder, request: logged}, logged)
	})
}

func (o Options) logRequest(r *http.Request, line *Line, status int, bytes int64, duration time.Duration) {
	route := o.Route(r)
	attrs := []any{"method", r.Method}
	if o.Path != nil {
		attrs = append(attrs, "path", o.Path(r.URL.Path))
	}
	attrs = append(attrs,
		"route", route,
		"status", status,
		"duration_ms", duration.Milliseconds(),
		"bytes", bytes,
	)
	if id := RequestID(r); id != "" {
		attrs = append(attrs, "request_id", id)
	}
	if r.Context().Err() != nil {
		attrs = append(attrs, "client_gone", true)
	}
	attrs = line.Attrs(attrs)

	level := levelForStatus(status)
	if status < http.StatusBadRequest && o.SuccessLevel != nil {
		level = o.SuccessLevel(route)
	}
	slog.Log(r.Context(), level, accessMessage(r.Method, route, status, duration, line), attrs...)
}

func levelForStatus(status int) slog.Level {
	if status >= http.StatusInternalServerError && status != http.StatusNotImplemented {
		return slog.LevelError
	}
	if status >= http.StatusBadRequest {
		return slog.LevelWarn
	}
	return slog.LevelInfo
}

func accessMessage(method, route string, status int, duration time.Duration, line *Line) string {
	var b strings.Builder
	fmt.Fprintf(&b, "%s %s %d %dms", method, route, status, duration.Milliseconds())
	seen := map[string]bool{}
	line.mu.Lock()
	defer line.mu.Unlock()
	if line.failure != nil {
		b.WriteByte(' ')
		b.WriteString(line.failure.event)
		appendFacts(&b, line.failure.attrs, seen)
	}
	appendFacts(&b, line.notes, seen)
	return b.String()
}

// Message writes head followed by the facts in attrs worth reading without opening the line.
func Message(head string, attrs []any) string {
	var b strings.Builder
	b.WriteString(head)
	appendFacts(&b, attrs, map[string]bool{})
	return b.String()
}

func appendFacts(b *strings.Builder, attrs []any, seen map[string]bool) {
	for i := 0; i+1 < len(attrs); i += 2 {
		key, ok := attrs[i].(string)
		if !ok || seen[key] || !messageFactKey(key) {
			continue
		}
		value := fmt.Sprint(attrs[i+1])
		if key == "error" && !strings.ContainsAny(value, " :") {
			continue
		}
		seen[key] = true
		fmt.Fprintf(b, " %s=%s", key, value)
	}
}

// messageFactKey reports whether a fact is also written in the message, where it can be read
// without opening the line.
func messageFactKey(key string) bool {
	switch key {
	case "phase", "code", "error", "error_code", "db_caller",
		"target_locale", "queue_filter", "queue_sort", "queue_kind",
		"segments", "total", "has_more", "limit", "offset", "has_search",
		"role", "project_source", "locales", "targets_filled",
		"translation_status", "auth", "user_id", "reason",
		"platform_status", "panic":
		return true
	default:
		return false
	}
}

func appendNewAttrs(dst []any, extra []any) []any {
	seen := map[string]bool{}
	for i := 0; i+1 < len(dst); i += 2 {
		if key, ok := dst[i].(string); ok {
			seen[key] = true
		}
	}
	for i := 0; i+1 < len(extra); i += 2 {
		key, ok := extra[i].(string)
		if !ok || seen[key] {
			continue
		}
		seen[key] = true
		dst = append(dst, extra[i], extra[i+1])
	}
	return dst
}
