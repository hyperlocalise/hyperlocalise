package spellcheck

import (
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

// UnacceptedWords returns the words of s that no accepted entry covers, in
// source order. A word inside an accepted phrase ("Hyper Localise", "Node.js")
// is covered there, but not where it appears on its own.
// Callers are responsible for deduplication.
func UnacceptedWords(s string, accepted AcceptedWords) []string {
	var out []string
	for _, word := range unacceptedWords(s, accepted) {
		out = append(out, word.text)
	}
	return out
}

// unacceptedWords also notes which words are in a case-sensitive phrase that is
// written with other capitals: see phraseWord.
func unacceptedWords(s string, accepted AcceptedWords) []phraseWord {
	fragment := stripPlaceholders(stripMarkup(s))
	var words []phraseWord
	eachWord(fragment, func(word string, start, end int) {
		words = append(words, phraseWord{text: word, start: start, end: end, accepted: accepted.Accept(word)})
	})
	if accepted.Empty() {
		return words
	}
	accepted.markPhrases(fragment, words)

	if len(accepted.exactFolded.phrases) > 0 {
		inPhrase := slices.Clone(words)
		for i := range inPhrase {
			inPhrase[i].accepted = false
		}
		accepted.exactFolded.markPhrases(fragment, inPhrase, foldText)
		for i := range words {
			words[i].phraseCase = inPhrase[i].accepted
		}
	}
	return slices.DeleteFunc(words, func(word phraseWord) bool { return word.accepted })
}

type phraseWord struct {
	text       string
	start, end int
	accepted   bool
	// phraseCase is set on a word of a case-sensitive phrase, such as "zorblax" of
	// "zorblax quuxware" when the dictionary has "Zorblax Quuxware".
	phraseCase bool
}

// markPhrases marks the words covered by an accepted phrase. Formatting tags
// match both as a space and as nothing: "<b>Hyper</b><i>Localise</i>" is
// "Hyper Localise", and "Node.<b>js</b>" is "Node.js".
func (a AcceptedWords) markPhrases(fragment string, words []phraseWord) {
	a.folded.markPhrases(fragment, words, foldText)
	a.exact.markPhrases(fragment, words, exactText)
}

// markPhrases compares fragment in the form fold gives it, which must be the
// form the entries are stored in.
func (e entrySet) markPhrases(fragment string, words []phraseWord, fold func(string) string) {
	if len(e.phrases) == 0 || len(words) == 0 {
		return
	}
	e.markFoldedPhrases(fragment, words, false, fold)
	if strings.IndexByte(fragment, inlineTagGap) >= 0 {
		e.markFoldedPhrases(fragment, words, true, fold)
	}
}

func (e entrySet) markFoldedPhrases(fragment string, source []phraseWord, joinTags bool, fold func(string) string) {
	text, words := foldFragment(fragment, source, joinTags, fold)
	defer func() {
		for i := range words {
			source[i].accepted = words[i].accepted
		}
	}()

	first := 0
	prev := rune(' ')
	for pos, r := range text {
		starts := phraseBoundary(prev, r)
		prev = r
		for first < len(words) && words[first].end <= pos {
			first++
		}
		if first == len(words) {
			return
		}
		// A phrase never starts inside a word: "Node.js" is not in "semi-node.js".
		if !starts || words[first].start < pos {
			continue
		}
		for _, phrase := range e.phrases[phraseKey(text[pos:])] {
			if strings.HasPrefix(text[pos:], phrase) {
				markPhraseWords(text, words[first:], pos+len(phrase))
			}
		}
	}
}

// markPhraseWords marks the words up to end, unless end is inside a word.
func markPhraseWords(text string, words []phraseWord, end int) {
	last, _ := utf8.DecodeLastRuneInString(text[:end])
	next, size := utf8.DecodeRuneInString(text[end:])
	if size > 0 && !phraseBoundary(last, next) {
		return
	}
	count := 0
	for count < len(words) && words[count].start < end {
		if words[count].end > end {
			return
		}
		count++
	}
	for i := range words[:count] {
		words[i].accepted = true
	}
}

// foldFragment returns fragment in the form phrases are stored in, and a copy
// of words with each range moved to its place in the result. joinTags drops
// formatting tags instead of making them spaces.
func foldFragment(fragment string, source []phraseWord, joinTags bool, fold func(string) string) (string, []phraseWord) {
	words := slices.Clone(source)
	var b strings.Builder
	b.Grow(len(fragment))
	from := 0
	for i := range words {
		word := &words[i]
		foldGap(&b, fragment[from:word.start], joinTags, fold)
		from = word.end
		word.start = b.Len()
		b.WriteString(fold(strings.TrimSpace(word.text)))
		word.end = b.Len()
	}
	foldGap(&b, fragment[from:], joinTags, fold)
	return b.String(), words
}

// foldGap writes the text between two words: entities are decoded, spaces
// collapse to one, and the rest is folded. A placeholderGap is kept, so no
// phrase matches across it.
func foldGap(b *strings.Builder, gap string, joinTags bool, fold func(string) string) {
	if gap == " " {
		b.WriteByte(' ')
		return
	}
	var raw strings.Builder
	space := false
	write := func(text string) {
		for _, r := range text {
			switch {
			case r == placeholderGap:
				space = false
				raw.WriteRune(r)
			case r == inlineTagGap && joinTags:
			case unicode.IsSpace(r):
				if !space {
					raw.WriteByte(' ')
				}
				space = true
			case r == softHyphen:
			default:
				space = false
				raw.WriteRune(r)
			}
		}
	}
	for i := 0; i < len(gap); {
		if gap[i] == '&' {
			if decoded, end, ok := scanEntity(gap, i); ok {
				write(decoded)
				i = end
				continue
			}
		}
		_, size := utf8.DecodeRuneInString(gap[i:])
		write(gap[i : i+size])
		i += size
	}
	b.WriteString(fold(raw.String()))
}

// isPhrase reports whether a folded entry can only be matched against running
// text, because Tokenize never returns it as one word.
func isPhrase(entry string) bool {
	return strings.ContainsFunc(entry, func(r rune) bool {
		return r == ' ' || r == '.' || r == '&' || unicode.IsDigit(r)
	})
}

// phraseKey is the leading run of letters, marks and digits of folded text, or
// its first character when it starts with another one (".NET").
func phraseKey(text string) string {
	end := strings.IndexFunc(text, func(r rune) bool { return !isPhraseWordRune(r) })
	if end < 0 {
		return text
	}
	if end == 0 {
		_, end = utf8.DecodeRuneInString(text)
	}
	return text[:end]
}

func isPhraseWordRune(r rune) bool {
	return isWordChar(r) || isIdentifierOnlyRune(r)
}

// phraseBoundary reports whether a phrase may start or end between two runes.
func phraseBoundary(before, after rune) bool {
	return !isPhraseWordRune(before) || !isPhraseWordRune(after)
}
