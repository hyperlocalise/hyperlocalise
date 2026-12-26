// Package glossarymatch finds glossary terms in text. A term matches on token boundaries, so
// "art" is not found in "start"; case sensitivity follows the term. It also accepts the
// validated English variants Crowdin's concordance accepts: a trailing "s" on a regular word of
// four or more letters, and a prefix of an "-ing" term ("book" for "booking"). Keep in step with
// concordanceSourceContainsTerm in apps/hyperlocalise-web/src/lib/glossary/glossary-term-match.ts.
package glossarymatch

import (
	"strings"
	"unicode"
	"unicode/utf8"
)

// minTrailingSLetters is the shortest word whose trailing-"s" form counts as the same term.
const minTrailingSLetters = 4

// minIngPrefixLetters is the shortest text token that matches as a prefix of an "-ing" term.
const minIngPrefixLetters = 3

// ContainsTerm reports whether source text holds term on token boundaries, or as one of the
// validated English variants concordance accepts.
func ContainsTerm(text, term string, caseSensitive bool) bool {
	if !caseSensitive {
		text, term = strings.ToLower(text), strings.ToLower(term)
	}
	if term == "" {
		return false
	}
	if containsOnBoundaries(text, term) {
		return true
	}
	if hasUnspacedScript(term) {
		return false
	}
	return containsVariant(text, term)
}

// ContainsTermExact reports whether text holds term on token boundaries, without the English
// variants ContainsTerm accepts. Use it for target text: a forbidden "Shopping" must not match
// "Shop", and a preferred "Marketing" is not present in "mark".
func ContainsTermExact(text, term string, caseSensitive bool) bool {
	if !caseSensitive {
		text, term = strings.ToLower(text), strings.ToLower(term)
	}
	if term == "" {
		return false
	}
	return containsOnBoundaries(text, term)
}

// ContainsSourceTerm is ContainsTerm for a term with its word forms setting: exactFormOnly turns
// the English variants off.
func ContainsSourceTerm(text, term string, caseSensitive, exactFormOnly bool) bool {
	if exactFormOnly {
		return ContainsTermExact(text, term, caseSensitive)
	}
	return ContainsTerm(text, term, caseSensitive)
}

// SourceTerm is a source term with the settings that decide which text it matches.
type SourceTerm struct {
	SourceTerm    string `json:"sourceTerm"`
	CaseSensitive bool   `json:"caseSensitive"`
	// ExactFormOnly turns off word forms: only the term as written matches.
	ExactFormOnly bool `json:"exactFormOnly,omitempty"`
}

// Covers reports whether t matches every text the same term with other's settings matches.
func (t SourceTerm) Covers(other SourceTerm) bool {
	return (!t.CaseSensitive || (other.CaseSensitive && t.SourceTerm == other.SourceTerm)) &&
		(!t.ExactFormOnly || other.ExactFormOnly)
}

// AppliesTo reports whether a glossary rule for t applies to source text: the text holds t, and
// none of overriddenBy, the same term in glossaries with a higher priority (sourceContainsTerm in
// TypeScript).
func (t SourceTerm) AppliesTo(text string, overriddenBy []SourceTerm) bool {
	if !ContainsSourceTerm(text, t.SourceTerm, t.CaseSensitive, t.ExactFormOnly) {
		return false
	}
	for _, higher := range overriddenBy {
		if ContainsSourceTerm(text, higher.SourceTerm, higher.CaseSensitive, higher.ExactFormOnly) {
			return false
		}
	}
	return true
}

// containsOnBoundaries matches a normalised term on token boundaries. Scripts written without
// spaces between words have no token boundaries, so there it is a plain substring match.
func containsOnBoundaries(text, term string) bool {
	if hasUnspacedScript(term) {
		return strings.Contains(text, term)
	}
	for start := 0; start < len(text); {
		index := strings.Index(text[start:], term)
		if index < 0 {
			break
		}
		matchStart := start + index
		matchEnd := matchStart + len(term)
		before, _ := utf8.DecodeLastRuneInString(text[:matchStart])
		after, _ := utf8.DecodeRuneInString(text[matchEnd:])
		if (matchStart == 0 || !isTermRune(before)) && (matchEnd == len(text) || !isTermRune(after)) {
			return true
		}
		start = matchEnd
	}
	return false
}

func containsVariant(text, term string) bool {
	textTokens, termTokens := tokens(text), tokens(term)
	if len(termTokens) == 0 || len(textTokens) < len(termTokens) {
		return false
	}
	for i := 0; i+len(termTokens) <= len(textTokens); i++ {
		matched := true
		for j, termToken := range termTokens {
			if !tokensMatch(textTokens[i+j], termToken) {
				matched = false
				break
			}
		}
		if matched {
			return true
		}
	}
	return false
}

func isTermRune(r rune) bool {
	return unicode.IsLetter(r) || unicode.IsMark(r) || unicode.IsNumber(r) || r == '_' || r == '-'
}

// unspacedScripts are written without spaces between words.
var unspacedScripts = []*unicode.RangeTable{
	unicode.Han, unicode.Hiragana, unicode.Katakana, unicode.Hangul,
	unicode.Thai, unicode.Lao, unicode.Khmer, unicode.Myanmar,
}

func hasUnspacedScript(value string) bool {
	for _, r := range value {
		if unicode.IsOneOf(unspacedScripts, r) {
			return true
		}
	}
	return false
}

func tokens(value string) []string {
	return strings.FieldsFunc(value, func(r rune) bool { return !isTermRune(r) })
}

func tokensMatch(textToken, termToken string) bool {
	if textToken == termToken {
		return true
	}
	if utf8.RuneCountInString(textToken) >= minIngPrefixLetters && strings.HasSuffix(termToken, "ing") &&
		strings.HasPrefix(termToken, textToken) {
		return true
	}
	if trailingSVariant(textToken, termToken) {
		return true
	}
	return !strings.HasSuffix(termToken, "ing") && trailingSVariant(termToken, textToken)
}

// trailingSVariant reports whether plural is singular with a trailing "s", for a regular
// alphabetic word ("refund"/"refunds", not "new"/"news").
func trailingSVariant(singular, plural string) bool {
	singular, plural = strings.ToLower(singular), strings.ToLower(plural)
	if utf8.RuneCountInString(singular) < minTrailingSLetters || plural != singular+"s" {
		return false
	}
	for _, r := range singular {
		if !unicode.IsLetter(r) {
			return false
		}
	}
	return true
}

// NormalizeLocale folds a locale for comparison: lowercase, with "-" for "_".
func NormalizeLocale(locale string) string {
	return strings.ToLower(strings.ReplaceAll(strings.TrimSpace(locale), "_", "-"))
}

// Language is the language of a locale: "fr" for "fr-FR".
func Language(locale string) string {
	normalized := NormalizeLocale(locale)
	if i := strings.IndexByte(normalized, '-'); i >= 0 {
		return normalized[:i]
	}
	return normalized
}

// ForLocale returns the items for a locale: those with exactly that locale (ignoring case and
// "_" vs "-"), or, when there are none, those with its language alone ("fr" items for "fr-FR").
func ForLocale[T any](items []T, locale string, localeOf func(T) string) []T {
	wanted := NormalizeLocale(locale)
	var exact []T
	for _, item := range items {
		if NormalizeLocale(localeOf(item)) == wanted {
			exact = append(exact, item)
		}
	}
	if len(exact) > 0 {
		return exact
	}
	language := Language(locale)
	if language == "" || language == wanted {
		return nil
	}
	var fallback []T
	for _, item := range items {
		if NormalizeLocale(localeOf(item)) == language {
			fallback = append(fallback, item)
		}
	}
	return fallback
}
