package termextract

import (
	"strings"
	"unicode"
)

type language struct {
	code string
	// elides says that an apostrophe ends a word: "l'article", "dell'ordine".
	elides bool
}

func languageOf(locale string) language {
	code, _, _ := strings.Cut(strings.ToLower(strings.ReplaceAll(strings.TrimSpace(locale), "_", "-")), "-")
	switch code {
	case "no", "nn":
		code = "nb"
	}
	return language{code: code, elides: code == "fr" || code == "it" || code == "ca"}
}

func (l language) fold(written string) string {
	folded := strings.ReplaceAll(strings.ToLower(written), "’", "'")
	if l.code == "en" {
		return englishSingular(folded)
	}
	return folded
}

func (l language) isSingular(written string) bool {
	if l.code != "en" {
		return true
	}
	last := written[strings.LastIndexByte(written, ' ')+1:]
	lower := strings.ToLower(last)
	return englishSingular(lower) == lower
}

// notPlural are words that end like a plural and are none.
var notPlural = map[string]bool{
	"always": true, "analytics": true, "atlas": true, "canvas": true, "does": true, "news": true, "perhaps": true, "series": true, "sometimes": true, "species": true,
}

// englishSingular folds a regular plural. It only has to give both forms the same key, so a wrong
// singular does no harm unless it is another word.
func englishSingular(word string) string {
	if len(word) < 4 || !strings.HasSuffix(word, "s") || notPlural[word] {
		return word
	}
	for _, ending := range []string{"ss", "us", "is", "'s"} {
		if strings.HasSuffix(word, ending) {
			return word
		}
	}
	if stem, ok := strings.CutSuffix(word, "ies"); ok && len(stem) > 2 {
		return stem + "y"
	}
	for _, ending := range []string{"sses", "shes", "ches", "xes"} {
		if strings.HasSuffix(word, ending) {
			return strings.TrimSuffix(word, "es")
		}
	}
	return strings.TrimSuffix(word, "s")
}

func (l language) stopKindOf(written, folded string) stopKind {
	lower := strings.ToLower(written)
	if kind := stopWords[l.code][strings.ReplaceAll(lower, "’", "'")]; kind != notStop {
		return kind
	}
	if kind := stopWords[l.code][folded]; kind != notStop {
		return kind
	}
	// Japanese writes particles and endings in Hiragana, and the words that carry the meaning in
	// Kanji or Katakana.
	if l.code == "ja" && !strings.ContainsFunc(written, func(r rune) bool { return !unicode.Is(unicode.Hiragana, r) }) {
		return stopAlways
	}
	return notStop
}

// stopWords holds the words that are never a term, or never its first or last word. A language
// without a list still works: its frequent small words are then among the candidates.
var stopWords = func() map[string]map[string]stopKind {
	all := map[string]map[string]stopKind{}
	for code, list := range stopWordLists {
		kinds := map[string]stopKind{}
		for _, w := range strings.Fields(list.never) {
			kinds[w] = stopAlways
		}
		for _, w := range strings.Fields(list.notAtEdge) {
			kinds[w] = stopAtEdge
		}
		all[code] = kinds
	}
	return all
}()
