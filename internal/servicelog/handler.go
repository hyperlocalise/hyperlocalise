package servicelog

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"slices"
	"strings"

	"github.com/DataDog/dd-trace-go/v2/ddtrace/ext"
	ddtracer "github.com/DataDog/dd-trace-go/v2/ddtrace/tracer"
	"go.opentelemetry.io/otel/trace"
)

// Resource is the service identity on every log line. Traces use the same values.
type Resource struct {
	Name    string
	Version string
	Env     string
}

// LoadResource reads DD_SERVICE, DD_VERSION and DD_ENV. defaultName is the service name when
// DD_SERVICE is unset.
func LoadResource(defaultName string) Resource {
	name := strings.TrimSpace(os.Getenv("DD_SERVICE"))
	if name == "" {
		name = defaultName
	}
	return Resource{
		Name:    name,
		Version: strings.TrimSpace(os.Getenv("DD_VERSION")),
		Env:     strings.TrimSpace(os.Getenv("DD_ENV")),
	}
}

// Setup makes JSON lines on stdout, with the Datadog correlation fields, the default logger.
func Setup(defaultName string) { SetupResource(LoadResource(defaultName)) }

// SetupResource is Setup for a service that works out its own identity.
func SetupResource(resource Resource) {
	slog.SetDefault(slog.New(NewHandler(slog.NewJSONHandler(os.Stdout, nil), resource)))
}

// groupOrAttrs preserves caller grouping without grouping Datadog correlation fields.
type groupOrAttrs struct {
	group string
	attrs []slog.Attr
}

// datadogLogHandler adds Datadog trace correlation fields to slog records.
type datadogLogHandler struct {
	next          slog.Handler
	resourceAttrs []slog.Attr
	goas          []groupOrAttrs
}

// NewHandler wraps next so every record carries dd.service, dd.env and dd.version, and
// dd.trace_id and dd.span_id when the logging call's context has a span. Records also carry the
// IDs given to Identify for that context.
func NewHandler(next slog.Handler, resource Resource) slog.Handler {
	attrs := []slog.Attr{slog.String("dd.service", resource.Name)}
	if resource.Env != "" {
		attrs = append(attrs, slog.String("dd.env", resource.Env))
	}
	if resource.Version != "" {
		attrs = append(attrs, slog.String("dd.version", resource.Version))
	}
	return &datadogLogHandler{next: next, resourceAttrs: attrs}
}

func (h *datadogLogHandler) Enabled(ctx context.Context, level slog.Level) bool {
	return h.next.Enabled(ctx, level)
}

func (h *datadogLogHandler) Handle(ctx context.Context, record slog.Record) error {
	out := slog.NewRecord(record.Time, record.Level, record.Message, record.PC)
	out.AddAttrs(h.resourceAttrs...)
	traceAttrs := traceCorrelationAttrs(ctx)
	out.AddAttrs(traceAttrs...)

	attrs := make([]slog.Attr, 0, record.NumAttrs())
	record.Attrs(func(a slog.Attr) bool {
		attrs = append(attrs, a)
		return true
	})
	for i := len(h.goas) - 1; i >= 0; i-- {
		goa := h.goas[i]
		if goa.group != "" {
			attrs = []slog.Attr{{Key: goa.group, Value: slog.GroupValue(attrs...)}}
			continue
		}
		combined := make([]slog.Attr, 0, len(goa.attrs)+len(attrs))
		combined = append(combined, goa.attrs...)
		combined = append(combined, attrs...)
		attrs = combined
	}
	if len(traceAttrs) > 0 {
		// Orchestrion wraps this handler with one that adds its own trace and span ID.
		// Keep a single pair, or the JSON line repeats both keys.
		attrs = slices.DeleteFunc(attrs, isTraceCorrelationAttr)
	}
	out.AddAttrs(attrs...)
	for _, id := range identityAttrs(ctx) {
		if !slices.ContainsFunc(attrs, func(attr slog.Attr) bool { return attr.Key == id.Key }) {
			out.AddAttrs(id)
		}
	}
	return h.next.Handle(ctx, out)
}

func traceCorrelationAttrs(ctx context.Context) []slog.Attr {
	if sc := trace.SpanContextFromContext(ctx); sc.IsValid() {
		return []slog.Attr{
			slog.String(ext.LogKeyTraceID, sc.TraceID().String()),
			slog.String(ext.LogKeySpanID, sc.SpanID().String()),
		}
	}
	if span, ok := ddtracer.SpanFromContext(ctx); ok {
		return []slog.Attr{
			slog.String(ext.LogKeyTraceID, span.Context().TraceID()),
			slog.String(ext.LogKeySpanID, fmt.Sprintf("%016x", span.Context().SpanID())),
		}
	}
	return nil
}

func isTraceCorrelationAttr(attr slog.Attr) bool {
	return attr.Key == ext.LogKeyTraceID || attr.Key == ext.LogKeySpanID
}

func (h *datadogLogHandler) WithAttrs(attrs []slog.Attr) slog.Handler {
	if len(attrs) == 0 {
		return h
	}
	copied := make([]slog.Attr, len(attrs))
	copy(copied, attrs)
	return h.withGroupOrAttrs(groupOrAttrs{attrs: copied})
}

func (h *datadogLogHandler) WithGroup(name string) slog.Handler {
	if name == "" {
		return h
	}
	return h.withGroupOrAttrs(groupOrAttrs{group: name})
}

func (h *datadogLogHandler) withGroupOrAttrs(goa groupOrAttrs) *datadogLogHandler {
	goas := make([]groupOrAttrs, len(h.goas)+1)
	copy(goas, h.goas)
	goas[len(h.goas)] = goa
	return &datadogLogHandler{
		next:          h.next,
		resourceAttrs: h.resourceAttrs,
		goas:          goas,
	}
}
