package reportcapture

import (
	"regexp"
	"strings"
	"unicode"

	"github.com/clipperhouse/uax29/v2/graphemes"
	"github.com/clipperhouse/uax29/v2/words"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/icuparser"
)

// Match bands, as MATCH_BUCKETS in the web app's src/lib/reporting/word-analysis.ts.
const (
	BucketRepetition  = "repetition"
	BucketInContext   = "101"
	BucketExact       = "100"
	BucketHigh        = "95-99"
	BucketFuzzy       = "85-94"
	BucketLowFuzzy    = "75-84"
	BucketLow         = "50-74"
	BucketNew         = "new"
	BucketUnavailable = "unavailable"
)

const (
	// ExactMatchScore is EXACT_MEMORY_MATCH_SCORE: the memory holds exactly this source text.
	ExactMatchScore = 100
	// InContextMatchScore is IN_CONTEXT_MEMORY_MATCH_SCORE: an exact match translated under the
	// same string key and context note.
	InContextMatchScore = 101
)

// MatchBucket ports matchBucket: the band of a memory score, nil when the memory could not be
// read. A repetition is a copy of a string already recorded, whatever its score.
func MatchBucket(score *int, repetition bool) string {
	switch {
	case repetition:
		return BucketRepetition
	case score != nil && *score == InContextMatchScore:
		return BucketInContext
	case score == nil || *score < 0 || *score > 100:
		return BucketUnavailable
	case *score == 100:
		return BucketExact
	case *score >= 95:
		return BucketHigh
	case *score >= 85:
		return BucketFuzzy
	case *score >= 75:
		return BucketLowFuzzy
	case *score >= 50:
		return BucketLow
	default:
		return BucketNew
	}
}

var (
	// markupPattern is MARKUP_PATTERN: an element tag or a comment, kept as is by a translator.
	markupPattern = regexp.MustCompile(`<!--[\s\S]*?-->|</?[A-Za-z][\w:.-]*(?:[` + jsSpaceClass + `]+[^<>]*?)?/?>`)
	// otherPlaceholderPattern is OTHER_PLACEHOLDER_PATTERN: `{{name}}`, printf `%s`, `${value}`.
	otherPlaceholderPattern = regexp.MustCompile(`\{\{[^}]*\}\}|%\d*\$?[sdif]|\$\{[^}]*\}`)
	// simpleBracePlaceholderPattern is SIMPLE_BRACE_PLACEHOLDER_PATTERN: `{name}` or `{0}`.
	simpleBracePlaceholderPattern = regexp.MustCompile(`\{[\w.-]*\}`)
	jsSpaceRunPattern             = regexp.MustCompile(`[` + jsSpaceClass + `]+`)
)

// jsSpaceClass is JavaScript's `\s`: Unicode white space, line terminators and the byte-order
// mark. Go's `\s` is ASCII only.
const jsSpaceClass = `\t\n\v\f\r \x{00a0}\x{1680}\x{2000}-\x{200a}\x{2028}\x{2029}\x{202f}\x{205f}\x{3000}\x{feff}`

func isJSSpace(r rune) bool {
	switch r {
	case '\t', '\n', '\v', '\f', '\r', ' ', 0x00a0, 0x1680, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff:
		return true
	}
	return r >= 0x2000 && r <= 0x200a
}

// jsTrim is JavaScript's String.prototype.trim.
func jsTrim(text string) string {
	return strings.TrimFunc(text, isJSSpace)
}

// translatableText ports translatableText: the text a translator translates, with tags and
// placeholders removed and every option of an ICU plural or select kept. A string that is not a
// valid ICU message is counted as plain text with only its simple placeholders removed.
func translatableText(source string) string {
	cleaned := markupPattern.ReplaceAllString(source, " ")
	cleaned = otherPlaceholderPattern.ReplaceAllString(cleaned, " ")
	elements, err := icuparser.Parse(cleaned, &icuparser.ParseOptions{IgnoreTag: true, ShouldParseSkeletons: true})
	if err != nil {
		return simpleBracePlaceholderPattern.ReplaceAllString(cleaned, " ")
	}
	return literals(elements)
}

// literals joins a message's literal text with spaces; an argument counts as a space.
func literals(elements []icuparser.Element) string {
	parts := make([]string, len(elements))
	for i, element := range elements {
		switch element := element.(type) {
		case icuparser.LiteralElement:
			parts[i] = element.Value
		case icuparser.TagElement:
			parts[i] = literals(element.Children)
		case icuparser.SelectElement:
			options := make([]string, len(element.Options))
			for j, option := range element.Options {
				options[j] = literals(option.Value)
			}
			parts[i] = strings.Join(options, " ")
		case icuparser.PluralElement:
			options := make([]string, len(element.Options))
			for j, option := range element.Options {
				options[j] = literals(option.Value)
			}
			parts[i] = strings.Join(options, " ")
		default:
			parts[i] = " "
		}
	}
	return strings.Join(parts, " ")
}

// CountSourceWords ports countSourceWords: the word-like segments of the translatable text.
//
// The web app segments with Intl.Segmenter (ICU), this with Unicode word boundaries (UAX #29).
// They agree for languages written with spaces. ICU splits Chinese, Japanese, Thai, Lao, Khmer
// and Burmese runs into words with a dictionary, which UAX #29 does not have: here each Han or
// Hiragana character is a word and a Thai run is one. The locale is kept for parity; ICU tailors
// word breaks for no locale a file job uses.
func CountSourceWords(source, _ string) int {
	count := 0
	iter := words.FromString(translatableText(source))
	for iter.Next() {
		if isWordLike(iter.Value()) {
			count++
		}
	}
	return count
}

// isWordLike is Intl.Segmenter's isWordLike: a segment holding a letter, kana, ideograph or
// number, rather than only spaces, punctuation or symbols.
func isWordLike(segment string) bool {
	for _, r := range segment {
		if unicode.IsLetter(r) || unicode.Is(unicode.Nd, r) {
			return true
		}
	}
	return false
}

// CountSourceCharacters ports countSourceCharacters: user-perceived characters (grapheme clusters)
// of the translatable text, without and with spaces. Runs of white space, including the gaps
// left by removed tags and placeholders, count as one space.
func CountSourceCharacters(source, _ string) (withoutSpaces, withSpaces int) {
	text := jsTrim(jsSpaceRunPattern.ReplaceAllString(translatableText(source), " "))
	spaces := 0
	iter := graphemes.FromString(text)
	for iter.Next() {
		withSpaces++
		if iter.Value() == " " {
			spaces++
		}
	}
	return withSpaces - spaces, withSpaces
}
