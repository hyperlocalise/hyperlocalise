// Package lambdalog ends each SQS message or invocation of a Lambda in one log line, in the
// format go-svc and public-api use for a request (internal/servicelog).
//
// Pass the context the handler is given on: servicelog.Identify and servicelog.NoteContext add to
// the line through it.
package lambdalog

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"runtime/debug"
	"strconv"
	"sync"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/aws/aws-lambda-go/lambdacontext"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
)

const (
	// timeoutMargin is how long before the Lambda is stopped the work still running is logged.
	timeoutMargin = 500 * time.Millisecond

	shortRevisionLength = 12
)

// Setup makes the shared format the default logger and returns it. worker is the service name
// when DD_SERVICE is unset. The version is the commit the binary was built from when DD_VERSION
// is unset.
func Setup(worker string) *slog.Logger {
	resource := servicelog.LoadResource(worker)
	if resource.Version == "" {
		resource.Version = buildRevision()
	}
	servicelog.SetupResource(resource)
	return slog.Default()
}

func buildRevision() string {
	info, ok := debug.ReadBuildInfo()
	if !ok {
		return ""
	}
	for _, setting := range info.Settings {
		if setting.Key == "vcs.revision" {
			return setting.Value[:min(len(setting.Value), shortRevisionLength)]
		}
	}
	return ""
}

// Fatal logs why the Lambda cannot start and stops it. phase is what was being set up.
func Fatal(phase string, err error) {
	const event = "lambda_initialization_failed"
	attrs := append([]any{"event", event, "phase", phase, "error", err.Error()}, servicelog.ErrorAttrs(err)...)
	slog.Error(servicelog.Message(event, attrs), attrs...)
	os.Exit(1)
}

// FatalEnv is Fatal for a required environment variable that is not set.
func FatalEnv(name string) {
	Fatal("read_environment", errors.New(name+" is required"))
}

// Message runs handle on one SQS message, logs how it ended, and reports whether SQS should
// deliver it again.
func Message(ctx context.Context, logger *slog.Logger, record events.SQSMessage, handle func(context.Context) Result) bool {
	base := []any{"message_id", record.MessageId, "receive_count", ReceiveCount(record), "body_bytes", len(record.Body)}
	if sent, err := strconv.ParseInt(record.Attributes["SentTimestamp"], 10, 64); err == nil && sent > 0 {
		// On a later delivery this includes the earlier ones.
		base = append(base, "queue_wait_ms", max(time.Now().UnixMilli()-sent, 0))
	}
	result := run(ctx, logger, base, handle)
	return result.Retry
}

// Invocation runs handle for a Lambda that is not fed by a queue and logs how it ended.
func Invocation(ctx context.Context, logger *slog.Logger, handle func(context.Context) Result) {
	run(ctx, logger, nil, handle)
}

// BatchFailed logs a batch that failed before any of its messages was read.
func BatchFailed(ctx context.Context, logger *slog.Logger, event, phase string, err error, records int) {
	Invocation(ctx, logger, func(context.Context) Result {
		return Failed(event, phase, err, "record_count", records).Again()
	})
}

// ReceiveCount is how many times SQS has delivered the message, this delivery included.
func ReceiveCount(record events.SQSMessage) int {
	count, err := strconv.Atoi(record.Attributes["ApproximateReceiveCount"])
	if err != nil || count < 1 {
		return 1
	}
	return count
}

func run(ctx context.Context, logger *slog.Logger, base []any, handle func(context.Context) Result) Result {
	started := time.Now()
	ctx, line := servicelog.NewLine(ctx)
	// SQS delivers a message again when its invocation is stopped or panics.
	redelivered := len(base) > 0
	write := func(result Result) { writeLine(ctx, logger, line, started, base, result) }

	if deadline, ok := ctx.Deadline(); ok {
		// Lambda stops the process at the deadline, and then nothing more is logged. Work that
		// still ends in the margin writes its own line too.
		timer := time.AfterFunc(time.Until(deadline)-timeoutMargin, func() {
			write(Result{Retry: redelivered, outcome: outcomeTimingOut, event: "lambda_timing_out", level: slog.LevelError})
		})
		defer timer.Stop()
	}
	defer func() {
		if recovered := recover(); recovered != nil {
			write(Result{
				Retry: redelivered, outcome: outcomePanicked, event: "lambda_panicked", level: slog.LevelError,
				attrs: []any{"panic", fmt.Sprint(recovered), "stack", string(debug.Stack())},
			})
			// Lambda still has to see the panic: the message is delivered again.
			panic(recovered)
		}
	}()

	result := handle(ctx)
	write(result)
	return result
}

func writeLine(ctx context.Context, logger *slog.Logger, line *servicelog.Line, started time.Time, base []any, result Result) {
	duration := time.Since(started).Milliseconds()
	attrs := []any{"event", result.event, "outcome", result.outcome, "retry", result.Retry, "duration_ms", duration}
	if lambda, ok := lambdacontext.FromContext(ctx); ok && lambda.AwsRequestID != "" {
		attrs = append(attrs, "request_id", lambda.AwsRequestID, "cold_start", isColdStart(lambda.AwsRequestID))
	}
	attrs = append(attrs, base...)
	attrs = append(attrs, result.attrs...)
	head := fmt.Sprintf("%s %dms", result.event, duration)
	attrs = line.Attrs(attrs)
	logger.Log(ctx, result.level, servicelog.Message(head, attrs), attrs...)
}

var (
	firstRequestMu sync.Mutex
	firstRequestID string
)

// isColdStart reports whether this is the first invocation this process serves.
func isColdStart(requestID string) bool {
	firstRequestMu.Lock()
	defer firstRequestMu.Unlock()
	if firstRequestID == "" {
		firstRequestID = requestID
	}
	return firstRequestID == requestID
}
