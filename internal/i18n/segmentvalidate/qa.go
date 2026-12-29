package segmentvalidate

import (
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/answercheck"
)

const (
	QAModeSameAsSource      = "same_as_source"
	QAModeWhitespaceOnly    = "whitespace_only"
	QAModeNotLocalized      = "not_localized"
	QAModeEscapedChar       = "escaped_char_mismatch"
	QAModeNumbers           = "numbers_mismatch"
	QAModePunctuation       = "punctuation_mismatch"
	QAModeCharacterCase     = "character_case_mismatch"
	QAModeUnreachablePlural = "unreachable_plural_case"
	QAModeStrayText         = "stray_text"
	QAModeTagSpaces         = "tag_spaces"
)

// KnownQAModes lists supported optional QA mode identifiers.
func KnownQAModes() []string {
	return []string{
		QAModeSameAsSource,
		QAModeWhitespaceOnly,
		QAModeNotLocalized,
		QAModeEscapedChar,
		QAModeNumbers,
		QAModePunctuation,
		QAModeCharacterCase,
		QAModeUnreachablePlural,
		QAModeStrayText,
		QAModeTagSpaces,
	}
}

func qaChecks(checks []Check, req Request) []Check {
	if len(req.Modes) == 0 {
		return checks
	}

	// Parse active modes with local flags to avoid allocating a mode set.
	var hasSameAsSource, hasEscapedChar bool
	var hasNumbers, hasPunctuation, hasCase, hasUnreachablePlural, hasStrayText, hasTagSpaces bool
	for _, mode := range req.Modes {
		mode = strings.TrimSpace(mode)
		switch mode {
		case QAModeSameAsSource:
			hasSameAsSource = true
		case QAModeEscapedChar:
			hasEscapedChar = true
		case QAModeNumbers:
			hasNumbers = true
		case QAModePunctuation:
			hasPunctuation = true
		case QAModeCharacterCase:
			hasCase = true
		case QAModeUnreachablePlural:
			hasUnreachablePlural = true
		case QAModeStrayText:
			hasStrayText = true
		case QAModeTagSpaces:
			hasTagSpaces = true
		}
	}

	if !hasSameAsSource && !hasEscapedChar && !hasNumbers && !hasPunctuation && !hasCase && !hasUnreachablePlural && !hasStrayText && !hasTagSpaces {
		return checks
	}

	// BOLT OPTIMIZATION: Append directly into destination slice to avoid secondary
	// slice allocation and copying.
	if hasSameAsSource {
		if check, include := sameAsSourceCheck(req.SourceText, req.TargetText); include {
			checks = append(checks, check)
		}
	}
	if hasEscapedChar {
		if check, include := escapedCharCheck(req.SourceText, req.TargetText); include {
			checks = append(checks, check)
		}
	}
	if hasNumbers {
		if check, include := numberMismatchCheck(req.SourceText, req.TargetText); include {
			checks = append(checks, check)
		}
	}
	if hasPunctuation {
		if check, include := punctuationMismatchCheck(req.SourceText, req.TargetText); include {
			checks = append(checks, check)
		}
	}
	if hasCase {
		if check, include := caseMismatchCheck(req.SourceText, req.TargetText, req.TargetLocale); include {
			checks = append(checks, check)
		}
	}
	if hasUnreachablePlural {
		if check, include := unreachablePluralCheck(req.TargetLocale, req.TargetText); include {
			checks = append(checks, check)
		}
	}
	if hasStrayText {
		if check, include := strayTextCheck(req); include {
			checks = append(checks, check)
		}
	}
	if hasTagSpaces {
		if check, include := tagSpacesCheck(req); include {
			checks = append(checks, check)
		}
	}
	return checks
}

// strayTextCheck finds text that a translation model left in by mistake. It never changes the
// translation: a person decides.
func strayTextCheck(req Request) (Check, bool) {
	problem := answercheck.Check(answercheck.Input{
		Locale: req.TargetLocale, Source: req.SourceText, Text: req.TargetText,
		AllowedTerms: req.AllowedTerms, Instructions: req.Instructions,
	})
	if problem == nil {
		return Check{}, false
	}
	var message string
	switch problem.Reason {
	case answercheck.ReasonWrongScript:
		message = "Target has " + strings.Join(problem.Scripts, " and ") + " characters, which neither the target language nor the source uses."
	case answercheck.ReasonModelNotes:
		message = "Target has an AI model's notes or marks in it."
	case answercheck.ReasonStraySymbols:
		message = "Target has stray symbols: broken characters, repeated symbols or brackets out of place."
	default:
		// not_localized reports a target without text.
		return Check{}, false
	}
	return Check{
		ID:            "qa-stray-text",
		Label:         "Stray text",
		Status:        StatusWarn,
		Message:       message,
		Category:      "qa",
		RelatedTokens: problem.Scripts,
	}, true
}

func unreachablePluralCheck(locale, target string) (Check, bool) {
	cases := UnreachablePluralCases(locale, target)
	if len(cases) == 0 {
		return Check{}, false
	}
	return Check{
		ID:            "qa-unreachable-plural-case",
		Label:         "Plural cases",
		Status:        StatusWarn,
		Message:       UnreachablePluralMessage(locale, cases),
		Category:      "qa",
		RelatedTokens: cases,
	}, true
}

// blankTargetCheck reports a translation with no text once: only spaces as whitespace-only, and
// an empty one as not localized. With the whitespace-only mode off, only spaces are not localized
// either. It reports nothing when the target has text or no mode covers it.
func blankTargetCheck(req Request) (Check, bool) {
	if len(req.Modes) == 0 || strings.TrimSpace(req.TargetText) != "" {
		return Check{}, false
	}
	if req.TargetText != "" && hasMode(req.Modes, QAModeWhitespaceOnly) {
		return Check{
			ID:       "qa-whitespace-only",
			Label:    "Whitespace",
			Status:   StatusWarn,
			Message:  "Target value contains only whitespace.",
			Category: "qa",
		}, true
	}
	if !hasMode(req.Modes, QAModeNotLocalized) {
		return Check{}, false
	}
	message := "Target value is empty."
	if strings.TrimSpace(req.SourceText) == "" {
		message = "Target value is empty while source is also empty."
	}
	return Check{
		ID:       "qa-not-localized",
		Label:    "Translation",
		Status:   StatusFail,
		Message:  message,
		Category: "qa",
	}, true
}

func hasMode(modes []string, want string) bool {
	return slices.ContainsFunc(modes, func(mode string) bool {
		return strings.TrimSpace(mode) == want
	})
}

func sameAsSourceCheck(source, target string) (Check, bool) {
	if strings.TrimSpace(target) == "" {
		return Check{}, false
	}
	sourceTrimmed := strings.TrimSpace(source)
	targetTrimmed := strings.TrimSpace(target)
	if sourceTrimmed == "" || sourceTrimmed != targetTrimmed {
		return Check{}, false
	}
	return Check{
		ID:       "qa-same-as-source",
		Label:    "Same as source",
		Status:   StatusWarn,
		Message:  "Target value matches source.",
		Category: "qa",
	}, true
}

func escapedCharCheck(source, target string) (Check, bool) {
	tokens := IntroducedEscapedChars(source, target)
	if len(tokens) == 0 {
		return Check{}, false
	}
	return Check{
		ID:            "qa-escaped-char-mismatch",
		Label:         "Escaped characters",
		Status:        StatusWarn,
		Message:       DescribeIntroducedEscapedChars(tokens),
		Category:      "qa",
		RelatedTokens: tokens,
	}, true
}

// DescribeIntroducedEscapedChars formats a warning for tokens returned by IntroducedEscapedChars.
func DescribeIntroducedEscapedChars(tokens []string) string {
	if len(tokens) == 0 {
		return "Target introduces escaped characters that are not in the source."
	}
	if len(tokens) == 1 {
		return "Target introduces escaped characters (" + tokens[0] + ") that are not in the source."
	}
	return "Target introduces escaped characters (" + strings.Join(tokens, ", ") + ") that are not in the source."
}
