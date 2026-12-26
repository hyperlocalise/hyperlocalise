package spellcheck

import "strings"

const zeroWidthNonJoiner = "\u200C"

// persianMarks removes the vowel and doubling marks that Persian can leave out,
// and the small hamza that "ه" takes before another word ("پوشهٔ").
var persianMarks = strings.NewReplacer(
	"\u064B", "", "\u064C", "", "\u064D", "", "\u064E", "", "\u064F", "",
	"\u0650", "", "\u0651", "", "\u0652", "", "\u0654", "",
)

// persianEndings are written after a word with a zero-width non-joiner. The
// dictionary has them only joined to the words it knows.
var persianEndings = map[string]struct{}{
	"ها": {}, "های": {}, "هایی": {}, "هایم": {}, "هایت": {}, "هایش": {},
	"هایمان": {}, "هایتان": {}, "هایشان": {}, "ای": {}, "ام": {}, "ات": {},
	"اش": {}, "اند": {}, "اید": {}, "ایم": {}, "مان": {}, "تان": {}, "شان": {},
	"تر": {}, "ترین": {}, "تری": {}, "ترها": {}, "ی": {},
}

// persianCorrect reports whether word is right without its optional marks, or
// is made of right words and endings joined by zero-width non-joiners.
func (r *wordRules) persianCorrect(word string) bool {
	plain := persianMarks.Replace(word)
	correct := plain != word && r.knows(plain)
	parts := strings.Split(plain, zeroWidthNonJoiner)
	if len(parts) < 2 {
		return correct
	}
	allCorrect := true
	for i, part := range parts {
		// Look every part up: see IsCorrect.
		known := r.knows(part)
		if _, ok := persianEndings[part]; ok && i > 0 {
			known = true
		}
		allCorrect = allCorrect && known
	}
	return correct || allCorrect
}
