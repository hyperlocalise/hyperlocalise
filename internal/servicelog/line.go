package servicelog

import (
	"context"
	"errors"
	"log/slog"
	"sync"

	"github.com/jackc/pgx/v5/pgconn"
)

type lineKey struct{}

// recordedFailure is the failure attached to a line. A separate error line only repeats it.
type recordedFailure struct {
	event string
	attrs []any
}

// Line is the one line a request, message or invocation ends in. Code further down adds to it
// through the context with NoteContext, FailContext and Identify.
type Line struct {
	mu      sync.Mutex
	failure *recordedFailure
	notes   []any
	ids     []any
}

// NewLine returns a context that collects facts for one line.
func NewLine(ctx context.Context) (context.Context, *Line) {
	line := &Line{}
	return context.WithValue(ctx, lineKey{}, line), line
}

// NewChildLine is NewLine for work inside a longer piece, such as one save on an open connection.
// It starts with the parent's Identify ids, and what is added to it stays off the parent's line.
func NewChildLine(ctx context.Context) (context.Context, *Line) {
	parent := lineFrom(ctx)
	ctx, line := NewLine(ctx)
	if parent != nil {
		parent.mu.Lock()
		defer parent.mu.Unlock()
		line.ids = append(line.ids, parent.ids...)
	}
	return ctx, line
}

func lineFrom(ctx context.Context) *Line {
	line, _ := ctx.Value(lineKey{}).(*Line)
	return line
}

// NoteContext is Note for code that has no request.
func NoteContext(ctx context.Context, attrs ...any) {
	if line := lineFrom(ctx); line != nil {
		line.mu.Lock()
		defer line.mu.Unlock()
		line.notes = append(line.notes, attrs...)
	}
}

// Identify names what the work is about: organization_id, project_id, job_id and other IDs a
// customer report can be traced by. They go on the final line and on every line logged with this
// context from now on. Empty values are left out. Pass IDs only, never names or paths.
func Identify(ctx context.Context, attrs ...any) {
	line := lineFrom(ctx)
	if line == nil {
		return
	}
	line.mu.Lock()
	defer line.mu.Unlock()
	for i := 0; i+1 < len(attrs); i += 2 {
		if attrs[i+1] == nil || attrs[i+1] == "" {
			continue
		}
		line.ids = appendNewAttrs(line.ids, attrs[i:i+2])
	}
}

// FailContext is Fail for code that has no request. Outside a line it is logged on its own.
func FailContext(ctx context.Context, event, phase string, err error, extra ...any) {
	if err == nil {
		return
	}
	attrs := append([]any{"phase", phase, "error", err.Error()}, ErrorAttrs(err)...)
	recordFailure(ctx, event, append(attrs, extra...), failureLevel(extra))
}

func recordFailure(ctx context.Context, event string, attrs []any, level slog.Level) {
	line := lineFrom(ctx)
	if line == nil {
		slog.Log(ctx, level, event, attrs...)
		return
	}
	line.mu.Lock()
	defer line.mu.Unlock()
	if line.failure == nil {
		line.failure = &recordedFailure{event: event, attrs: attrs}
	}
}

// ErrorAttrs are the fields an error carries besides its text: the failed query, and the
// Postgres code and names. They hold no row values.
func ErrorAttrs(err error) []any {
	var attrs []any
	if detailed, ok := errors.AsType[attrsError](err); ok {
		attrs = append(attrs, detailed.LogAttrs()...)
	}
	if pgErr, ok := errors.AsType[*pgconn.PgError](err); ok {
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
	return attrs
}

// Attrs appends everything collected to attrs. The first value of a key is the one kept.
func (l *Line) Attrs(attrs []any) []any {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.failure != nil {
		attrs = appendNewAttrs(attrs, l.failure.attrs)
		attrs = appendNewAttrs(attrs, []any{"event", l.failure.event})
	}
	attrs = appendNewAttrs(attrs, l.notes)
	return appendNewAttrs(attrs, l.ids)
}

func identityAttrs(ctx context.Context) []slog.Attr {
	line := lineFrom(ctx)
	if line == nil {
		return nil
	}
	line.mu.Lock()
	defer line.mu.Unlock()
	attrs := make([]slog.Attr, 0, len(line.ids)/2)
	for i := 0; i+1 < len(line.ids); i += 2 {
		if key, ok := line.ids[i].(string); ok {
			attrs = append(attrs, slog.Any(key, line.ids[i+1]))
		}
	}
	return attrs
}
