package spellcheck

import "strings"

const (
	hindiNukta       = "\u093c"
	hindiCandrabindu = "\u0901"
	hindiAnusvara    = "\u0902"
)

// hindiEndings maps each ending, as foldHindi writes it, to what the word can
// have in its place.
var hindiEndings = []struct {
	text      string
	singulars []string
}{
	{"एं", []string{"ए", ""}},
	{"ियां", []string{"ि", "ी"}},
	{"ियों", []string{"ि", "ी"}},
}

// hindiNounEndings are the plural endings taken by any noun. They are short, so
// they are accepted only after the words on our list: the dictionary has the
// plurals of its own words, and accepting more would hide typos.
var hindiNounEndings = []string{"ों", "ें"}

// hindiFolder drops the dot of the borrowed sounds क़ ख़ ग़ ज़ फ़, which Hindi
// writes or leaves out ("फ़ाइल" and "फाइल"), and writes the nasal sign one way
// ("दिखाएँ" and "दिखाएं"). The dot of ड़ and ढ़ makes another letter and stays.
var hindiFolder = strings.NewReplacer(
	"क"+hindiNukta, "क", "ख"+hindiNukta, "ख", "ग"+hindiNukta, "ग",
	"ज"+hindiNukta, "ज", "फ"+hindiNukta, "फ",
	hindiCandrabindu, hindiAnusvara,
)

func foldHindi(word string) string {
	return hindiFolder.Replace(word)
}

// hindiVariants returns other spellings of word, and the word without a regular
// plural or request ending. The dictionary has "दिखाए" and "अनुमति", but not
// "दिखाएँ" (show) and "अनुमतियाँ" (permissions).
func hindiVariants(locale, word string) []string {
	folded := foldHindi(word)
	variants := []string{
		folded,
		strings.ReplaceAll(word, hindiCandrabindu, hindiAnusvara),
		strings.ReplaceAll(folded, hindiAnusvara, hindiCandrabindu),
	}
	for _, ending := range hindiEndings {
		if stem, ok := strings.CutSuffix(folded, ending.text); ok {
			for _, singular := range ending.singulars {
				variants = append(variants, stem+singular)
			}
		}
	}
	for _, ending := range hindiNounEndings {
		if stem, ok := strings.CutSuffix(folded, ending); ok && isListed(locale, stem) {
			variants = append(variants, stem)
		}
	}
	return variants
}
