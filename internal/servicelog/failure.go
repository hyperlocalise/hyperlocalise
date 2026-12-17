package servicelog

import (
	"log/slog"
	"net/http"
)

// attrsError is an error that carries its own log fields, such as the query that failed.
type attrsError interface {
	error
	LogAttrs() []any
}

// Fail records a handled API outcome, including 4xx and deferred 501 responses. Inside
// Middleware the outcome is attached to that request's access line, and the first one wins.
// Outside it is logged on its own, at the level of the "status" in extra.
func Fail(r *http.Request, event, phase string, err error, extra ...any) {
	if r == nil || err == nil {
		return
	}
	recordFailure(r.Context(), event, failureAttrs(r, phase, err, extra), failureLevel(extra))
}

// FailResponse is Fail for an error writer that has the response but not the request.
func FailResponse(w http.ResponseWriter, event, phase string, err error, extra ...any) {
	if writer, ok := w.(*accessWriter); ok {
		Fail(writer.request, event, phase, err, extra...)
		return
	}
	if err != nil {
		slog.Error(event, append([]any{"phase", phase, "error", err.Error()}, extra...)...)
	}
}

func failureAttrs(r *http.Request, phase string, err error, extra []any) []any {
	attrs := []any{"phase", phase, "method", r.Method, "error", err.Error()}
	if r.Pattern != "" {
		attrs = append(attrs, "route", RouteFromPattern(r.Pattern))
	}
	if id := RequestID(r); id != "" {
		attrs = append(attrs, "request_id", id)
	}
	attrs = append(attrs, ErrorAttrs(err)...)
	return append(attrs, extra...)
}

func failureLevel(extra []any) slog.Level {
	for i := 0; i+1 < len(extra); i += 2 {
		if extra[i] != "status" {
			continue
		}
		if status, ok := extra[i+1].(int); ok {
			return levelForStatus(status)
		}
	}
	return slog.LevelError
}
