package spellcheck

import (
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"
)

const (
	// maxCoveredParts is how many parts of a word sourceParts can hold.
	maxCoveredParts = 64
	// minCoveredPartRunes keeps stray letters, such as the "s" of "it's" in the
	// source, from covering a letter in the translation.
	minCoveredPartRunes = 2
	// maxTurkishSuffixRunes is the longest suffix Turkish writes after the
	// apostrophe of a name ("Docker'daki").
	maxTurkishSuffixRunes = 5
	englishLocale         = "en-US"
)

// Word is a word of a translation to look up in the dictionary. It is
// comparable, so callers can look up each distinct word once: the same word can
// be right in one segment and wrong in another, because only the first segment
// has it in its source.
type Word struct {
	Text string
	// sourceParts has bit i set when part i of Text is also in the source. For
	// "OAuth를" that means "OAuth" is: see splitForeignStem.
	sourceParts uint64
}

// NewWords returns words that no source text covers.
func NewWords(texts ...string) []Word {
	words := make([]Word, len(texts))
	for i, text := range texts {
		words[i] = Word{Text: text}
	}
	return words
}

// WordsToCheck returns the words of target that no accepted entry covers, in
// order and with repeats, and notes which of them are also in source. Names and
// technical terms that a translation keeps ("Crowdin", "workflow") are in no
// dictionary, but the source has them.
func WordsToCheck(target, source string, accepted AcceptedWords) []Word {
	unaccepted := unacceptedWords(target, accepted)
	if len(unaccepted) == 0 {
		return nil
	}
	inSource := newSourceWords(source)
	words := make([]Word, len(unaccepted))
	for i, word := range unaccepted {
		words[i].Text = word.text
		// The source cannot excuse capitals that the dictionary rules out.
		if !word.phraseCase {
			words[i].sourceParts = inSource.covers(word.text, accepted)
		}
	}
	return words
}

// sourceWords holds the words of a source text and their parts.
type sourceWords struct {
	exact  map[string]struct{}
	folded map[string]struct{}
}

func newSourceWords(source string) sourceWords {
	words := sourceWords{exact: map[string]struct{}{}, folded: map[string]struct{}{}}
	for _, token := range Tokenize(source) {
		for _, part := range splitWord(exactText(token)) {
			words.exact[part] = struct{}{}
			words.folded[strings.ToLower(part)] = struct{}{}
		}
	}
	return words
}

func (s sourceWords) covers(word string, accepted AcceptedWords) uint64 {
	if len(s.exact) == 0 || accepted.requiresOtherCase(word) {
		return 0
	}
	var covered uint64
	for i, part := range splitWord(exactText(word)) {
		if i == maxCoveredParts {
			break
		}
		if stem, _, ok := splitForeignStem(part); ok {
			part = stem
		}
		if s.has(part) && !accepted.requiresOtherCase(part) {
			covered |= 1 << i
		}
	}
	return covered
}

// has reports whether the source has part. The first letter may differ in case,
// and part may be all capitals, but "github" is not the "GitHub" of the source.
func (s sourceWords) has(part string) bool {
	if utf8.RuneCountInString(part) < minCoveredPartRunes {
		return false
	}
	if _, ok := s.exact[part]; ok {
		return true
	}
	if _, ok := s.exact[toggleFirstCase(part)]; ok {
		return true
	}
	if part != strings.ToUpper(part) {
		return false
	}
	_, ok := s.folded[strings.ToLower(part)]
	return ok
}

func toggleFirstCase(word string) string {
	first, size := utf8.DecodeRuneInString(word)
	if unicode.IsUpper(first) {
		return string(unicode.ToLower(first)) + word[size:]
	}
	return string(unicode.ToUpper(first)) + word[size:]
}

// splitWord returns the parts of a word between its hyphens and apostrophes.
func splitWord(word string) []string {
	return strings.FieldsFunc(word, isConnector)
}

func isConnector(r rune) bool {
	return isApostrophe(r) || isHyphen(r)
}

// Lookup reports whether the dictionary of locale has word exactly as written.
type Lookup func(locale, word string) (bool, error)

// IsCorrect reports whether word is spelled correctly in locale. A word the
// dictionary does not have is still correct when:
//   - it is on our list of words the dictionary lacks (see isListed)
//   - it has a typographic apostrophe, and the dictionary has it with '
//   - it is in the source text, unless it is the spelling of a regional
//     variant: "color" stays wrong in en-GB when the source is en-US
//   - every part of a hyphenated word is correct
//   - a rule of its language accepts it (see languageVariants)
//
// siblings are the regional variants of locale that have a dictionary. lookup
// can also be asked about en-US, and returns false for a missing dictionary. The
// words IsCorrect looks up do not depend on what lookup returns, once the
// dictionary does not have the word itself, so a caller can collect them first
// and look them up together.
func IsCorrect(locale string, siblings []string, word Word, lookup Lookup) (bool, error) {
	text := norm.NFC.String(word.Text)
	if isListed(locale, text) {
		return true, nil
	}
	known, err := lookup(locale, text)
	if known || err != nil {
		return known, err
	}

	rules := wordRules{locale: locale, siblings: siblings, lookup: lookup}
	straight := exactText(text)
	correct := straight != text && rules.knows(straight)
	if rules.languageAccepts(straight) {
		correct = true
	}
	if rules.partsCorrect(straight, word.sourceParts) {
		correct = true
	}
	return correct && rules.err == nil, rules.err
}

// wordRules looks words up and keeps the first error.
type wordRules struct {
	locale   string
	siblings []string
	lookup   Lookup
	err      error
}

func (r *wordRules) knows(word string) bool {
	return isListed(r.locale, word) || r.knowsIn(r.locale, word)
}

func (r *wordRules) knowsIn(locale, word string) bool {
	if r.err != nil {
		return false
	}
	known, err := r.lookup(locale, word)
	if err != nil {
		r.err = err
		return false
	}
	return known
}

func (r *wordRules) partsCorrect(word string, sourceParts uint64) bool {
	parts := splitWord(word)
	if len(parts) == 0 {
		return false
	}
	hasApostrophe := strings.ContainsFunc(word, isApostrophe)
	allCorrect, anyFromSource := true, false
	for i, part := range parts {
		// Look the part up even when it is in the source: see IsCorrect.
		correct := len(parts) > 1 && r.knows(part)
		if len(parts) > 1 && r.languageAccepts(part) {
			correct = true
		}
		if i < maxCoveredParts && sourceParts&(1<<i) != 0 && r.acceptsSourcePart(part) {
			correct, anyFromSource = true, true
		}
		if hasApostrophe && i > 0 && isTurkishSuffix(r.locale, parts[0], part) {
			correct = true
		}
		if hasApostrophe && i == 0 && isShortenedWord(r.locale, part) {
			correct = true
		}
		allCorrect = allCorrect && correct
	}
	// "l'app" is an article and a source word. Without a source word an
	// apostrophe is part of the spelling: "wouldn'd" is not "wouldn" and "d".
	return allCorrect && (anyFromSource || !hasApostrophe)
}

// acceptsSourcePart reports whether a part that the source covers is right.
func (r *wordRules) acceptsSourcePart(part string) bool {
	if _, ending, ok := splitForeignStem(part); ok {
		return r.foreignTakesEnding(ending)
	}
	return !r.isVariantSpelling(part)
}

// isVariantSpelling reports whether word belongs to a regional variant of the
// language. A word that English has too, such as "API" or "email" for pt-BR, is
// a borrowed word and not a variant's spelling.
func (r *wordRules) isVariantSpelling(word string) bool {
	if len(r.siblings) == 0 {
		return false
	}
	known := false
	for _, sibling := range r.siblings {
		if r.knowsIn(sibling, word) {
			known = true
		}
	}
	if languageOf(r.locale) == "en" {
		return known
	}
	return !r.knowsIn(englishLocale, word) && known
}

// languageAccepts reports whether a rule of the language accepts word.
func (r *wordRules) languageAccepts(word string) bool {
	switch languageOf(r.locale) {
	case "ko":
		return r.koreanCorrect(word)
	case "fa":
		return r.persianCorrect(word)
	case "nb":
		return r.norwegianCompound(word)
	}
	accepted := false
	for _, variant := range languageVariants(r.locale, word) {
		if variant != word && r.knows(variant) {
			accepted = true
		}
	}
	return accepted
}

// languageVariants returns other forms of word to look up, for languages whose
// dictionary does not have every accepted form. Word is right when the
// dictionary has one of them.
func languageVariants(locale, word string) []string {
	switch languageOf(locale) {
	case "vi":
		return vietnameseNewToneStyle(word)
	case "id", "ms":
		return append(malayPassive(word), malayStem(word)...)
	case "el":
		return greekCapitals(word)
	case "ro":
		return []string{romanianCommas.Replace(word)}
	case "ca":
		return []string{catalanDots.Replace(word)}
	case "hi":
		return hindiVariants(locale, word)
	default:
		return nil
	}
}

// vietnameseToneStyles pairs the traditional and new spelling of each final
// syllable whose tone mark can sit on either vowel: "hóa" and "hoá".
var vietnameseToneStyles = map[string]string{
	"óa": "oá", "òa": "oà", "ỏa": "oả", "õa": "oã", "ọa": "oạ",
	"óe": "oé", "òe": "oè", "ỏe": "oẻ", "õe": "oẽ", "ọe": "oẹ",
	"úy": "uý", "ùy": "uỳ", "ủy": "uỷ", "ũy": "uỹ", "ụy": "uỵ",
}

// vietnameseNewToneStyle moves a traditional tone mark to its new place. The
// dictionary has only the new style. After "qu" the mark has a single place.
func vietnameseNewToneStyle(word string) []string {
	runes := []rune(word)
	if len(runes) < 2 {
		return nil
	}
	start := len(runes) - 2
	ending := runes[start:]
	replacement, ok := vietnameseToneStyles[strings.ToLower(string(ending))]
	if !ok || start > 0 && unicode.ToLower(runes[start-1]) == 'q' {
		return nil
	}
	moved := []rune(replacement)
	for i := range moved {
		if unicode.IsUpper(ending[i]) {
			moved[i] = unicode.ToUpper(moved[i])
		}
	}
	return []string{string(runes[:start]) + string(moved)}
}

// malayPassive returns the "di-" form of an Indonesian or Malay verb. The
// dictionary has the passive ("dimasukkan") and not the command made by
// dropping "di-" ("masukkan", enter).
func malayPassive(word string) []string {
	lower := strings.ToLower(word)
	if !strings.HasSuffix(lower, "kan") && !strings.HasSuffix(lower, "i") {
		return nil
	}
	return []string{"di" + lower}
}

// malayStem drops "-nya" (its, the), which Indonesian and Malay join to any noun
// or verb.
func malayStem(word string) []string {
	stem, ok := strings.CutSuffix(strings.ToLower(word), "nya")
	if !ok || utf8.RuneCountInString(stem) < 3 {
		return nil
	}
	return []string{stem}
}

// isTurkishSuffix reports whether part is a suffix after the apostrophe of a
// name, as in "Docker'daki". The name itself is checked on its own.
func isTurkishSuffix(locale, name, part string) bool {
	if languageOf(locale) != "tr" {
		return false
	}
	first, _ := utf8.DecodeRuneInString(name)
	return unicode.IsUpper(first) &&
		utf8.RuneCountInString(part) <= maxTurkishSuffixRunes &&
		part == strings.ToLower(part)
}

// shortenedWords are the words that Italian and Catalan join to the next one
// with an apostrophe. The dictionaries have them only as part of the words they
// know ("dell'area"), so "dell'app" needs them on their own.
var shortenedWords = map[string]map[string]struct{}{
	"ca": {"d": {}, "l": {}, "m": {}, "n": {}, "s": {}, "t": {}},
	"it": {
		"all": {}, "coll": {}, "d": {}, "dall": {}, "dell": {}, "l": {}, "nell": {},
		"quell": {}, "quest": {}, "sull": {}, "un": {},
	},
}

func isShortenedWord(locale, part string) bool {
	_, ok := shortenedWords[languageOf(locale)][strings.ToLower(part)]
	return ok
}

// Siblings returns the other locales of the same language and script that have a
// dictionary of their own, sorted. For a locale that borrows one, that leaves out
// its owner. Serbian in Latin letters is no sibling of Serbian in Cyrillic: a word
// of one cannot be a spelling of the other.
func (r *Registry) Siblings(locale string) []string {
	if owner, ok := r.borrowed[locale]; ok {
		locale = owner
	}
	language, script := languageOf(locale), scriptOf(locale)
	var siblings []string
	for other := range r.dictionaries {
		if _, borrows := r.borrowed[other]; borrows {
			continue
		}
		if other != locale && languageOf(other) == language && scriptOf(other) == script {
			siblings = append(siblings, other)
		}
	}
	slices.Sort(siblings)
	return siblings
}
