// Package memorymatch scores how close a source text is to translation memory entries, the way
// Reports records match bands. It is a port of the web app's
// src/lib/reporting/memory-match-index.ts and must give identical scores: keep the two in step,
// and check both against testdata/golden.json.
package memorymatch

import (
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"
)

// NormalizeSourceText is normalizeTranslationMemorySourceText: NFKC, each run of whitespace
// as one space, trimmed. Case is kept, so "US" and "us" are different texts.
func NormalizeSourceText(text string) string {
	if normalized, ok := normalizeASCII(text); ok {
		return normalized
	}
	text = norm.NFKC.String(text)
	text = strings.TrimFunc(text, isSourceSpace)
	var builder strings.Builder
	builder.Grow(len(text))
	inSpace := false
	for _, r := range text {
		if isSourceSpace(r) {
			if !inSpace {
				builder.WriteByte(' ')
			}
			inSpace = true
			continue
		}
		inSpace = false
		builder.WriteRune(r)
	}
	return builder.String()
}

// normalizeASCII normalizes text that is all ASCII, which NFKC leaves unchanged: it
// reports false for any other text.
func normalizeASCII(text string) (string, bool) {
	start, end := 0, len(text)
	for i := 0; i < len(text); i++ {
		if text[i] >= utf8.RuneSelf {
			return "", false
		}
	}
	for start < end && isASCIISpace(text[start]) {
		start++
	}
	for end > start && isASCIISpace(text[end-1]) {
		end--
	}
	text = text[start:end]
	changed := false
	for i := 0; i < len(text); i++ {
		c := text[i]
		if isASCIISpace(c) && (c != ' ' || (i+1 < len(text) && isASCIISpace(text[i+1]))) {
			changed = true
			break
		}
	}
	if !changed {
		return text, true
	}
	buffer := make([]byte, 0, len(text))
	inSpace := false
	for i := 0; i < len(text); i++ {
		c := text[i]
		if isASCIISpace(c) {
			if !inSpace {
				buffer = append(buffer, ' ')
			}
			inSpace = true
			continue
		}
		inSpace = false
		buffer = append(buffer, c)
	}
	return string(buffer), true
}

func isASCIISpace(c byte) bool {
	return c == ' ' || (c >= '\t' && c <= '\r')
}

// isSourceSpace is the web app's SOURCE_WHITESPACE_RUN set: JavaScript's \s plus U+0085, which is
// Go's unicode.IsSpace plus the byte-order mark.
func isSourceSpace(r rune) bool {
	return unicode.IsSpace(r) || r == '\uFEFF'
}

// lessUTF16 is JavaScript's string < : it compares UTF-16 code units, which orders a character
// above U+FFFF before U+E000 to U+FFFF, unlike Go's byte (code point) order.
func lessUTF16(left, right string) bool {
	i := 0
	for i < len(left) && i < len(right) && left[i] == right[i] {
		i++
	}
	if i == len(left) || i == len(right) {
		return len(left) < len(right) && i == len(left)
	}
	// Back up to the start of the differing characters.
	for i > 0 && !utf8.RuneStart(left[i]) {
		i--
	}
	a, _ := utf8.DecodeRuneInString(left[i:])
	b, _ := utf8.DecodeRuneInString(right[i:])
	return utf16Key(a) < utf16Key(b)
}

// utf16Key orders characters as their first UTF-16 code unit does.
func utf16Key(r rune) int64 {
	if r >= 0xE000 && r <= 0xFFFF {
		return int64(r) + 0x200000
	}
	return int64(r)
}
