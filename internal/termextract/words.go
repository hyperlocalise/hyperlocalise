package termextract

import (
	"regexp"
	"strings"
	"unicode"
	"unicode/utf16"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/wordbreak"
)

type stopKind uint8

const (
	// notStop is a word that can be anywhere in a term.
	notStop stopKind = iota
	// stopAtEdge is a word such as "of": inside a term, but not its first or last word.
	stopAtEdge
	// stopAlways is a word that no term holds.
	stopAlways
)

// word is one word of a text, with its byte offsets.
type word struct {
	start, end int
	// folded is the word without its capitals and, in English, its plural ending.
	folded string
	// joined says that only spaces, or in some languages nothing, are between it and the word before.
	joined        bool
	sentenceStart bool
	stop          stopKind
}

const (
	minWordLetters         = 3
	minUnspacedWordLetters = 2
)

var (
	// skipped is what a text holds besides words people read: our own markers, web and email
	// addresses, tags, and the placeholders of the usual formats.
	skipped = regexp.MustCompile(strings.Join([]string{
		"\x1e[^\x1f]*\x1f",
		`(?i:https?://|www\.)[^\s<>"]+`,
		`[\w.+-]+@[\w-]+\.[\w.-]+`,
		`</?[A-Za-z][^<>]*>`,
		`<!--.*?-->`,
		`&#?\w+;`,
		`\$?\{\{[^{}]*\}\}`,
		`[$%#]?\{\s*[\w.$-]*\s*\}`,
		`\{\s*[\w.$-]+\s*,\s*(?:number|date|time)\b[^{}]*\}`,
		`%\([\w.]+\)[a-zA-Z]`,
		`%(?:\d+\$)?[-+0#]*\d*(?:\.\d+)?(?:l{0,2}[diufs]|[@xXc])`,
	}, "|"))
	// messageArgument is the start of an ICU plural or select, and messageBranch that of one of its
	// branches. What a branch says is text.
	messageArgument = regexp.MustCompile(`\{\s*[\w.$-]+\s*,\s*(?:plural|selectordinal|select)\s*,(?:\s*offset:\d+)?`)
	messageBranch   = regexp.MustCompile(`(?:=\d+|[\w-]+)\s*\{`)
)

const blank = '\x00'

// readable returns text with everything that is not read as words blanked out. It is as long as
// text, so offsets hold for both.
func readable(text string) string {
	if !strings.ContainsAny(text, "\x1e{}%<&@/") && !strings.Contains(strings.ToLower(text), "www.") {
		return text
	}
	out := []byte(text)
	blankOut := func(pattern *regexp.Regexp) {
		for _, match := range pattern.FindAllIndex(out, -1) {
			for i := match[0]; i < match[1]; i++ {
				out[i] = blank
			}
		}
	}
	if messageArgument.Match(out) {
		// "# items" of "{count, plural, other {# items}}" stays.
		blankOut(messageArgument)
		blankOut(messageBranch)
	}
	blankOut(skipped)
	return string(out)
}

// words splits text into its words.
func (l language) words(text string) []word {
	text = readable(text)
	var spans [][2]int
	if isUnspaced(text) {
		spans = segmentSpans(text)
	} else {
		spans = l.spacedSpans(text)
	}
	words := make([]word, 0, len(spans))
	previousEnd, lastWordEnd := 0, -1
	sentenceStart := true
	for _, span := range spans {
		gap, written := text[previousEnd:span[0]], text[span[0]:span[1]]
		if strings.ContainsAny(gap, ".!?:;\n\x00•…。！？：；|/") {
			sentenceStart = true
		}
		previousEnd = span[1]
		if !strings.ContainsFunc(written, unicode.IsLetter) || strings.Contains(written, "_") {
			// A number or a code parts the words around it.
			sentenceStart = false
			continue
		}
		w := word{start: span[0], end: span[1], folded: l.fold(written), sentenceStart: sentenceStart}
		w.joined = lastWordEnd >= 0 && joins(text[lastWordEnd:w.start])
		w.stop = l.stopKindOf(written, w.folded)
		words = append(words, w)
		lastWordEnd = w.end
		sentenceStart = false
	}
	return words
}

// joins reports whether two words with gap between them can be in one phrase.
func joins(gap string) bool {
	for _, r := range gap {
		if r == '\n' || r == '\r' || !unicode.IsSpace(r) && !isApostrophe(r) {
			return false
		}
	}
	return true
}

func isApostrophe(r rune) bool { return r == '\'' || r == '’' }

// spacedSpans finds the words of a text that puts spaces between them. A hyphen or an apostrophe
// between two letters is part of the word, but French and Italian end a word after one: l'article.
func (l language) spacedSpans(text string) [][2]int {
	var spans [][2]int
	start, previous := -1, rune(0)
	flush := func(end int) {
		if start >= 0 {
			for end > start && (!l.elides || !isApostrophe(previous)) {
				r, size := utf8.DecodeLastRuneInString(text[start:end])
				if r != '-' && !isApostrophe(r) {
					break
				}
				end -= size
			}
			spans = append(spans, [2]int{start, end})
			start = -1
		}
	}
	for i, r := range text {
		switch {
		case unicode.IsLetter(r) || unicode.IsNumber(r) || r == '_':
			if start >= 0 && l.elides && isApostrophe(previous) {
				flush(i)
			}
			if start < 0 {
				start = i
			}
		case unicode.IsMark(r):
		case (r == '-' || isApostrophe(r)) && start >= 0 && previous != '-' && !isApostrophe(previous):
		default:
			flush(i)
		}
		previous = r
	}
	flush(len(text))
	if l.code == "en" {
		for i, span := range spans {
			written := text[span[0]:span[1]]
			for _, possessive := range []string{"'s", "’s"} {
				if rest, ok := strings.CutSuffix(written, possessive); ok && stopWords["en"][strings.ToLower(rest)] == notStop {
					spans[i][1] = span[0] + len(rest)
				}
			}
		}
	}
	return spans
}

// segmentSpans finds the words of a text that puts no spaces between them, with ICU's dictionaries.
func segmentSpans(text string) [][2]int {
	// wordbreak counts in UTF-16 units.
	byteAt := make([]int, 0, len(text)+1)
	for i, r := range text {
		for range max(utf16.RuneLen(r), 1) {
			byteAt = append(byteAt, i)
		}
	}
	byteAt = append(byteAt, len(text))
	var spans [][2]int
	for _, segment := range wordbreak.Segments(text) {
		if !segment.WordLike {
			continue
		}
		span := [2]int{byteAt[segment.Start], byteAt[segment.End]}
		// The dictionary cuts Katakana words it does not know into pieces that are not words.
		if last := len(spans) - 1; last >= 0 && spans[last][1] == span[0] && isKatakana(text[spans[last][0]:span[1]]) {
			spans[last][1] = span[1]
			continue
		}
		spans = append(spans, span)
	}
	return spans
}

func isKatakana(text string) bool {
	return !strings.ContainsFunc(text, func(r rune) bool { return !unicode.Is(unicode.Katakana, r) && r != 'ー' })
}

// unspacedScripts are written without spaces between words.
var unspacedScripts = []*unicode.RangeTable{
	unicode.Han, unicode.Hiragana, unicode.Katakana, unicode.Thai, unicode.Lao, unicode.Khmer, unicode.Myanmar,
}

func isUnspaced(text string) bool {
	for i := range len(text) {
		if text[i] >= utf8.RuneSelf {
			return strings.ContainsFunc(text[i:], func(r rune) bool { return unicode.IsOneOf(unspacedScripts, r) })
		}
	}
	return false
}

// canStandAlone reports whether a single word is long enough to be a term.
func (l language) canStandAlone(term string) bool {
	letters := utf8.RuneCountInString(term)
	if isUnspaced(term) {
		return letters >= minUnspacedWordLetters
	}
	return letters >= minWordLetters || letters == 2 && term == strings.ToUpper(term)
}

// hidden is what Context leaves out: markers and tags a reader does not see.
var hidden = regexp.MustCompile("\x1e[^\x1f]*\x1f|</?[A-Za-z][^<>]*>|<!--.*?-->")

// Context returns the text on both sides of an example, on one line. Each side is at most about size
// bytes long, and ends with "…" where it is cut.
func Context(text string, example Example, size int) (before, match, after string) {
	line := func(part string) string {
		part = hidden.ReplaceAllString(part, "")
		return strings.Map(func(r rune) rune {
			if unicode.IsSpace(r) || unicode.IsControl(r) {
				return ' '
			}
			return r
		}, part)
	}
	before, after = line(text[:example.Start]), line(text[example.End:])
	if len(before) > size {
		cut := len(before) - size
		for !utf8.RuneStart(before[cut]) {
			cut++
		}
		// Start with a whole word where there are spaces.
		if space := strings.IndexByte(before[cut:], ' '); space >= 0 && space < size/2 {
			cut += space + 1
		}
		before = "…" + before[cut:]
	}
	if len(after) > size {
		cut := size
		for !utf8.RuneStart(after[cut]) {
			cut--
		}
		if space := strings.LastIndexByte(after[:cut], ' '); space > size/2 {
			cut = space
		}
		after = after[:cut] + "…"
	}
	return before, collapseSpace(text[example.Start:example.End]), after
}
