package lambdalog

import (
	"log/slog"

	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
)

// How a message or invocation ended, logged as "outcome".
const (
	outcomeCompleted = "completed"
	outcomeSkipped   = "skipped"
	outcomeRejected  = "rejected"
	outcomeFailed    = "failed"
	outcomePanicked  = "panicked"
	outcomeTimingOut = "timing_out"
)

// Result is how a message or invocation ended. Build it with Completed, Skipped, Rejected,
// Refused, Failed or FailedCode.
type Result struct {
	// Retry asks SQS to deliver the message again.
	Retry bool

	outcome string
	event   string
	level   slog.Level
	attrs   []any
}

// Completed is work that was done.
func Completed(event string, attrs ...any) Result {
	return Result{outcome: outcomeCompleted, event: event, level: slog.LevelInfo, attrs: attrs}
}

// Skipped is a message with nothing left to do, such as a duplicate or one from an older run.
func Skipped(event, reason string, attrs ...any) Result {
	return Result{outcome: outcomeSkipped, event: event, level: slog.LevelInfo, attrs: append([]any{"reason", reason}, attrs...)}
}

// Rejected is a message the worker cannot read. reason must not quote the message.
func Rejected(event, reason string, attrs ...any) Result {
	return Result{outcome: outcomeRejected, event: event, level: slog.LevelError, attrs: append([]any{"reason", reason}, attrs...)}
}

// Refused is work that ended in a failure the customer can act on, such as a plan limit or an
// unsupported file. Like a 4xx answer, it is a warning.
func Refused(event, phase, code string, attrs ...any) Result {
	return Result{outcome: outcomeFailed, event: event, level: slog.LevelWarn, attrs: append([]any{"phase", phase, "error_code", code}, attrs...)}
}

// Failed is work that failed, with the error's text. Use FailedCode when the text may quote
// customer content.
func Failed(event, phase string, err error, attrs ...any) Result {
	return failed(event, append([]any{"phase", phase, "error", err.Error()}, servicelog.ErrorAttrs(err)...), attrs)
}

// FailedCode is Failed with a code in place of the error's text. err may be nil; only its
// Postgres code and names are logged.
func FailedCode(event, phase, code string, err error, attrs ...any) Result {
	return failed(event, append([]any{"phase", phase, "error_code", code}, servicelog.ErrorAttrs(err)...), attrs)
}

func failed(event string, cause, attrs []any) Result {
	return Result{outcome: outcomeFailed, event: event, level: slog.LevelError, attrs: append(cause, attrs...)}
}

// Again asks for another delivery. The level stays error, as the worker does not know whether
// the queue has a delivery left.
func (r Result) Again() Result {
	r.Retry = true
	return r
}

// AgainUnless asks for another delivery unless this one is the last. A failure that will be
// tried again is a warning.
func (r Result) AgainUnless(final bool) Result {
	r.Retry = !final
	if r.Retry && r.outcome == outcomeFailed {
		r.level = slog.LevelWarn
	}
	return r
}
