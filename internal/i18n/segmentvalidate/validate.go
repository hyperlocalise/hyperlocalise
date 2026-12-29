package segmentvalidate

import (
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/htmltagparity"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

type Request struct {
	SourceText   string
	TargetText   string
	SourcePath   string
	MaxLength    int
	TargetLocale string
	// MessageFormat is the file's placeholder syntax. Empty means auto.
	MessageFormat MessageFormat `json:"messageFormat,omitempty"`
	// PlaceholderPatterns are the file's custom placeholder regular expressions.
	PlaceholderPatterns []string `json:"placeholderPatterns,omitempty"`
	Modes               []string `json:"modes,omitempty"`
	// AllowedTerms are the glossary's target terms. The stray text check leaves them alone.
	AllowedTerms []string `json:"-"`
	// Instructions are the project's. The stray text check allows the writing systems in them.
	Instructions string `json:"-"`
	// CustomChecks are the project's own rules, compiled once for all its strings.
	CustomChecks []CompiledCustomCheck `json:"-"`
}

type Check struct {
	ID            string   `json:"id"`
	Label         string   `json:"label"`
	Status        string   `json:"status"`
	Message       string   `json:"message"`
	Category      string   `json:"category,omitempty"`
	RelatedTokens []string `json:"relatedTokens,omitempty"`
}

const (
	StatusPass = "pass"
	StatusWarn = "warn"
	StatusFail = "fail"
)

// ValidateSegment runs format, length, and optional QA checks for a CAT segment.
//
// A target with no text gets one check only: nothing else about it is worth reporting, and each
// check that failed on it would be one more finding for the same problem.
func ValidateSegment(req Request) []Check {
	if check, blank := blankTargetCheck(req); blank {
		return []Check{check}
	}

	// BOLT OPTIMIZATION: Reduce initial capacity to 1 because most segment validations
	// append exactly 1 pass check in the common path (and QA checks append onto it if active).
	// Sizing initial capacity to 1 allocates 112 bytes instead of 224 bytes.
	checks := make([]Check, 0, 1)

	if req.MaxLength > 0 && TranslationLength(req.TargetText, req.MessageFormat) > req.MaxLength {
		checks = append(checks, Check{
			ID:       "length",
			Label:    "Length",
			Status:   StatusFail,
			Message:  fmt.Sprintf("Translation exceeds %d characters.", req.MaxLength),
			Category: "length",
		})
	}

	kind := KindForSourcePath(req.SourcePath)
	format := ParseMessageFormat(string(req.MessageFormat))
	var hasICUTokens, hasProfileTokens bool
	var formatErr, profileErr error
	// A joined segment's paragraphs are written apart, so each is checked against its own part.
	for _, pair := range joinedParts(req.SourceText, req.TargetText) {
		partICU, partFormatErr := validateForKindWithTokens(kind, format, pair[0], pair[1], translationfileparser.RecoverMarkdownPlaceholdersKeepingOwnLinks)
		hasICUTokens = hasICUTokens || partICU
		if partFormatErr != nil {
			formatErr = partFormatErr
			break
		}
		// Office restores layout from the source file. A trailing space on a Word
		// paragraph is not a translation invariant — CJK targets drop it.
		if kind != FormatOffice {
			partProfile, partProfileErr := validateProfileParityWithTokens(format, pair[0], pair[1])
			hasProfileTokens = hasProfileTokens || partProfile
			if partProfileErr != nil && profileErr == nil {
				profileErr = partProfileErr
			}
		}
	}

	switch {
	case formatErr != nil:
		checks = append(checks, checkFromError(formatErr))
	case profileErr != nil:
		checks = append(checks, checkFromError(profileErr))
	default:
		hasTokens := false
		if kind == FormatMarkdown {
			hasTokens = strings.Contains(req.SourceText, "\x1eHLMDPH_") || hasICUTokens || profileHasFormatTokens(format, req.SourceText)
		} else {
			hasTokens = hasICUTokens || hasProfileTokens || strings.Contains(req.SourceText, "\x1eHLUEPH_") || strings.Contains(req.SourceText, "\x1eHLOXPH_")
		}
		label := "Format"
		message := "No placeholders or ICU blocks detected."
		if hasTokens {
			label = "Placeholders & ICU"
			message = "Target keeps the required placeholders and ICU structure."
		}

		checks = append(checks, Check{
			ID:       "format-parity",
			Label:    label,
			Status:   StatusPass,
			Message:  message,
			Category: "placeholder",
		})
	}

	if formatErr == nil && strings.TrimSpace(req.TargetText) != "" {
		if check, include := missingPluralCheck(req.TargetLocale, req.TargetText); include {
			checks = append(checks, check)
		} else if kind == FormatICUInvariant {
			if check, include := gamePluralCheck(format, req.TargetLocale, req.SourceText, req.TargetText); include {
				checks = append(checks, check)
			}
		}
	}

	if check := customPlaceholderCheck(req.PlaceholderPatterns, req.SourceText, req.TargetText); check != nil {
		checks = append(checks, *check)
	}

	if check := joinMarkerCheck(req.SourceText, req.TargetText); check != nil {
		checks = append(checks, *check)
	}

	checks = append(checks, RunCustomChecks(req.CustomChecks, req.SourceText, req.TargetText, req.TargetLocale)...)

	return qaChecks(checks, req)
}

// FirstValidationError returns the first validation failure using runsvc-compatible messages.
//
// Besides the per-kind format checks it rejects translations that drop or add
// printf, Qt, or template placeholders (`%s`, `%1$s`, `%@`, `%(name)s`, ...).
// Unlike ValidateSegment, placeholders are compared as a multiset, so a
// translation may reorder them; whitespace and special-character profile
// differences are left to ValidateSegment because they are advisory. A Markdown link
// must keep the source's address here, while ValidateSegment accepts another one.
func FirstValidationError(sourcePath, source, target string) error {
	kind := KindForSourcePath(sourcePath)
	if err := validateForKind(kind, source, target); err != nil {
		return err
	}
	// Office restores layout from the source file and protects its own tokens.
	if kind == FormatOffice {
		return nil
	}
	return validateExtraPlaceholderMultiset(source, target)
}

// validateExtraPlaceholderMultiset reports printf/Qt/template placeholders that
// the translation dropped or added, ignoring their order.
func validateExtraPlaceholderMultiset(source, translated string) error {
	if !strings.ContainsAny(source, "%$") &&
		!strings.ContainsAny(translated, "%$") &&
		!strings.Contains(source, "{{") &&
		!strings.Contains(translated, "{{") {
		return nil
	}
	expected := extractExtraPlaceholders(source)
	got := withoutUnmatchedQtPlaceholders(expected, extractExtraPlaceholders(translated))
	if len(expected) == 0 && len(got) == 0 {
		return nil
	}
	sortedExpected := slices.Sorted(slices.Values(expected))
	sortedGot := slices.Sorted(slices.Values(got))
	if slices.Equal(sortedExpected, sortedGot) {
		return nil
	}
	return fmt.Errorf(
		"translation invariant violation: extra placeholder parity mismatch (expected %q, got %q) | %s",
		expected,
		got,
		formatInvariantDebugContext(source, translated),
	)
}

func validateForKind(kind FormatKind, source, translated string) error {
	_, err := validateForKindWithTokens(kind, MessageFormatAuto, source, translated, translationfileparser.RecoverMarkdownInternalPlaceholders)
	return err
}

// internalPlaceholderToken matches a whole internal placeholder of any parser
// (\x1eHLMDPH_…\x1f, HLHTPH, HLLQPH, HLADPH, HLUEPH…).
var internalPlaceholderToken = regexp.MustCompile("\x1eHL[A-Z]{2}PH_[A-Za-z0-9_]*_[0-9]+\x1f")

// strayPlaceholderMarkers counts placeholder marker bytes outside whole placeholders.
func strayPlaceholderMarkers(s string) int {
	if !strings.ContainsAny(s, "\x1e\x1f") {
		return 0
	}
	stripped := internalPlaceholderToken.ReplaceAllString(s, "")
	return strings.Count(stripped, "\x1e") + strings.Count(stripped, "\x1f")
}

// recoverMarkdown re-protects Markdown that was saved as text. The strict function is for machine
// output, and the one that keeps own links is for text that people can see and change.
func validateForKindWithTokens(kind FormatKind, format MessageFormat, source, translated string, recoverMarkdown func(source, translated string) (string, error)) (bool, error) {
	var err error
	var hasICUTokens bool
	// A marker byte outside a whole placeholder cannot be written to the file, so every
	// renderer replaces the segment with its source.
	if strayPlaceholderMarkers(translated) > strayPlaceholderMarkers(source) {
		return false, fmt.Errorf("broken placeholder: a placeholder marker character is left outside a placeholder token")
	}
	switch kind {
	case FormatMarkdown:
		if err = translationfileparser.ValidateMarkdownTranslatedBlockStructure(source, translated); err != nil {
			return false, err
		}
		// A target saved as raw markdown (code spans, links) is re-protected so it
		// is compared token-for-token with source. Without this, `<Tag />` inside
		// a code span counts as raw HTML even though source hides it in a token.
		protected, recoverErr := recoverMarkdown(source, translated)
		if recoverErr != nil {
			return false, recoverErr
		}
		if translationfileparser.IntroducesRawHTMLSyntax(translationfileparser.RawHTMLSyntaxStartCount(source), protected) {
			return false, fmt.Errorf("raw HTML syntax introduced in translated markdown")
		}
		hasICUTokens, err = validateICUInvariantWithTokens(format, source, protected)
	case FormatHTML:
		if err = translationfileparser.ValidateHTMLInternalPlaceholders(source, translated); err != nil {
			return false, err
		}
		if htmltagparity.Mismatch(source, translated) {
			return false, fmt.Errorf("html tag structure differs from source | %s", formatInvariantDebugContext(source, translated))
		}
		if translationfileparser.IntroducesRawHTMLSyntax(translationfileparser.RawHTMLSyntaxStartCount(source), translated) {
			return false, fmt.Errorf("raw HTML syntax introduced in translated html")
		}
		hasICUTokens, err = validateICUInvariantWithTokens(format, source, translated)
	case FormatWebVTT:
		if webvttCueMarkupMismatch(source, translated) {
			return false, fmt.Errorf("webvtt cue markup differs from source | %s", formatInvariantDebugContext(source, translated))
		}
		if translationfileparser.IntroducesRawHTMLSyntax(translationfileparser.RawHTMLSyntaxStartCount(source), translated) {
			return false, fmt.Errorf("raw HTML syntax introduced in translated html")
		}
		hasICUTokens, err = validateICUInvariantWithTokens(format, source, translated)
	case FormatLiquid:
		if err = translationfileparser.ValidateLiquidInternalPlaceholders(source, translated); err != nil {
			return false, err
		}
		if translationfileparser.IntroducesRawHTMLSyntax(translationfileparser.RawHTMLSyntaxStartCount(source), translated) {
			return false, fmt.Errorf("raw HTML syntax introduced in translated liquid")
		}
		hasICUTokens, err = validateICUInvariantWithTokens(format, source, translated)
	case FormatAsciiDoc:
		if err = translationfileparser.ValidateAsciiDocInternalPlaceholders(source, translated); err != nil {
			return false, err
		}
		hasICUTokens, err = validateICUInvariantWithTokens(format, source, translated)
	case FormatOffice:
		if err = translationfileparser.ValidateOOXMLPlaceholders(source, translated); err != nil {
			return false, err
		}
		hasICUTokens, err = validateICUInvariantWithTokens(format, source, translated)
	default:
		if err = translationfileparser.ValidateUnrealRichTextPlaceholders(source, translated); err != nil {
			return false, err
		}
		if hasICUTokens, err = validateGameMessageWithTokens(format, source, translated); !hasICUTokens {
			hasICUTokens, err = validateICUInvariantWithTokens(format, source, translated)
		}
	}
	if err != nil {
		return false, err
	}
	return hasICUTokens, nil
}

func checkFromError(err error) Check {
	message := err.Error()
	lower := strings.ToLower(message)

	switch {
	case strings.Contains(lower, "exceeds") && strings.Contains(lower, "characters"):
		return Check{
			ID:       "length",
			Label:    "Length",
			Status:   StatusFail,
			Message:  message,
			Category: "length",
		}
	case strings.Contains(lower, "invalid icu/braces structure"):
		return Check{
			ID:       "format-parse-error",
			Label:    "ICU syntax",
			Status:   StatusFail,
			Message:  message,
			Category: "syntax",
		}
	case strings.Contains(lower, "extra placeholder parity mismatch"):
		return Check{
			ID:            "format-extra-placeholder-mismatch",
			Label:         "Missing placeholders",
			Status:        StatusFail,
			Message:       message,
			Category:      "placeholder",
			RelatedTokens: placeholderTokensFromMessage(message),
		}
	case strings.Contains(lower, "whitespace profile mismatch"):
		return Check{
			ID:       "format-whitespace-profile",
			Label:    "Whitespace",
			Status:   StatusFail,
			Message:  message,
			Category: "syntax",
		}
	case strings.Contains(lower, "special character parity mismatch"):
		return Check{
			ID:       "format-special-char-mismatch",
			Label:    "Special characters",
			Status:   StatusFail,
			Message:  message,
			Category: "syntax",
		}
	case strings.Contains(lower, "placeholder count mismatch"):
		var tokens []string
		if countErr, ok := errors.AsType[*placeholderCountError](err); ok {
			tokens = countErr.tokens
		}
		return Check{
			ID:            "format-missing-token",
			Label:         "Placeholders",
			Status:        StatusFail,
			Message:       message,
			Category:      "placeholder",
			RelatedTokens: tokens,
		}
	case strings.Contains(lower, "placeholder parity mismatch"):
		return Check{
			ID:            "format-missing-token",
			Label:         "Missing placeholders",
			Status:        StatusFail,
			Message:       message,
			Category:      "placeholder",
			RelatedTokens: placeholderTokensFromMessage(message),
		}
	case strings.Contains(lower, "icu parity mismatch"):
		return Check{
			ID:            "format-icu-mismatch",
			Label:         "ICU structure",
			Status:        StatusFail,
			Message:       message,
			Category:      "icu",
			RelatedTokens: icuTokensFromMessage(message),
		}
	case strings.Contains(lower, "duplicate # tokens"):
		return Check{
			ID:       "format-icu-duplicate-pound",
			Label:    "ICU structure",
			Status:   StatusFail,
			Message:  message,
			Category: "icu",
		}
	case strings.Contains(lower, "html tag"):
		return Check{
			ID:       "format-html-tag-mismatch",
			Label:    "HTML tags",
			Status:   StatusFail,
			Message:  message,
			Category: "syntax",
		}
	case strings.Contains(lower, "raw html"):
		return Check{
			ID:       "format-raw-html",
			Label:    "HTML safety",
			Status:   StatusFail,
			Message:  message,
			Category: "syntax",
		}
	case strings.Contains(lower, "placeholder"):
		return Check{
			ID:       "format-placeholder-mismatch",
			Label:    "Placeholders",
			Status:   StatusFail,
			Message:  message,
			Category: "placeholder",
		}
	case strings.Contains(lower, "structure"):
		return Check{
			ID:       "format-markdown-structure",
			Label:    "Markdown structure",
			Status:   StatusFail,
			Message:  message,
			Category: "syntax",
		}
	default:
		return Check{
			ID:       "format-validation",
			Label:    "Format",
			Status:   StatusFail,
			Message:  message,
			Category: "syntax",
		}
	}
}

func placeholderTokensFromMessage(message string) []string {
	expected, _ := extractListAfter(message, "expected ", ", got")
	if expected == "" {
		return nil
	}
	return formatPlaceholderNames(expected)
}

func icuTokensFromMessage(message string) []string {
	expected, _ := extractListAfter(message, "expected ", ", got")
	if expected == "" {
		return nil
	}
	return []string{expected}
}

func formatPlaceholderNames(rawList string) []string {
	rawList = strings.Trim(rawList, "[] ")
	if rawList == "" {
		return nil
	}

	// Use a simple scanner to extract quoted strings (from %q) or unquoted tokens.
	var out []string
	for i := 0; i < len(rawList); {
		// Skip separators
		if rawList[i] == ' ' || rawList[i] == ',' {
			i++
			continue
		}

		if rawList[i] == '"' {
			j := i + 1
			for j < len(rawList) {
				if rawList[j] == '"' {
					break
				}
				if rawList[j] == '\\' && j+1 < len(rawList) {
					j += 2
				} else {
					j++
				}
			}
			if j < len(rawList) {
				// We found a closing quote. In Go, %q produces a valid string literal.
				val, err := strconv.Unquote(rawList[i : j+1])
				if err != nil {
					// Fallback for failed unquoting
					val = strings.ReplaceAll(rawList[i+1:j], `\"`, `"`)
				}
				if placeholder := finalizePlaceholderName(val); placeholder != "" {
					out = append(out, placeholder)
				}
				i = j + 1
				continue
			}
		}

		// Fallback for unquoted parts (backward compatibility or non-quoted output)
		j := i
		for j < len(rawList) && rawList[j] != ' ' && rawList[j] != ',' {
			j++
		}
		if i != j {
			val := rawList[i:j]
			if placeholder := finalizePlaceholderName(val); placeholder != "" {
				out = append(out, placeholder)
			}
		}
		i = j
	}

	slices.Sort(out)
	return out
}

func finalizePlaceholderName(name string) string {
	name = strings.TrimSpace(name)
	if name == "" {
		return ""
	}
	if strings.HasPrefix(name, "%") || strings.HasPrefix(name, "$") || strings.HasPrefix(name, "{") {
		return name
	}
	return "{" + name + "}"
}

func extractListAfter(message, prefix, suffix string) (string, string) {
	start := strings.Index(message, prefix)
	if start < 0 {
		return "", message
	}
	start += len(prefix)
	end := strings.Index(message[start:], suffix)
	if end < 0 {
		return strings.TrimSpace(message[start:]), message
	}
	return strings.TrimSpace(message[start : start+end]), message
}

func trimSpace(value string) string {
	return strings.TrimSpace(value)
}
