package spellcheck

import (
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
)

// UUIDs are skipped explicitly to avoid fragmenting them into meaningless single-letter tokens.
var uuidPattern = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b`)

const urlTrailingCutset = ".,;:!?\"')]"

// scanWords appends user-visible words in source order, using rendered
// spelling for decoded entities.
func scanWords(fragment string, out []string) []string {
	eachWord(fragment, func(word string, _, _ int) {
		out = append(out, word)
	})
	return out
}

// eachWord calls emit for every user-visible word in source order, with the
// byte range it came from. The word can differ from fragment[start:end]: its
// entities are decoded and its soft hyphens removed.
func eachWord(fragment string, emit func(word string, start, end int)) {
	for i := 0; i < len(fragment); {
		ch := fragment[i]

		switch ch {
		case '%', '$':
			if end, ok := scanPrintfPlaceholder(fragment, i); ok {
				i = end
				continue
			}
		case ']':
			if end, ok := scanMarkdownLinkTail(fragment, i+1); ok {
				i = end
				continue
			}
		case '&':
			if decoded, end, ok := scanEntity(fragment, i); ok {
				if isAllWordChars(decoded) {
					token, runEnd := scanWordRun(fragment, i)
					emit(token, i, runEnd)
					i = runEnd
					continue
				}
				i = end
				continue
			}
		}

		if isHexDigitByte(ch) {
			if end, ok := scanUUID(fragment, i); ok {
				i = end
				continue
			}
		}
		if ch == 'h' || ch == 'H' || ch == 'w' || ch == 'W' {
			if end, ok := scanBareURL(fragment, i); ok {
				i = end
				continue
			}
		}

		if ch == ':' {
			if end, ok := scanColonPlaceholder(fragment, i); ok {
				i = end
				continue
			}
		}

		r, size := utf8.DecodeRuneInString(fragment[i:])
		if isIdentifierOnlyRune(r) {
			// Numbers, ordinals (1st, 3rd) and identifiers (_id, 2fa).
			i = skipIdentifier(fragment, i)
			continue
		}
		if isWordChar(r) {
			token, end := scanWordRun(fragment, i)
			if next, _ := utf8.DecodeRuneInString(fragment[end:]); isIdentifierOnlyRune(next) {
				// Letters glued to digits or underscores are codes and
				// identifiers (Web3, iPhone15, user_id), not words.
				i = skipIdentifier(fragment, end)
				continue
			}
			emit(token, i, end)
			i = end
			continue
		}
		i += size
	}
}

// isIdentifierOnlyRune reports runes that never appear in a spelled word but
// do appear in numbers, codes and variable names.
func isIdentifierOnlyRune(r rune) bool {
	return r == '_' || unicode.IsDigit(r)
}

func skipIdentifier(fragment string, start int) int {
	i := start
	for i < len(fragment) {
		r, size := utf8.DecodeRuneInString(fragment[i:])
		if !isWordChar(r) && !isIdentifierOnlyRune(r) {
			break
		}
		i += size
	}
	return i
}

// scanColonPlaceholder matches Laravel/Rails style ":name" placeholders.
// The colon must start the fragment or follow whitespace so ordinary
// punctuation ("Note: this", "Note:this") is not affected.
func scanColonPlaceholder(fragment string, start int) (int, bool) {
	if start > 0 {
		prev, _ := utf8.DecodeLastRuneInString(fragment[:start])
		if !unicode.IsSpace(prev) {
			return 0, false
		}
	}
	r, _ := utf8.DecodeRuneInString(fragment[start+1:])
	if !isASCIILetterRune(r) {
		return 0, false
	}
	end := start + 1
	for end < len(fragment) {
		ch := fragment[end]
		if isASCIILetter(ch) || (ch >= '0' && ch <= '9') || ch == '_' {
			end++
			continue
		}
		break
	}
	return end, true
}

func isASCIILetterRune(r rune) bool {
	return r < utf8.RuneSelf && isASCIILetter(byte(r))
}

// Regex scans look at a bounded window from the current position. Matching
// against the whole remaining fragment made every candidate byte cost
// O(len(fragment)), so long segments tokenized in quadratic time.
const (
	maxPlaceholderScanBytes = 128
	uuidScanBytes           = 37 // 36-byte UUID plus one byte for the \b check
	maxEntityScanBytes      = 40
)

func scanWindow(fragment string, start, size int) string {
	end := start + size
	if end > len(fragment) {
		end = len(fragment)
	}
	return fragment[start:end]
}

func scanPrintfPlaceholder(fragment string, start int) (int, bool) {
	loc := segmentvalidate.ExtraPlaceholderPattern.FindStringIndex(scanWindow(fragment, start, maxPlaceholderScanBytes))
	if loc == nil || loc[0] != 0 {
		return 0, false
	}
	if fragment[start] == '%' && segmentvalidate.IsEscapedPercentAt(fragment, start) {
		return 0, false
	}
	return start + loc[1], true
}

func scanUUID(fragment string, start int) (int, bool) {
	// Cheap shape check first: this runs at every word starting with a-f.
	if len(fragment)-start < uuidScanBytes-1 || fragment[start+8] != '-' {
		return 0, false
	}
	loc := uuidPattern.FindStringIndex(scanWindow(fragment, start, uuidScanBytes))
	if loc == nil || loc[0] != 0 {
		return 0, false
	}
	return start + loc[1], true
}

var bareURLPrefixes = []string{"https://", "http://", "www."}

// scanBareURL matches http(s):// and www. URLs up to the next whitespace,
// excluding trailing sentence punctuation.
func scanBareURL(fragment string, start int) (int, bool) {
	rest := fragment[start:]
	prefixLen := 0
	for _, prefix := range bareURLPrefixes {
		if len(rest) >= len(prefix) && strings.EqualFold(rest[:len(prefix)], prefix) {
			prefixLen = len(prefix)
			break
		}
	}
	if prefixLen == 0 {
		return 0, false
	}

	end := prefixLen
	for end < len(rest) {
		r, size := utf8.DecodeRuneInString(rest[end:])
		if unicode.IsSpace(r) {
			break
		}
		end += size
	}
	if end == prefixLen {
		return 0, false
	}

	trimmed := strings.TrimRight(rest[:end], urlTrailingCutset)
	if len(trimmed) <= prefixLen {
		return 0, false
	}
	return start + len(trimmed), true
}

func scanMarkdownLinkTail(fragment string, start int) (int, bool) {
	if start >= len(fragment) {
		return 0, false
	}
	switch fragment[start] {
	case '(':
		return scanBalancedTail(fragment, start, '(', ')')
	case '[':
		return scanBalancedTail(fragment, start, '[', ']')
	default:
		return 0, false
	}
}

func scanBalancedTail(fragment string, start int, open, close byte) (int, bool) {
	depth := 1
	for i := start + 1; i < len(fragment); i++ {
		switch fragment[i] {
		case '\\':
			if i+1 < len(fragment) {
				i++
			}
		case open:
			depth++
		case close:
			depth--
			if depth == 0 {
				return i + 1, true
			}
		}
	}
	return 0, false
}

func isWordChar(r rune) bool {
	return unicode.IsLetter(r) || unicode.IsMark(r)
}

func isApostrophe(r rune) bool {
	switch r {
	case '\'', '\u2019', '\u02BC', '\u02BB':
		return true
	default:
		return false
	}
}

func isHyphen(r rune) bool {
	switch r {
	case '-', '\u2010', '\u2011':
		return true
	default:
		return false
	}
}

const middleDot = '\u00B7'

// joinsWord reports whether r joins the letters around it into one word: an
// apostrophe, a hyphen, or the middle dot of the Catalan "l·l" ("instal·lació").
// Elsewhere a middle dot separates words ("Preu·Data").
func joinsWord(before string, r rune, after string) bool {
	next, _ := utf8.DecodeRuneInString(after)
	if r == middleDot {
		last, _ := utf8.DecodeLastRuneInString(before)
		return unicode.ToLower(last) == 'l' && unicode.ToLower(next) == 'l'
	}
	return (isApostrophe(r) || isHyphen(r)) && isWordChar(next)
}

const softHyphen = '\u00AD'

func isInvisibleJoiner(r rune) bool {
	switch r {
	case softHyphen, '\u200C', '\u200D':
		return true
	default:
		return false
	}
}

func isHexDigitByte(ch byte) bool {
	return (ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F')
}

// scanWordRun returns one maximal word token, decoding recognized entities
// that form part of the word.
func scanWordRun(fragment string, start int) (string, int) {
	i := start
	litStart := start
	var b strings.Builder

	for i < len(fragment) {
		if fragment[i] == '&' {
			decoded, end, ok := scanEntity(fragment, i)
			if !ok {
				break
			}
			if isAllWordChars(decoded) {
				b.WriteString(fragment[litStart:i])
				b.WriteString(decoded)
				i = end
				litStart = i
				continue
			}
			if i > start {
				if r, single := decodedSingleRune(decoded); single && joinsWord(fragment[start:i], r, fragment[end:]) {
					b.WriteString(fragment[litStart:i])
					b.WriteRune(r)
					i = end
					litStart = i
					continue
				}
			}
			break
		}

		r, size := utf8.DecodeRuneInString(fragment[i:])
		if isWordChar(r) {
			i += size
			continue
		}
		if isInvisibleJoiner(r) && i > start {
			nr, nsize := utf8.DecodeRuneInString(fragment[i+size:])
			if nsize > 0 && isWordChar(nr) {
				if r == softHyphen {
					// Soft hyphens are hyphenation hints, not part of the
					// spelling: "Donau\u00ADdampf" is checked as "Donaudampf".
					b.WriteString(fragment[litStart:i])
					i += size
					litStart = i
					continue
				}
				// ZWJ/ZWNJ shape Indic and Persian script inside a word.
				i += size
				continue
			}
		}
		if joinsWord(fragment[start:i], r, fragment[i+size:]) {
			i += size
			continue
		}
		break
	}

	if litStart == start {
		return fragment[start:i], i
	}
	b.WriteString(fragment[litStart:i])
	return b.String(), i
}
