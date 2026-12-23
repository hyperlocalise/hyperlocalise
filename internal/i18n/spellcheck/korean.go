package spellcheck

import (
	"strings"
	"unicode"
)

const (
	hangulFirst      = '가'
	hangulLast       = '힣'
	hangulFinals     = 28 // Final consonants of a syllable, with none as 0.
	hangulFinalRieul = 8
	hangulVowels     = 21
)

// Korean joins particles and verb endings to a word, and which ones depends on
// its last sound: "템플릿을", "로캘을", "캐시를". A listed word takes the
// endings that the dictionary knows for a word with the same last sound.
var (
	koreanNounModels = koreanModels{vowel: "서버", rieul: "파일", consonant: "버튼"}
	koreanVerbModels = koreanModels{vowel: "검토", rieul: "배달", consonant: "번역"}
)

type koreanModels struct{ vowel, rieul, consonant string }

func (m koreanModels) like(last rune) string {
	switch hangulFinal(last) {
	case 0:
		return m.vowel
	case hangulFinalRieul:
		return m.rieul
	default:
		return m.consonant
	}
}

// koreanSuffixes make a new noun from any noun: "언어별" (by language),
// "관리자용" (for admins), "문자당" (per character).
var koreanSuffixes = map[rune]bool{'별': true, '용': true, '당': true}

// koreanCorrect reports whether word is made of a listed word, or a noun with
// a suffix, and a valid ending, or is a verb with a helper verb joined to it.
// It asks about every division, so the lookups do not depend on the answers.
func (r *wordRules) koreanCorrect(word string) bool {
	runes := []rune(word)
	correct := false
	for i := 1; i <= len(runes); i++ {
		stem, last, ending := string(runes[:i]), runes[i-1], string(runes[i:])
		if !isHangul(last) {
			continue
		}
		verb, listed := loadListedWords()[r.locale][stem]
		if listed && r.takesEnding(last, ending, verb) {
			correct = true
		}
		if i > 2 && koreanSuffixes[last] {
			noun := string(runes[:i-1])
			_, listed := loadListedWords()[r.locale][noun]
			known := r.knows(noun)
			takesEnding := r.takesEnding(last, ending, false)
			correct = correct || (listed || known) && takesEnding
		}
		if ending != "" && joinsKoreanHelper(last, runes[i]) {
			verbKnown, helperKnown := r.knows(stem), r.knows(ending)
			correct = correct || verbKnown && helperKnown
		}
	}
	return correct
}

// takesEnding reports whether ending can follow a word that ends in last.
func (r *wordRules) takesEnding(last rune, ending string, verb bool) bool {
	if ending == "" {
		return true
	}
	models := koreanNounModels
	if verb {
		models = koreanVerbModels
	}
	return r.knows(models.like(last) + ending)
}

// foreignTakesEnding reports whether ending can follow a word in another
// script, such as "OAuth를". How the word is read decides the ending, and the
// spelling does not show that, so the endings of every last sound are right.
func (r *wordRules) foreignTakesEnding(ending string) bool {
	correct := false
	for _, model := range []string{koreanNounModels.vowel, koreanNounModels.rieul, koreanNounModels.consonant} {
		if r.knows(model + ending) {
			correct = true
		}
	}
	if runes := []rune(ending); koreanSuffixes[runes[0]] && r.takesEnding(runes[0], string(runes[1:]), false) {
		correct = true
	}
	return correct
}

// joinsKoreanHelper reports whether a helper verb that starts with next can be
// joined to a verb form that ends in last: 주다 in "알려줍니다" (tells you), 지다 in
// "숨겨진" (hidden) and 넣다 in "붙여넣으세요" (paste). The dictionary has the two parts only.
func joinsKoreanHelper(last, next rune) bool {
	if hangulFinal(last) != 0 || !isHangul(next) {
		return false
	}
	switch hangulVowel(last) {
	case 0, 1, 4, 6, 9, 14: // ㅏ ㅐ ㅓ ㅕ ㅘ ㅝ
	default:
		return false
	}
	return strings.ContainsRune("넣주줍준줄줘줬지집진질져졌", next)
}

// splitForeignStem divides a Korean word that starts in another script:
// "OAuth를" is "OAuth" and "를".
func splitForeignStem(word string) (stem, ending string, ok bool) {
	i := strings.IndexFunc(word, isHangul)
	if i <= 0 || !strings.ContainsFunc(word[:i], unicode.IsLetter) {
		return "", "", false
	}
	return word[:i], word[i:], true
}

func isHangul(r rune) bool { return r >= hangulFirst && r <= hangulLast }

func hangulFinal(r rune) int { return int(r-hangulFirst) % hangulFinals }

func hangulVowel(r rune) int { return int(r-hangulFirst) / hangulFinals % hangulVowels }
