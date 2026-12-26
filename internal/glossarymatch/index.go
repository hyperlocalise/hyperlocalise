package glossarymatch

import (
	"slices"
	"strings"
	"unicode/utf8"
)

// TermIndex narrows a glossary to the terms a text may hold, so checking a text costs as much as
// the text is long, not as much as the glossary is large. It knows no term settings: a candidate
// still has to pass ContainsTerm or SourceTerm.AppliesTo.
type TermIndex struct {
	size int
	// byToken holds each term under its longest token.
	byToken map[string][]int
	// byIngPrefix holds a term whose longest token ends in "ing" under that token's prefixes,
	// because "book" matches "booking".
	byIngPrefix map[string][]int
	// byStart holds the terms matched as plain substrings under their first two characters:
	// those in scripts without spaces, and those without any token, such as "++".
	byStart map[string][]int
}

func NewTermIndex() *TermIndex {
	return &TermIndex{byToken: map[string][]int{}, byIngPrefix: map[string][]int{}, byStart: map[string][]int{}}
}

// Add indexes the next term. Candidates names it by its position, counted from 0.
func (x *TermIndex) Add(term string) {
	id := x.size
	x.size++
	term = strings.ToLower(term)
	if term == "" {
		return
	}
	longest := ""
	if !hasUnspacedScript(term) {
		for _, token := range tokens(term) {
			if len(token) > len(longest) {
				longest = token
			}
		}
	}
	if longest == "" {
		start := firstRunes(term, 2)
		x.byStart[start] = append(x.byStart[start], id)
		return
	}
	x.byToken[longest] = append(x.byToken[longest], id)
	if strings.HasSuffix(longest, "ing") {
		letters := 0
		for end := range longest {
			if letters >= minIngPrefixLetters {
				x.byIngPrefix[longest[:end]] = append(x.byIngPrefix[longest[:end]], id)
			}
			letters++
		}
	}
}

// Candidates returns, in the order they were added, the positions of every term that text may
// hold. A term that is not returned does not match text under any setting.
func (x *TermIndex) Candidates(text string) []int {
	text = strings.ToLower(text)
	var ids []int
	// A list of terms is added once, however often the text repeats the words that lead to it.
	// Its first element identifies it.
	added := map[*int]struct{}{}
	add := func(terms []int) {
		if len(terms) == 0 {
			return
		}
		if _, ok := added[&terms[0]]; ok {
			return
		}
		added[&terms[0]] = struct{}{}
		ids = append(ids, terms...)
	}
	if len(x.byToken) > 0 {
		for _, token := range tokens(text) {
			add(x.byToken[token])
			add(x.byIngPrefix[token])
			// The trailing-"s" forms tokensMatch accepts, both ways.
			add(x.byToken[token+"s"])
			if singular, ok := strings.CutSuffix(token, "s"); ok {
				add(x.byToken[singular])
			}
		}
	}
	if len(x.byStart) > 0 {
		for start := range text {
			add(x.byStart[firstRunes(text[start:], 2)])
			add(x.byStart[firstRunes(text[start:], 1)])
		}
	}
	slices.Sort(ids)
	return slices.Compact(ids)
}

// firstRunes returns the first n characters of value, or all of it when it is shorter.
func firstRunes(value string, n int) string {
	end := 0
	for ; n > 0 && end < len(value); n-- {
		_, size := utf8.DecodeRuneInString(value[end:])
		end += size
	}
	return value[:end]
}
