package main

import (
	"slices"
	"unicode/utf16"
)

// The MQM 2.0 core error typology. go-svc owns scoring; the web app mirrors this catalogue in
// apps/hyperlocalise-web/src/packages/qa/setting-checks/mqm.ts to validate AI output and label findings.

// qaMqmWeights are the MQM 2.0 default severity multipliers. Neutral records an issue that
// costs no points. A project can replace them with its own severity points.
var qaMqmWeights = map[string]float64{"neutral": 0, "minor": 1, "major": 5, "critical": 25}

// qaMqmSeverityOrder ranks severities from least to most serious.
var qaMqmSeverityOrder = map[string]int{"neutral": 0, "minor": 1, "major": 2, "critical": 3}

// qaDefaultCheckPenalties are the severities a check's findings get when the project sets no
// penalty for it and they would otherwise follow the check's error or warning level. A string
// a few characters too long is a minor layout issue, not a major error.
var qaDefaultCheckPenalties = map[string]string{"length": "minor"}

// qaUnscoredCheckTypes report missing translations. They measure how complete a locale is, not
// the quality of its translations, so they cost no points and their words are not scored.
var qaUnscoredCheckTypes = map[string]struct{}{"not_localized": {}, "whitespace_only": {}}

// qaCheckSubcategories are the MQM subcategories an AI-marked error has when it describes the
// same problem an automatic check found. Used to charge the problem once.
var qaCheckSubcategories = map[string][]string{
	"glossary_violation":    {"inconsistent_with_termbase", "wrong_term", "inconsistent_use_of_terminology"},
	"same_as_source":        {"untranslated", "do_not_translate"},
	"spelling":              {"spelling"},
	"punctuation_mismatch":  {"punctuation"},
	"placeholder_mismatch":  {"markup_tag"},
	"escaped_char_mismatch": {"markup_tag"},
	"format":                {"markup_tag"},
	"length":                {"truncation_text_expansion"},
}

// qaTargetEvidenceChecks report the translated words that are wrong in their related tokens,
// so the same wrong words in other strings are a repeat of the same error.
var qaTargetEvidenceChecks = map[string]struct{}{"glossary_violation": {}, "spelling": {}, "guideline": {}, "grammar": {}}

var qaMqmSubcategoriesByDimension = map[string][]string{
	"terminology": {"inconsistent_with_termbase", "inconsistent_use_of_terminology", "wrong_term"},
	"accuracy": {
		"mistranslation", "overtranslation", "undertranslation", "addition", "omission",
		"do_not_translate", "untranslated",
	},
	"linguistic_conventions": {
		"grammar", "punctuation", "spelling", "unintelligible", "character_encoding",
		"textual_conventions",
	},
	"style": {
		"organizational_style", "third_party_style", "inconsistent_with_external_reference",
		"language_register", "awkward_style", "unidiomatic_style", "inconsistent_style",
	},
	"locale_conventions": {
		"number_format", "currency_format", "measurement_format", "time_format", "date_format",
		"address_format", "telephone_format", "shortcut_key",
	},
	"audience_appropriateness": {"culture_specific_reference", "offensive", "end_user_suitability"},
	"design_and_markup": {
		"layout", "markup_tag", "truncation_text_expansion", "missing_text", "link_cross_reference",
	},
}

// qaCheckDimensions is the MQM dimension each automatic check reports in when the finding
// does not carry its own.
var qaCheckDimensions = map[string]string{
	"not_localized": "accuracy", "whitespace_only": "accuracy", "same_as_source": "accuracy",
	"numbers_mismatch": "accuracy", "quality_estimate": "accuracy", "unedited_match": "accuracy",
	"stray_text":         "accuracy",
	"tag_spaces":         "design_and_markup",
	"glossary_violation": "terminology",
	"spelling":           "linguistic_conventions", "punctuation_mismatch": "linguistic_conventions",
	"character_case_mismatch": "linguistic_conventions", "grammar": "linguistic_conventions",
	"guideline": "style", "custom_check": "style",
	"unreachable_plural_case": "locale_conventions",
	"length":                  "design_and_markup", "placeholder_mismatch": "design_and_markup",
	"escaped_char_mismatch": "design_and_markup", "format": "design_and_markup",
	"whitespace_mismatch": "design_and_markup",
}

// qaReviewerAnnotationCheckType marks an error a reviewer added by hand.
const qaReviewerAnnotationCheckType = "reviewer_annotation"

func validQaMqmDimension(dimension string) bool {
	_, ok := qaMqmSubcategoriesByDimension[dimension]
	return ok
}

func validQaMqmSeverity(severity string) bool {
	_, ok := qaMqmWeights[severity]
	return ok
}

func validQaMqmSubcategory(dimension, subcategory string) bool {
	return slices.Contains(qaMqmSubcategoriesByDimension[dimension], subcategory)
}

// qaLegacySeverity is the error or warning a finding shows for an MQM severity.
func qaLegacySeverity(mqmSeverity string) string {
	if mqmSeverity == "major" || mqmSeverity == "critical" {
		return "error"
	}
	return "warning"
}

// qaEffectiveSeverity is a finding's MQM severity: its own when a reviewer or the annotator
// set one, else the policy's penalty for its check, else the check's default penalty, else
// major for an error and minor for a warning.
func qaEffectiveSeverity(checkType, severity, mqmSeverity string, penalties map[string]string) string {
	if validQaMqmSeverity(mqmSeverity) {
		return mqmSeverity
	}
	if penalty, ok := penalties[checkType]; ok && validQaMqmSeverity(penalty) {
		return penalty
	}
	if penalty, ok := qaDefaultCheckPenalties[checkType]; ok {
		return penalty
	}
	if severity == "error" {
		return "major"
	}
	return "minor"
}

// qaEffectiveDimension is a finding's MQM dimension: its own, else its check's default.
func qaEffectiveDimension(checkType, mqmDimension string) string {
	if validQaMqmDimension(mqmDimension) {
		return mqmDimension
	}
	return qaCheckDimensions[checkType]
}

// qaUTF16Len counts text the way the browser's string offsets do.
func qaUTF16Len(text string) int {
	return len(utf16.Encode([]rune(text)))
}

// qaUTF16Slice returns text[start:end] in UTF-16 offsets, or "" when they do not fit the
// text or split a character.
func qaUTF16Slice(text string, start, end int) string {
	units := utf16.Encode([]rune(text))
	if start < 0 || end > len(units) || start >= end {
		return ""
	}
	// A span may not split a character written as a surrogate pair.
	if utf16.IsSurrogate(rune(units[start])) && units[start] >= 0xDC00 ||
		utf16.IsSurrogate(rune(units[end-1])) && units[end-1] < 0xDC00 {
		return ""
	}
	return string(utf16.Decode(units[start:end]))
}
