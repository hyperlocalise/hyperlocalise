package servicelog

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/jackc/pgx/v5/pgconn"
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
	attrs := failureAttrs(r, phase, err, extra)
	if state := requestStateFrom(r); state != nil {
		if state.failure == nil {
			state.failure = &recordedFailure{event: event, attrs: attrs}
		}
		return
	}
	slog.Log(r.Context(), failureLevel(extra), event, attrs...)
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
	var detailed attrsError
	if errors.As(err, &detailed) {
		attrs = append(attrs, detailed.LogAttrs()...)
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		for _, field := range []struct{ key, value string }{
			{"pg_code", pgErr.Code},
			{"pg_severity", pgErr.Severity},
			{"pg_schema", pgErr.SchemaName},
			{"pg_table", pgErr.TableName},
			{"pg_column", pgErr.ColumnName},
			{"pg_constraint", pgErr.ConstraintName},
		} {
			if field.value != "" {
				attrs = append(attrs, field.key, field.value)
			}
		}
	}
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
