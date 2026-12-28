package segmentvalidate

import (
	"regexp"
	"strings"
	"unicode/utf8"
)

// The web app counts by the same rule in src/packages/strings/describing-strings/translation-length.ts, so the field, the row
// and QA always agree.
var (
	branchHeaderPattern   = regexp.MustCompile(`^\{\s*[^\s{},]+\s*,\s*(?:plural|select|selectordinal)\s*,`)
	branchOffsetPattern   = regexp.MustCompile(`^\s*offset\s*:\s*-?\d+`)
	branchSelectorPattern = regexp.MustCompile(`^\s*[^\s{}]+\s*\{`)
	branchEndPattern      = regexp.MustCompile(`^\s*\}`)
)

// TranslationLength returns how many characters of text count against a length limit: Unicode
// code points, so an emoji is one. A person only ever sees one form of a plural or select, so
// its longest form counts and its ICU code does not. "#" and placeholders count as they are
// written. A message with broken syntax counts whole.
func TranslationLength(text string, format MessageFormat) int {
	runes := utf8.RuneCountInString(text)
	if !ParseMessageFormat(string(format)).parsesICU() ||
		!strings.Contains(text, "{") ||
		(!strings.Contains(text, "plural") && !strings.Contains(text, "select")) {
		return runes
	}
	length, _, ok := measureText(text, false)
	if !ok {
		return runes
	}
	return length
}

// measureText counts text up to its end or, when nested, up to the brace that closes it. It
// returns the count and how many bytes it read.
func measureText(text string, nested bool) (length, read int, ok bool) {
	depth := 0
	for read < len(text) {
		rest := text[read:]
		if rest[0] == '\'' && len(rest) > 1 && strings.IndexByte("{}'<>|#", rest[1]) >= 0 {
			end := quoteEnd(rest)
			length += utf8.RuneCountInString(rest[:end])
			read += end
			continue
		}
		switch rest[0] {
		case '{':
			if header := branchHeaderPattern.FindString(rest); header != "" {
				branch, end, closed := measureBranches(rest[len(header):])
				if !closed {
					return 0, 0, false
				}
				length += branch
				read += len(header) + end
				continue
			}
			depth++
		case '}':
			if depth == 0 && nested {
				return length, read + 1, true
			}
			depth = max(0, depth-1)
		}
		_, size := utf8.DecodeRuneInString(rest)
		length++
		read += size
	}
	return length, read, !nested
}

// quoteEnd returns where a quoted part ends. Quotes write braces as text, and two in a row are one quote mark.
func quoteEnd(text string) int {
	if text[1] == '\'' {
		return 2
	}
	for at := 1; at < len(text); at++ {
		if text[at] != '\'' {
			continue
		}
		if at+1 >= len(text) || text[at+1] != '\'' {
			return at + 1
		}
		at++
	}
	return len(text)
}

func measureBranches(text string) (longest, read int, ok bool) {
	read = len(branchOffsetPattern.FindString(text))
	for {
		if end := branchEndPattern.FindString(text[read:]); end != "" {
			return longest, read + len(end), true
		}
		selector := branchSelectorPattern.FindString(text[read:])
		if selector == "" {
			return 0, 0, false
		}
		read += len(selector)
		length, end, closed := measureText(text[read:], true)
		if !closed {
			return 0, 0, false
		}
		longest = max(longest, length)
		read += end
	}
}
