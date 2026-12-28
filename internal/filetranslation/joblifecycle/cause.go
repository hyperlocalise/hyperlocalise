package joblifecycle

import "github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"

// Why strings failed, besides the translator's failure codes. A cause is stored next to the job's
// code, which older clients read and which keeps its values.
const (
	// CauseValidationFailed: every answer broke a placeholder or the format.
	CauseValidationFailed = "validation_failed"
	// CauseNoAnswer: the string was never answered and no model error was recorded for it.
	CauseNoAnswer = "no_answer"
	// CausePrepareFailed: the locale failed before any string was sent to the model.
	CausePrepareFailed = "locale_prepare_failed"
)

// FailureCounts is how many strings failed for each cause.
type FailureCounts map[string]int

// Add adds other's counts to c.
func (c FailureCounts) Add(other FailureCounts) {
	for cause, count := range other {
		c[cause] += count
	}
}

// Total is how many strings failed.
func (c FailureCounts) Total() int {
	total := 0
	for _, count := range c {
		total += count
	}
	return total
}

// Main is the cause most strings failed for, or "" when there is none. Equal counts go to the
// first name, so a rerun gives the same answer.
func (c FailureCounts) Main() string {
	main := ""
	for cause, count := range c {
		if main == "" || count > c[main] || (count == c[main] && cause < main) {
			main = cause
		}
	}
	return main
}

// LocaleFailure is why a locale failed. Counts is empty when no string of it did, such as a file
// that could not be built.
type LocaleFailure struct {
	Cause  string
	Counts FailureCounts
	// File is the locale's file when so few strings failed that it was made all the same.
	File *IncompleteFile
}

func (f LocaleFailure) payload() map[string]any {
	payload := map[string]any{}
	if f.Cause != "" {
		payload["cause"] = f.Cause
	}
	if len(f.Counts) > 0 {
		payload["failureCounts"] = f.Counts
	}
	if f.File != nil {
		payload["fileId"] = f.File.FileID
		payload["failedCount"] = f.File.FailedCount
		payload["totalCount"] = f.File.TotalCount
	}
	return payload
}

// CauseMessage is the reason people read for a cause, or "" for one without its own. It starts
// lower case, as other recorded reasons do.
func CauseMessage(cause string) string {
	return causeMessages[cause]
}

const setupProblem = " This is a problem on our side. Contact support if it keeps happening."

var causeMessages = map[string]string{
	string(translator.FailureRateLimited):     "the AI provider was too busy and kept refusing requests. Try again in a few minutes.",
	string(translator.FailureTimeout):         "the AI model took too long to answer. Try again in a few minutes.",
	string(translator.FailureUnavailable):     "the AI provider was unavailable. Try again in a few minutes.",
	string(translator.FailureAuth):            "the AI provider refused our access." + setupProblem,
	string(translator.FailureQuotaExhausted):  "our account with the AI provider reached its limit." + setupProblem,
	string(translator.FailureModelNotFound):   "the AI model for this job isn't available." + setupProblem,
	string(translator.FailureRequestRejected): "the AI provider rejected the request." + setupProblem,
	string(translator.FailureInputTooLong):    "some strings are too long for the AI model. Shorten or split them, or translate them in the editor.",
	string(translator.FailureContentFiltered): "the AI provider's content filter blocked some strings. Translate them in the editor.",
	string(translator.FailureTruncated):       "some translations were cut off because they are too long for the AI model. Shorten or split the strings, or translate them in the editor.",
	string(translator.FailureEmptyAnswer):     "the AI model returned no translation for some strings. Try again, or translate them in the editor.",
	CauseValidationFailed:                     "some translations broke placeholders or formatting, even after corrections. Translate those strings in the editor.",
	CauseNoAnswer:                             "the translation stopped before every string was answered. Try again.",
	CausePrepareFailed:                        "some languages couldn't be prepared for translation. Try again.",
	CodeOutputAssemblyFailed:                  "the translations finished, but the file couldn't be built.",
}
