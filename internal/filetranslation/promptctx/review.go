package promptctx

import "github.com/hyperlocalise/hyperlocalise/internal/glossarymatch"

// Glossary failure reasons (GlossaryValidationFailure["reason"]).
const (
	ReasonMissingPreferredTerm  = "missing_preferred_term"
	ReasonContainsForbiddenTerm = "contains_forbidden_term"
)

// GlossaryFailure is one glossary rule an answer breaks (GlossaryValidationFailure).
type GlossaryFailure struct {
	SourceTerm string `json:"sourceTerm"`
	TargetTerm string `json:"targetTerm"`
	Forbidden  bool   `json:"forbidden"`
	Reason     string `json:"reason"`
}

// TermsForTargetLocale returns the terms for exactly that locale or, when there are none, those
// for its language: fr terms for fr-FR (glossaryTermsForTargetLocale).
func TermsForTargetLocale(terms []GlossaryTerm, locale string) []GlossaryTerm {
	return glossarymatch.ForLocale(terms, locale, func(term GlossaryTerm) string { return term.TargetLocale })
}

// ValidateGlossaryTerms returns the glossary rules a translation breaks, for the terms its source
// holds: a forbidden term used, or a preferred term (or one of its accepted terms) missing. A
// term whose Forbidden is nil is not checked (validateGlossaryTermsInTranslation).
func ValidateGlossaryTerms(sourceText, translatedText string, terms []GlossaryTerm) []GlossaryFailure {
	failures := []GlossaryFailure{}
	for _, term := range terms {
		if term.Forbidden == nil || !SourceContainsTerm(sourceText, term.SourceTerm, term.CaseSensitive, term.ExactFormOnly) {
			continue
		}
		hasTarget := glossarymatch.ContainsTermExact(translatedText, term.TargetTerm, term.CaseSensitive)
		if *term.Forbidden {
			if hasTarget {
				failures = append(failures, GlossaryFailure{
					SourceTerm: term.SourceTerm, TargetTerm: term.TargetTerm, Forbidden: true, Reason: ReasonContainsForbiddenTerm,
				})
			}
			continue
		}
		accepted := hasTarget
		for _, alternative := range term.AcceptedTargetTerms {
			if accepted {
				break
			}
			accepted = glossarymatch.ContainsTermExact(translatedText, alternative, term.CaseSensitive)
		}
		if !accepted {
			failures = append(failures, GlossaryFailure{
				SourceTerm: term.SourceTerm, TargetTerm: term.TargetTerm, Forbidden: false, Reason: ReasonMissingPreferredTerm,
			})
		}
	}
	return failures
}

// GlossaryFailureFeedback is the retry line for a glossary failure (glossaryFailureFeedback).
func GlossaryFailureFeedback(failure GlossaryFailure) string {
	if failure.Forbidden {
		return `Do not use "` + failure.TargetTerm + `" for "` + failure.SourceTerm + `".`
	}
	return `Use "` + failure.TargetTerm + `" for "` + failure.SourceTerm + `".`
}

// AnswerOutcome is what a file job does with one answer (FileTranslationAnswerOutcome).
type AnswerOutcome string

const (
	// OutcomeAccept: the answer passed the checks and is saved.
	OutcomeAccept AnswerOutcome = "accept"
	// OutcomeRetry: it breaks a glossary term or a custom placeholder, so the model translates
	// it again with feedback.
	OutcomeRetry AnswerOutcome = "retry"
	// OutcomeReview: its retry still breaks a glossary term only. It is saved for review and
	// kept out of translation memory.
	OutcomeReview AnswerOutcome = "review"
	// OutcomeHold: the same, in a project with strict terminology: the string is left for people.
	OutcomeHold AnswerOutcome = "hold"
)

// DecideAnswerOutcome decides an answer from its check results (fileTranslationAnswerOutcome).
// glossaryRetried is whether an earlier answer for the string already broke a glossary term.
func DecideAnswerOutcome(glossaryFailureCount int, placeholderMismatch, glossaryRetried, strictTerminology bool) AnswerOutcome {
	switch {
	case placeholderMismatch:
		return OutcomeRetry
	case glossaryFailureCount == 0:
		return OutcomeAccept
	case !glossaryRetried:
		return OutcomeRetry
	case strictTerminology:
		return OutcomeHold
	default:
		return OutcomeReview
	}
}

// AnswerInput is one answer, model or reused, to check.
type AnswerInput struct {
	Locale          string
	SourceText      string
	TranslatedText  string
	GlossaryRetried bool
	// ApprovedText is the string's approved translation, nil when it has none.
	ApprovedText        *string
	GlossaryTerms       []GlossaryTerm
	PlaceholderPatterns []string
	StrictTerminology   bool
}

// AnswerCheck is the result of CheckAnswer.
type AnswerCheck struct {
	Outcome AnswerOutcome `json:"outcome"`
	// GlossaryFailed is whether this or an earlier answer broke a glossary term.
	GlossaryFailed bool `json:"glossaryFailed"`
	// Feedback holds the retry lines; empty unless the outcome is retry.
	Feedback []string `json:"feedback"`
}

// CheckAnswer checks one answer against the glossary terms for its language and the file's
// custom placeholders (checkPipelineAnswer).
func CheckAnswer(input AnswerInput) AnswerCheck {
	failures := ValidateGlossaryTerms(input.SourceText, input.TranslatedText, TermsForTargetLocale(input.GlossaryTerms, input.Locale))
	mismatch := FindJobCustomPlaceholderMismatch(input.SourceText, input.TranslatedText, input.PlaceholderPatterns, input.ApprovedText)
	outcome := DecideAnswerOutcome(len(failures), mismatch != nil, input.GlossaryRetried, input.StrictTerminology)
	feedback := []string{}
	if outcome == OutcomeRetry {
		for _, failure := range failures {
			feedback = append(feedback, GlossaryFailureFeedback(failure))
		}
		if mismatch != nil {
			feedback = append(feedback, CustomPlaceholderFeedback(*mismatch))
		}
	}
	return AnswerCheck{Outcome: outcome, GlossaryFailed: input.GlossaryRetried || len(failures) > 0, Feedback: feedback}
}

// Segment statuses an answer moves to (FileTranslationSegmentStatus).
const (
	SegmentAccepted = "accepted"
	SegmentReview   = "review"
	SegmentHeld     = "held"
	SegmentPending  = "pending"
	SegmentFailed   = "failed"
)

// AnswerRow is one model answer of a round (PipelineAnswerRow).
type AnswerRow struct {
	Locale          string `json:"locale"`
	Key             string `json:"key"`
	SourceText      string `json:"sourceText"`
	Text            string `json:"text"`
	GlossaryRetried bool   `json:"glossaryRetried"`
}

// AnswerDecision is the new state of one answered segment.
type AnswerDecision struct {
	Locale          string `json:"locale"`
	Key             string `json:"key"`
	Status          string `json:"status"`
	GlossaryRetried bool   `json:"glossaryRetried"`
	// Text is set for held strings: the output keeps their source text.
	Text *string `json:"text,omitempty"`
}

// ReviewResult is the result of ReviewAnswers.
type ReviewResult struct {
	Outcomes   []AnswerDecision `json:"outcomes"`
	RetryCount int              `json:"retryCount"`
	// FeedbackByLocale holds each language's capped retry lines for the next round's prompts.
	FeedbackByLocale map[string][]string `json:"feedbackByLocale"`
}

// ReviewAnswers decides each answer of a batch. An answer sent back goes pending for the next
// round with feedback, or fails after the final round (reviewPipelineAnswers).
func ReviewAnswers(rows []AnswerRow, finalRound bool, glossaryTerms []GlossaryTerm, placeholderPatterns []string, strictTerminology bool) ReviewResult {
	feedback := map[string][]string{}
	result := ReviewResult{Outcomes: make([]AnswerDecision, 0, len(rows)), FeedbackByLocale: map[string][]string{}}
	for _, row := range rows {
		checked := CheckAnswer(AnswerInput{
			Locale:              row.Locale,
			SourceText:          row.SourceText,
			TranslatedText:      row.Text,
			GlossaryRetried:     row.GlossaryRetried,
			GlossaryTerms:       glossaryTerms,
			PlaceholderPatterns: placeholderPatterns,
			StrictTerminology:   strictTerminology,
		})
		decision := AnswerDecision{Locale: row.Locale, Key: row.Key, GlossaryRetried: checked.GlossaryFailed}
		switch checked.Outcome {
		case OutcomeRetry:
			result.RetryCount++
			if _, ok := feedback[row.Locale]; !ok {
				feedback[row.Locale] = []string{}
			}
			feedback[row.Locale] = append(feedback[row.Locale], checked.Feedback...)
			decision.Status = SegmentPending
			if finalRound {
				decision.Status = SegmentFailed
			}
		case OutcomeAccept:
			decision.Status = SegmentAccepted
		case OutcomeReview:
			decision.Status = SegmentReview
		case OutcomeHold:
			decision.Status = SegmentHeld
			text := row.SourceText
			decision.Text = &text
		}
		result.Outcomes = append(result.Outcomes, decision)
	}
	for locale, lines := range feedback {
		result.FeedbackByLocale[locale] = CapFeedback(lines)
	}
	return result
}
