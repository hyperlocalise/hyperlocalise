package servicelog

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"strings"
	"sync"
	"testing"

	"github.com/stretchr/testify/require"
	"go.opentelemetry.io/otel/trace"
)

func testSpanContext(t *testing.T, traceIDHex, spanIDHex string, remote bool) trace.SpanContext {
	t.Helper()
	traceID, err := trace.TraceIDFromHex(traceIDHex)
	require.NoError(t, err)
	spanID, err := trace.SpanIDFromHex(spanIDHex)
	require.NoError(t, err)
	return trace.NewSpanContext(trace.SpanContextConfig{
		TraceID:    traceID,
		SpanID:     spanID,
		TraceFlags: trace.FlagsSampled,
		Remote:     remote,
	})
}

func newTestDatadogHandler(w io.Writer, resourceAttrs ...slog.Attr) slog.Handler {
	return &datadogLogHandler{next: slog.NewJSONHandler(w, nil), resourceAttrs: resourceAttrs}
}

type lockedWriter struct {
	mu sync.Mutex
	w  io.Writer
}

func (l *lockedWriter) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.w.Write(p)
}

func decodeLogLine(t *testing.T, buf *bytes.Buffer) map[string]any {
	t.Helper()
	var entry map[string]any
	require.NoError(t, json.Unmarshal(buf.Bytes(), &entry))
	return entry
}

func decodeLogLines(t *testing.T, buf *bytes.Buffer) []map[string]any {
	t.Helper()
	var entries []map[string]any
	dec := json.NewDecoder(bytes.NewReader(buf.Bytes()))
	for {
		var entry map[string]any
		err := dec.Decode(&entry)
		if err == io.EOF {
			break
		}
		require.NoError(t, err)
		entries = append(entries, entry)
	}
	return entries
}

func TestDatadogLogHandlerNoActiveSpanOmitsTraceFields(t *testing.T) {
	var buf bytes.Buffer
	logger := slog.New(newTestDatadogHandler(&buf, slog.String("dd.service", "go-svc")))

	logger.InfoContext(context.Background(), "startup")

	entry := decodeLogLine(t, &buf)
	require.Equal(t, "go-svc", entry["dd.service"])
	require.NotContains(t, entry, "dd.trace_id")
	require.NotContains(t, entry, "dd.span_id")
}

func TestDatadogLogHandlerActiveSpanAddsTraceFieldsAsStrings(t *testing.T) {
	var buf bytes.Buffer
	logger := slog.New(newTestDatadogHandler(&buf, slog.String("dd.service", "go-svc")))

	const traceIDHex = "4bf92f3577b34da6a3ce929d0e0e4736"
	const spanIDHex = "00f067aa0ba902b7"
	sc := testSpanContext(t, traceIDHex, spanIDHex, false)
	ctx := trace.ContextWithSpanContext(context.Background(), sc)

	logger.InfoContext(ctx, "request")

	entry := decodeLogLine(t, &buf)
	traceID, ok := entry["dd.trace_id"].(string)
	require.True(t, ok, "dd.trace_id must be a JSON string, got %T", entry["dd.trace_id"])
	require.Equal(t, traceIDHex, traceID)

	spanID, ok := entry["dd.span_id"].(string)
	require.True(t, ok, "dd.span_id must be a JSON string, got %T", entry["dd.span_id"])
	require.Equal(t, spanIDHex, spanID)
}

func TestDatadogLogHandlerUsesCurrentSpanInContext(t *testing.T) {
	var buf bytes.Buffer
	logger := slog.New(newTestDatadogHandler(&buf))

	const traceIDHex = "4bf92f3577b34da6a3ce929d0e0e4736"
	const parentSpanID = "00f067aa0ba902b7"
	const childSpanID = "11f067aa0ba902c8"

	parentCtx := trace.ContextWithSpanContext(context.Background(), testSpanContext(t, traceIDHex, parentSpanID, false))
	childCtx := trace.ContextWithSpanContext(parentCtx, testSpanContext(t, traceIDHex, childSpanID, false))

	logger.InfoContext(childCtx, "child span log")

	entry := decodeLogLine(t, &buf)
	require.Equal(t, traceIDHex, entry["dd.trace_id"])
	require.Equal(t, childSpanID, entry["dd.span_id"], "should report the current (innermost) span, not the parent")
}

func TestDatadogLogHandlerRemoteSpanContextIsValid(t *testing.T) {
	var buf bytes.Buffer
	logger := slog.New(newTestDatadogHandler(&buf))

	const traceIDHex = "4bf92f3577b34da6a3ce929d0e0e4736"
	const spanIDHex = "00f067aa0ba902b7"
	sc := testSpanContext(t, traceIDHex, spanIDHex, true)
	ctx := trace.ContextWithSpanContext(context.Background(), sc)

	logger.InfoContext(ctx, "propagated")

	entry := decodeLogLine(t, &buf)
	require.Equal(t, traceIDHex, entry["dd.trace_id"])
	require.Equal(t, spanIDHex, entry["dd.span_id"])
}

func TestDatadogLogHandlerConcurrentContextsDoNotCrossContaminate(t *testing.T) {
	const n = 50
	var buf bytes.Buffer
	logger := slog.New(newTestDatadogHandler(&lockedWriter{w: &buf}, slog.String("dd.service", "go-svc")))

	ctxs := make([]context.Context, n)
	for i := 0; i < n; i++ {
		sc := testSpanContext(t, fmt.Sprintf("%032x", i+1), fmt.Sprintf("%016x", i+1), false)
		ctxs[i] = trace.ContextWithSpanContext(context.Background(), sc)
	}

	var wg sync.WaitGroup
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			logger.InfoContext(ctxs[i], "concurrent", slog.Int("i", i))
		}(i)
	}
	wg.Wait()

	entries := decodeLogLines(t, &buf)
	require.Len(t, entries, n)

	seen := make(map[int]struct{}, n)
	for _, entry := range entries {
		iVal, ok := entry["i"].(float64)
		require.True(t, ok, "record must include originating goroutine index, got %T", entry["i"])
		i := int(iVal)
		require.Equal(t, fmt.Sprintf("%032x", i+1), entry["dd.trace_id"], "record %d must keep its own trace ID", i)
		require.Equal(t, fmt.Sprintf("%016x", i+1), entry["dd.span_id"], "record %d must keep its own span ID", i)
		seen[i] = struct{}{}
	}
	require.Len(t, seen, n, "each goroutine must emit exactly one record")
}

func TestDatadogLogHandlerWithAttrsAndWithGroupPreserveWrapping(t *testing.T) {
	var buf bytes.Buffer
	base := newTestDatadogHandler(&buf, slog.String("dd.service", "go-svc"))

	withAttrs := base.WithAttrs([]slog.Attr{slog.String("extra", "value")})
	_, ok := withAttrs.(*datadogLogHandler)
	require.True(t, ok, "WithAttrs must return a *datadogLogHandler, not unwrap the enrichment")

	withGroup := base.WithGroup("grp")
	_, ok = withGroup.(*datadogLogHandler)
	require.True(t, ok, "WithGroup must return a *datadogLogHandler, not unwrap the enrichment")

	require.Equal(t, base, base.WithGroup(""), "empty WithGroup must return the receiver")
	require.Equal(t, base, base.WithAttrs(nil), "empty WithAttrs must return the receiver")

	logger := slog.New(withAttrs)
	sc := testSpanContext(t, "4bf92f3577b34da6a3ce929d0e0e4736", "00f067aa0ba902b7", false)
	ctx := trace.ContextWithSpanContext(context.Background(), sc)
	logger.InfoContext(ctx, "msg")

	entry := decodeLogLine(t, &buf)
	require.Equal(t, "go-svc", entry["dd.service"])
	require.Equal(t, "value", entry["extra"])
	require.Equal(t, "4bf92f3577b34da6a3ce929d0e0e4736", entry["dd.trace_id"])
}

func TestDatadogLogHandlerWithGroupKeepsCorrelationAttrsTopLevel(t *testing.T) {
	const (
		traceIDHex = "4bf92f3577b34da6a3ce929d0e0e4736"
		spanIDHex  = "00f067aa0ba902b7"
	)
	sc := testSpanContext(t, traceIDHex, spanIDHex, false)
	ctx := trace.ContextWithSpanContext(context.Background(), sc)

	requireRootDatadog := func(t *testing.T, entry map[string]any) {
		t.Helper()
		require.Equal(t, "go-svc", entry["dd.service"])
		require.Equal(t, traceIDHex, entry["dd.trace_id"])
		require.Equal(t, spanIDHex, entry["dd.span_id"])
	}
	requireNoDatadog := func(t *testing.T, group map[string]any) {
		t.Helper()
		require.NotContains(t, group, "dd.service")
		require.NotContains(t, group, "dd.env")
		require.NotContains(t, group, "dd.version")
		require.NotContains(t, group, "dd.trace_id")
		require.NotContains(t, group, "dd.span_id")
	}
	asGroup := func(t *testing.T, value any) map[string]any {
		t.Helper()
		group, ok := value.(map[string]any)
		require.True(t, ok, "group must decode as a JSON object, got %T", value)
		return group
	}

	t.Run("single group", func(t *testing.T) {
		var buf bytes.Buffer
		logger := slog.New(newTestDatadogHandler(&buf, slog.String("dd.service", "go-svc")).WithGroup("grp"))
		logger.InfoContext(ctx, "msg", slog.String("k", "1"))

		entry := decodeLogLine(t, &buf)
		requireRootDatadog(t, entry)
		require.NotContains(t, entry, "k")
		group := asGroup(t, entry["grp"])
		require.Equal(t, "1", group["k"])
		requireNoDatadog(t, group)
	})

	t.Run("with attrs then group", func(t *testing.T) {
		var buf bytes.Buffer
		handler := newTestDatadogHandler(&buf, slog.String("dd.service", "go-svc")).
			WithAttrs([]slog.Attr{slog.String("extra", "value")}).
			WithGroup("grp")
		slog.New(handler).InfoContext(ctx, "msg", slog.String("k", "1"))

		entry := decodeLogLine(t, &buf)
		requireRootDatadog(t, entry)
		require.Equal(t, "value", entry["extra"])
		require.NotContains(t, entry, "k")
		group := asGroup(t, entry["grp"])
		require.Equal(t, "1", group["k"])
		require.NotContains(t, group, "extra")
		requireNoDatadog(t, group)
	})

	t.Run("with group then attrs", func(t *testing.T) {
		var buf bytes.Buffer
		handler := newTestDatadogHandler(&buf, slog.String("dd.service", "go-svc")).
			WithGroup("grp").
			WithAttrs([]slog.Attr{slog.String("extra", "value")})
		slog.New(handler).InfoContext(ctx, "msg", slog.String("k", "1"))

		entry := decodeLogLine(t, &buf)
		requireRootDatadog(t, entry)
		require.NotContains(t, entry, "extra")
		require.NotContains(t, entry, "k")
		group := asGroup(t, entry["grp"])
		require.Equal(t, "value", group["extra"])
		require.Equal(t, "1", group["k"])
		requireNoDatadog(t, group)
	})

	t.Run("nested groups", func(t *testing.T) {
		var buf bytes.Buffer
		handler := newTestDatadogHandler(&buf, slog.String("dd.service", "go-svc")).
			WithGroup("a").
			WithAttrs([]slog.Attr{slog.String("k1", "1")}).
			WithGroup("b")
		slog.New(handler).InfoContext(ctx, "msg", slog.String("k2", "2"))

		entry := decodeLogLine(t, &buf)
		requireRootDatadog(t, entry)
		require.NotContains(t, entry, "k1")
		require.NotContains(t, entry, "k2")
		outer := asGroup(t, entry["a"])
		require.Equal(t, "1", outer["k1"])
		requireNoDatadog(t, outer)
		inner := asGroup(t, outer["b"])
		require.Equal(t, "2", inner["k2"])
		require.NotContains(t, inner, "k1")
		requireNoDatadog(t, inner)
	})
}

func TestNewDatadogLogHandlerOmitsUnsetServiceAttrs(t *testing.T) {
	t.Setenv("DD_ENV", "")
	t.Setenv("DD_VERSION", "")

	var buf bytes.Buffer
	logger := slog.New(NewHandler(slog.NewJSONHandler(&buf, nil), LoadResource("go-svc")))

	logger.InfoContext(context.Background(), "startup")

	entry := decodeLogLine(t, &buf)
	require.Equal(t, "go-svc", entry["dd.service"])
	require.NotContains(t, entry, "dd.env")
	require.NotContains(t, entry, "dd.version")
}

func TestNewDatadogLogHandlerIncludesConfiguredServiceAttrs(t *testing.T) {
	t.Setenv("DD_ENV", "production")
	t.Setenv("DD_VERSION", "abc123def-42-1")

	var buf bytes.Buffer
	logger := slog.New(NewHandler(slog.NewJSONHandler(&buf, nil), LoadResource("go-svc")))

	logger.InfoContext(context.Background(), "startup")

	entry := decodeLogLine(t, &buf)
	require.Equal(t, "go-svc", entry["dd.service"])
	require.Equal(t, "production", entry["dd.env"])
	require.Equal(t, "abc123def-42-1", entry["dd.version"])
}

func TestLoadResourceUsesDatadogEnv(t *testing.T) {
	t.Setenv("DD_SERVICE", "custom")
	t.Setenv("DD_ENV", "production")
	t.Setenv("DD_VERSION", "release-123")
	require.Equal(t, Resource{Name: "custom", Env: "production", Version: "release-123"}, LoadResource("go-svc"))

	t.Setenv("DD_SERVICE", " ")
	require.Equal(t, "go-svc", LoadResource("go-svc").Name)
}

// In production Orchestrion wraps the default handler with ddslog.WrapHandler, which passes its
// own IDs, with a decimal span ID, through WithAttrs.
func TestHandlerKeepsOneTraceIDPairUnderOrchestrion(t *testing.T) {
	const (
		traceIDHex = "4bf92f3577b34da6a3ce929d0e0e4736"
		spanIDHex  = "00f067aa0ba902b7"
	)
	ctx := trace.ContextWithSpanContext(context.Background(), testSpanContext(t, traceIDHex, spanIDHex, false))
	var buf bytes.Buffer
	outer := newTestDatadogHandler(&buf, slog.String("dd.service", "go-svc")).WithAttrs([]slog.Attr{
		slog.String("dd.trace_id", traceIDHex), slog.String("dd.span_id", "67667974448284343"), slog.String("extra", "kept"),
	})

	slog.New(outer).InfoContext(ctx, "request")

	require.Equal(t, 1, strings.Count(buf.String(), `"dd.trace_id"`))
	require.Equal(t, 1, strings.Count(buf.String(), `"dd.span_id"`))
	entry := decodeLogLine(t, &buf)
	require.Equal(t, spanIDHex, entry["dd.span_id"])
	require.Equal(t, "kept", entry["extra"])
}
