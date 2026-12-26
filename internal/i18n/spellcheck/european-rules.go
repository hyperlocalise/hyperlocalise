package spellcheck

import (
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

// minCompoundPartRunes keeps a typo from splitting into two short words.
const minCompoundPartRunes = 5

// norwegianCompound reports whether word is two words of the dictionary written
// as one ("mappenavn", folder name), with or without an "s" between them.
// Norwegian joins nouns freely, and the dictionary lists only some compounds.
func (r *wordRules) norwegianCompound(word string) bool {
	runes := []rune(word)
	if len(runes) < 2*minCompoundPartRunes {
		return false
	}
	runes[0] = unicode.ToLower(runes[0])
	correct := false
	for i := minCompoundPartRunes; i <= len(runes)-minCompoundPartRunes; i++ {
		head, tail := string(runes[:i]), string(runes[i:])
		// Look both up every time: see IsCorrect.
		headKnown, tailKnown := r.knows(head), r.knows(tail)
		if stem, ok := strings.CutSuffix(head, "s"); ok && i > minCompoundPartRunes && r.knows(stem) {
			headKnown = true
		}
		correct = correct || headKnown && tailKnown
	}
	return correct
}

// romanianCommas replaces the old letters with a cedilla by the ones with a
// comma. They look alike, and many keyboards still type the old ones.
var romanianCommas = strings.NewReplacer("ş", "ș", "Ş", "Ș", "ţ", "ț", "Ţ", "Ț")

// catalanDots replaces the old single character for "l·" by the two that the
// dictionary has.
var catalanDots = strings.NewReplacer("ŀ", "l·", "Ŀ", "L·")

var greekAccents = map[rune]rune{'α': 'ά', 'ε': 'έ', 'η': 'ή', 'ι': 'ί', 'ο': 'ό', 'υ': 'ύ', 'ω': 'ώ'}

// greekCapitals returns the lower-case words that word can be when it is all
// capitals. Greek leaves out the accent in capitals ("ΑΡΧΕΙΟ" is "αρχείο"), so
// it can be on any vowel.
func greekCapitals(word string) []string {
	if utf8.RuneCountInString(word) < 2 || word != strings.ToUpper(word) {
		return nil
	}
	lower := []rune(strings.ToLower(word))
	if last := len(lower) - 1; lower[last] == 'σ' {
		lower[last] = 'ς'
	}
	variants := []string{string(lower)}
	for i, letter := range lower {
		if accented, ok := greekAccents[letter]; ok {
			variant := slices.Clone(lower)
			variant[i] = accented
			variants = append(variants, string(variant))
		}
	}
	return variants
}
