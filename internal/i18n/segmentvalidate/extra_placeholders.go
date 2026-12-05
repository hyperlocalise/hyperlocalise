package segmentvalidate

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/icuparser"
)

// ExtraPlaceholderPattern matches printf-style (%s, %d, %1$s, %(name)s, %@,
// %{name}), Qt Linguist (%1, %n, %L1, %Ln), i18next nesting ($t(key)), and
// shell/template-style (${name}, $name$) placeholders. Mustache and i18next
// interpolations ({{name}}) are collected separately by ExtractInterpolations.
// The pattern is exported so other packages (e.g. spellcheck) can recognize
// the same placeholder syntax without duplicating the regex.
//
// BOLT OPTIMIZATION: Combine individual placeholder patterns into a single
// regex to reduce the number of passes over the input string. The order of
// alternations is preserved from the original set to maintain priority.
var ExtraPlaceholderPattern = regexp.MustCompile(
	`%[0-9]+\$[-+ #0]*[0-9]*(?:\.[0-9]*)?(?:ll|l|hh|h)?[diuXxfsSFeEgGcC]|` +
		`%\([A-Za-z_][\w]*\)[-+ #0]*[0-9]*(?:\.[0-9]*)?(?:ll|l|hh|h)?[diuXxfsSFeEgGcC]|` +
		`%[-+ #0]*[0-9]*(?:\.[0-9]*)?(?:ll|l|hh|h)?[diuXxfsSFeEgGcC]\b|` +
		`%(?:[0-9]+\$|\([A-Za-z_][\w]*\))?@|` +
		`%\{[ \w.-]+\}|` +
		`\$t\([A-Za-z_][\w./:-]*\)|` +
		`\$\{[A-Za-z_][\w.-]*\}|` +
		`\$[A-Za-z_][\w.+-]*\$|` +
		`%(?:L?(?:\d+|n))`,
)

func extractExtraPlaceholders(text string) []string {
	return extractExtraPlaceholdersFor(MessageFormatAuto, text)
}

func extractExtraPlaceholdersFor(format MessageFormat, text string) []string {
	classic := extractClassicExtraPlaceholders(text)
	if !format.parsesInterpolations() {
		return withoutI18nextNesting(classic)
	}
	interpolations := extractInterpolationPlaceholderLiterals(text)
	if len(interpolations) == 0 {
		return classic
	}
	if len(classic) == 0 {
		return interpolations
	}
	out := append(interpolations, classic...)
	slices.Sort(out)
	return out
}

func withoutI18nextNesting(placeholders []string) []string {
	if len(placeholders) == 0 {
		return placeholders
	}
	out := placeholders[:0]
	for _, placeholder := range placeholders {
		if !strings.HasPrefix(placeholder, "$t(") {
			out = append(out, placeholder)
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

func extractInterpolationPlaceholderLiterals(text string) []string {
	spans := icuparser.ExtractInterpolations(text)
	if len(spans) == 0 {
		return nil
	}
	out := make([]string, len(spans))
	for i, span := range spans {
		out[i] = span.Literal
	}
	if len(out) > 1 {
		slices.Sort(out)
	}
	return out
}

func extractClassicExtraPlaceholders(text string) []string {
	// BOLT OPTIMIZATION: Fast-path for strings without potential placeholders
	// to avoid regex execution overhead (~2-5x faster for non-placeholder text).
	if text == "" || !strings.ContainsAny(text, "%$") {
		return nil
	}

	// BOLT OPTIMIZATION: Iterate using strings.IndexAny to fast-skip plain text and
	// FindStringIndex to match regex incrementally, avoiding [][]int slice allocations
	// from FindAllStringIndex. All alternations in ExtraPlaceholderPattern start with
	// '%' or '$'. Slice capacity is lazily allocated on first match.
	var out []string

	pos := 0
	for pos < len(text) {
		idx := strings.IndexAny(text[pos:], "%$")
		if idx < 0 {
			break
		}
		curr := pos + idx
		loc := ExtraPlaceholderPattern.FindStringIndex(text[curr:])
		if loc == nil {
			break
		}

		matchStart := curr + loc[0]
		matchEnd := curr + loc[1]
		match := text[matchStart:matchEnd]

		// Printf-style %% escapes a literal percent. Skip matches whose
		// leading '%' is the second half of an escape pair (e.g. %%@).
		if match[0] == '%' && IsEscapedPercentAt(text, matchStart) {
			pos = advanceExtraPlaceholderPos(pos, matchEnd)
			continue
		}
		// Bare printf tokens that are really a literal percent followed by a
		// word ("80% gói", "50% d'argent") are not placeholders.
		if isLiteralPercentPrintfMatch(text, matchStart, matchEnd) {
			pos = matchStart + 1
			continue
		}
		// Bare Qt tokens (%1, %n, %L1) must not steal printf/ObjC tails such as %1$s or %10@.
		if isQtBarePlaceholder(match) && extraPlaceholderHasFormatContinuation(text, matchEnd) {
			pos = matchStart + 1
			continue
		}

		if out == nil {
			out = make([]string, 0, 4)
		}
		out = append(out, match)
		pos = advanceExtraPlaceholderPos(pos, matchEnd)
	}

	if len(out) == 0 {
		return nil
	}

	// BOLT OPTIMIZATION: Only sort if there are multiple placeholders.
	// Use modern slices.Sort for allocation-free inlined sorting.
	if len(out) > 1 {
		slices.Sort(out)
	}
	return out
}

// IsEscapedPercentAt reports whether text[index] is '%' that belongs to a
// %% escape rather than starting a format placeholder. An odd run of '%'
// ending at index is a real placeholder; an even run is escaped.
func IsEscapedPercentAt(text string, index int) bool {
	if index < 0 || index >= len(text) || text[index] != '%' {
		return false
	}
	count := 0
	for i := index; i >= 0 && text[i] == '%'; i-- {
		count++
	}
	return count%2 == 0
}

func advanceExtraPlaceholderPos(pos, matchEnd int) int {
	if matchEnd <= pos {
		return pos + 1
	}
	return matchEnd
}

var barePrintfPlaceholderPattern = regexp.MustCompile(`^%([-+ #0]*)[0-9]*(?:\.[0-9]*)?(?:ll|l|hh|h)?[diuXxfsSFeEgGcC]$`)

// isLiteralPercentPrintfMatch reports whether a bare printf match (no
// positional index or named key) that uses the space flag is really a literal
// percent sign followed by ordinary text. Go's \b only knows ASCII word
// characters, so "% g" in "80% gói" passes the regex boundary even though
// "gói" is one word, and "% d" in "50 % d'argent" is a percentage, not a
// placeholder. Matches without a space flag are left alone: "%d개" and "%sの"
// are real placeholders in languages that do not put spaces between words.
func isLiteralPercentPrintfMatch(text string, start, end int) bool {
	groups := barePrintfPlaceholderPattern.FindStringSubmatch(text[start:end])
	if groups == nil || !strings.ContainsRune(groups[1], ' ') {
		return false
	}
	if end < len(text) {
		next, _ := utf8.DecodeRuneInString(text[end:])
		if unicode.IsLetter(next) || unicode.IsDigit(next) || unicode.IsMark(next) {
			return true
		}
	}
	before := strings.TrimRightFunc(text[:start], unicode.IsSpace)
	if before == "" {
		return false
	}
	prev, _ := utf8.DecodeLastRuneInString(before)
	return unicode.IsDigit(prev)
}

var qtBarePlaceholderPattern = regexp.MustCompile(`^%(?:L?(?:\d+|n))$`)

func isQtBarePlaceholder(match string) bool {
	return qtBarePlaceholderPattern.MatchString(match)
}

// withoutUnmatchedQtPlaceholders drops bare Qt tokens (%1, %n, %L1) from the
// translation's placeholders when the source has none. Without a Qt source,
// "%20" in a translation is a literal percentage written prefix-style, as in
// Turkish ("%20 indirim" for "20% off"), not a placeholder the model added.
func withoutUnmatchedQtPlaceholders(expected, got []string) []string {
	if len(got) == 0 || slices.ContainsFunc(expected, isQtBarePlaceholder) {
		return got
	}
	if !slices.ContainsFunc(got, isQtBarePlaceholder) {
		return got
	}
	out := make([]string, 0, len(got))
	for _, placeholder := range got {
		if !isQtBarePlaceholder(placeholder) {
			out = append(out, placeholder)
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

func extraPlaceholderHasFormatContinuation(text string, end int) bool {
	if end >= len(text) {
		return false
	}
	c := text[end]
	return c == '$' || c == '@' || c == '('
}

// ValidateExtraPlaceholderParity reports dropped or added printf, Qt, and
// template placeholders between source and translation.
func ValidateExtraPlaceholderParity(source, translated string) error {
	return validateExtraPlaceholderParity(source, translated)
}

func validateExtraPlaceholderParity(source, translated string) error {
	_, err := validateExtraPlaceholderParityWithTokens(MessageFormatAuto, source, translated)
	return err
}

func validateExtraPlaceholderParityWithTokens(format MessageFormat, source, translated string) (bool, error) {
	// BOLT OPTIMIZATION: Dual-string fast-path when neither source nor translated contains
	// placeholder signal characters (%, $, or mustache/i18next "{{").
	if !strings.ContainsAny(source, "%$") &&
		!strings.ContainsAny(translated, "%$") &&
		!strings.Contains(source, "{{") &&
		!strings.Contains(translated, "{{") {
		return false, nil
	}
	expected := extractExtraPlaceholdersFor(format, source)
	got := withoutUnmatchedQtPlaceholders(expected, extractExtraPlaceholdersFor(format, translated))
	if stringSlicesEqual(expected, got) {
		return len(expected) > 0, nil
	}
	return false, fmt.Errorf(
		"translation invariant violation: extra placeholder parity mismatch (expected %q, got %q) | %s",
		expected,
		got,
		formatInvariantDebugContext(source, translated),
	)
}

func stringSlicesEqual(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}
