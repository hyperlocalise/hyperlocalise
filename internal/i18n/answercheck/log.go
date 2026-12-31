package answercheck

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"log/slog"
)

// EventRejected is the log line for an answer that was thrown away. A dashboard and alerts read it
// and the fields below, and the web app writes the same line (src/lib/translation/answer-check.ts).
const EventRejected = "translation.answer_rejected"

// Flow is the feature that asked for the translation.
type Flow string

const (
	FlowFileJob Flow = "file_job"
	FlowIris    Flow = "iris"
)

// Rejected is one line about an answer that was thrown away. The text is never logged.
type Rejected struct {
	Flow   Flow
	Reason Reason
	Locale string
	// Key is logged as a hash: customers choose their own keys.
	Key string
	// Model is the model that was asked. It is "" for a saved translation, which no model gave now.
	Model string
	// ResponseModel and StopReason are what the provider reported, if it did.
	ResponseModel string
	StopReason    string
	// Attempt counts the answers for this string from 1; 0 for a saved translation.
	Attempt int
	// Final is whether the string is left untranslated.
	Final bool
}

// Log writes the line. attrs are the ids the context does not have yet.
func (r Rejected) Log(ctx context.Context, logger *slog.Logger, attrs ...any) {
	line := []any{
		"flow", string(r.Flow), "reason", string(r.Reason), "locale", r.Locale,
		"string_key_hash", KeyHash(r.Key), "final", r.Final,
	}
	if r.Model == "" {
		line = append(line, "answer_source", "saved")
	} else {
		line = append(line, "answer_source", "model", "model", r.Model, "attempt", r.Attempt)
	}
	if r.ResponseModel != "" {
		line = append(line, "response_model", r.ResponseModel)
	}
	if r.StopReason != "" {
		line = append(line, "stop_reason", r.StopReason)
	}
	logger.WarnContext(ctx, EventRejected, append(line, attrs...)...)
}

// KeyHash is a short name for a string's key. To find the string again, hash the keys of its file.
func KeyHash(key string) string {
	sum := sha256.Sum256([]byte(key))
	return hex.EncodeToString(sum[:8])
}
