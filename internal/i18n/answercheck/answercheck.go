// Package answercheck finds model answers that are not a translation: no text at all, letters from
// a writing system the target language does not use, the model's own notes, or stray symbols. The
// format checks in segmentvalidate do not look at the language, so such an answer passes them. The
// web app has the same rules in src/lib/translation/answer-check.ts; both run testdata/cases.json.
//
// Every rule leaves alone what the source has too. A wrong word in the right writing system is not
// found: that takes a reader.
package answercheck

import (
	"regexp"
	"slices"
	"strings"
	"unicode"

	"golang.org/x/text/language"
)

// Reason says what is wrong with an answer. The values are logged and dashboards read them, so do
// not rename them.
type Reason string

const (
	ReasonWrongScript  Reason = "wrong_script"
	ReasonModelNotes   Reason = "model_notes"
	ReasonStraySymbols Reason = "stray_symbols"
	ReasonEmptyAnswer  Reason = "empty_answer"
)

// Input is one answer to check.
type Input struct {
	// Locale is the target language, such as th-TH.
	Locale string
	Source string
	Text   string
	// AllowedTerms may stand in the answer in any writing system: the target side of the
	// project's glossary.
	AllowedTerms []string
	// Instructions are what the customer told the model. They can ask for a name in another
	// writing system, so an answer may use the ones found here.
	Instructions string
}

// Problem is why an answer cannot be used.
type Problem struct {
	Reason Reason
	// Scripts are the writing systems that do not belong, by their Unicode names.
	Scripts []string
}

// Error is the correction to send back to the model. It holds none of the answer's text.
func (p *Problem) Error() string {
	switch p.Reason {
	case ReasonEmptyAnswer:
		return "The answer was empty. Return the translation. If the text needs no translation, return the source text unchanged."
	case ReasonWrongScript:
		return "The answer has " + strings.Join(p.Scripts, " and ") + " characters, which neither the target language nor the source text uses. Write the whole translation in the target language and leave those characters out."
	case ReasonStraySymbols:
		return "The answer has stray symbols in it, such as broken characters, repeated symbols or brackets without a pair. Return the translation alone, without them."
	default:
		return "The answer has notes about the translation in it. Return the translation alone, with no notes, reasoning or alternatives."
	}
}

// Check returns what is wrong with an answer, or nil.
func Check(in Input) *Problem {
	if strings.TrimSpace(in.Text) == "" {
		if strings.TrimSpace(in.Source) == "" {
			return nil
		}
		return &Problem{Reason: ReasonEmptyAnswer}
	}
	// Notes often hold a stray word too; they are the better correction.
	if hasModelNotes(in.Locale, in.Source, in.Text) || hasControlTokens(in) || repeatsRequest(in) {
		return &Problem{Reason: ReasonModelNotes}
	}
	problem := strayProblem(in, in.Text)
	if problem != nil && len(in.AllowedTerms) > 0 {
		// A glossary can be long, so its terms are looked for only when something was found.
		problem = strayProblem(in, withoutTerms(in))
	}
	return problem
}

// strayProblem looks for letters and symbols that do not belong in text, the answer or what is left
// of it.
func strayProblem(in Input, text string) *Problem {
	if scripts := foreignScripts(in, text); len(scripts) > 0 {
		return &Problem{Reason: ReasonWrongScript, Scripts: scripts}
	}
	if hasStraySymbols(in, text) {
		return &Problem{Reason: ReasonStraySymbols}
	}
	return nil
}

// modelNotes are phrases models leave behind when they think out loud in the answer, or answer the
// request instead of translating.
var modelNotes = regexp.MustCompile(`(?is)\bwait\b.{0,60}\b(?:only|final|need|must|translate|output|source|typo)\b|\b(?:final|output) only\b|\bneed (?:only|no|translate)\b|\bplease provide (?:the|your)\b.{0,30}\btext\b|\bno source text\b`)

// hasModelNotes looks for the notes, which are in English. An answer in English can hold the same
// words as part of the translation, and so can one that keeps words of its source.
func hasModelNotes(locale, source, text string) bool {
	if base, _ := parseLocale(locale).Base(); base.String() == "en" {
		return false
	}
	return modelNotes.MatchString(text) && !modelNotes.MatchString(source)
}

// controlTokens are the marks around a model's turn, such as <|im_end|> and </final>.
var controlTokens = regexp.MustCompile(`(?i)</?\|[a-z_]+\|?>?|<\|/?[a-z_]+\|>|</?(?:final|think|thinking|analysis)>`)

func hasControlTokens(in Input) bool {
	return controlTokens.MatchString(in.Text) && !controlTokens.MatchString(in.Source)
}

var localeCode = regexp.MustCompile(`\b[a-z]{2,3}-[A-Z]{2}\b`)

// repeatsRequest reports the request in place of its answer, such as "Translate from en-US to
// da-DK": it names the target language's code and another one, and the source names none.
func repeatsRequest(in Input) bool {
	codes := localeCode.FindAllString(in.Text, 3)
	return len(codes) > 1 && slices.Contains(codes, strings.ReplaceAll(strings.TrimSpace(in.Locale), "_", "-")) &&
		!localeCode.MatchString(in.Source)
}

// hasStraySymbols reports what a model leaves behind when it goes off the rails: characters that
// stand for nothing, one symbol over and over, and East Asian brackets out of place.
func hasStraySymbols(in Input, text string) bool {
	return strings.ContainsFunc(text, isBrokenRune) && !strings.ContainsFunc(in.Source, isBrokenRune) ||
		repeatsSymbols(text) && !repeatsSymbols(in.Source) ||
		hasStrayBrackets(in, text)
}

// isBrokenRune reports a character no font has a picture for: the replacement character, private
// use, or a part of Unicode where nothing is assigned.
func isBrokenRune(r rune) bool {
	return r == unicode.ReplacementChar || r >= 0xE000 && r <= 0xF8FF || r&0xFFFE == 0xFFFE ||
		r >= 0x40000 && r <= 0xDFFFF || r >= 0xF0000
}

// repeatsSymbols reports one to three symbols that stand four or more times in a row. Dots, dashes,
// exclamation marks and the like do that in a normal text, and so do the brackets of nested ICU
// blocks.
func repeatsSymbols(text string) bool {
	runes := []rune(text)
	for size := 1; size <= 3; size++ {
		same := 0
		for i := range runes {
			if !isCountedSymbol(runes[i]) {
				same = 0
				continue
			}
			if i < size || runes[i] != runes[i-size] || !isCountedSymbol(runes[i-size]) {
				same = 0
				continue
			}
			if same++; same >= 3*size {
				return true
			}
		}
	}
	return false
}

// repeatedInText are the symbols people repeat, with their Chinese and Japanese forms.
const repeatedInText = ".…,_-–—=*~·•/\\|'\"{}()[]<>!?" + "。．，、・〜～！？ー＿－＝＊／｜"

func isCountedSymbol(r rune) bool {
	return (unicode.IsPunct(r) || unicode.IsSymbol(r)) && !strings.ContainsRune(repeatedInText, r)
}

// eastAsianMarks are the brackets and full-width punctuation of Chinese and Japanese.
var eastAsianMarks = regexp.MustCompile(`[\x{3001}-\x{3003}\x{3008}-\x{301F}\x{FF01}-\x{FF0F}\x{FF1A}-\x{FF20}\x{FF3B}-\x{FF40}\x{FF5B}-\x{FF65}]`)

func hasStrayBrackets(in Input, text string) bool {
	own, known := scriptsOf(in.Locale)
	if !known {
		return false
	}
	if slices.Contains(own, "Han") {
		return !pairedBrackets(text) && pairedBrackets(in.Source)
	}
	return eastAsianMarks.MatchString(text) && !eastAsianMarks.MatchString(in.Source) &&
		!eastAsianMarks.MatchString(in.Instructions)
}

func pairedBrackets(text string) bool {
	open := 0
	for _, r := range text {
		switch r {
		case '【':
			open++
		case '】':
			if open--; open < 0 {
				return false
			}
		}
	}
	return open == 0
}

// scriptsByCode are the Unicode scripts an ISO 15924 code stands for, when it is more than one or
// its name differs from the code's own.
var scriptsByCode = map[string][]string{
	"Arab": {"Arabic"}, "Armn": {"Armenian"}, "Beng": {"Bengali"}, "Cans": {"Canadian_Aboriginal"},
	"Cher": {"Cherokee"}, "Cyrl": {"Cyrillic"}, "Deva": {"Devanagari"}, "Ethi": {"Ethiopic"},
	"Geor": {"Georgian"}, "Grek": {"Greek"}, "Gujr": {"Gujarati"}, "Guru": {"Gurmukhi"},
	"Hans": {"Han", "Bopomofo"}, "Hant": {"Han", "Bopomofo"}, "Hebr": {"Hebrew"},
	"Jpan": {"Han", "Hiragana", "Katakana"}, "Khmr": {"Khmer"}, "Knda": {"Kannada"},
	"Kore": {"Hangul", "Han"}, "Laoo": {"Lao"}, "Latn": {"Latin"}, "Mlym": {"Malayalam"},
	"Mong": {"Mongolian"}, "Mymr": {"Myanmar"}, "Orya": {"Oriya"}, "Sinh": {"Sinhala"},
	"Taml": {"Tamil"}, "Telu": {"Telugu"}, "Thaa": {"Thaana"}, "Thai": {"Thai"}, "Tibt": {"Tibetan"},
}

// checkedScripts are the writing systems looked for. A rarer one is left alone.
var checkedScripts = func() []string {
	var names []string
	for _, scripts := range scriptsByCode {
		for _, name := range scripts {
			if name != "Latin" && !slices.Contains(names, name) {
				names = append(names, name)
			}
		}
	}
	slices.Sort(names)
	return names
}()

// alsoWrittenIn are languages written in more than one script whose locale often does not say which.
var alsoWrittenIn = map[string][]string{
	"az": {"Cyrillic", "Arabic"}, "bs": {"Cyrillic"}, "kk": {"Arabic"}, "ks": {"Devanagari"},
	"ku": {"Arabic", "Cyrillic"}, "ky": {"Arabic"}, "mn": {"Mongolian"}, "ms": {"Arabic"},
	"pa": {"Arabic"}, "sd": {"Devanagari"}, "tg": {"Arabic"}, "tk": {"Cyrillic", "Arabic"},
	"ug": {"Cyrillic"}, "uz": {"Cyrillic", "Arabic"},
}

func parseLocale(locale string) language.Tag {
	tag, err := language.Parse(strings.ReplaceAll(strings.TrimSpace(locale), "_", "-"))
	if err != nil {
		return language.Und
	}
	return tag
}

// scriptsOf are the writing systems a locale's text uses besides Latin, or false when that is not
// known.
func scriptsOf(locale string) ([]string, bool) {
	tag := parseLocale(locale)
	base, confidence := tag.Base()
	if tag == language.Und || confidence == language.No {
		return nil, false
	}
	script, confidence := tag.Script()
	if confidence == language.No {
		return nil, false
	}
	scripts, ok := scriptsByCode[script.String()]
	if !ok {
		return nil, false
	}
	if confidence != language.Exact {
		scripts = append(slices.Clone(scripts), alsoWrittenIn[base.String()]...)
	}
	return scripts, true
}

// withoutTerms is the answer without the glossary's own words.
func withoutTerms(in Input) string {
	text := in.Text
	for _, term := range in.AllowedTerms {
		if !isASCII(term) {
			text = strings.ReplaceAll(text, term, " ")
		}
	}
	return text
}

// foreignScripts are the writing systems in an answer that neither its language nor its source
// uses. Latin letters are always fine: brand names, units and code are written with them.
func foreignScripts(in Input, text string) []string {
	own, known := scriptsOf(in.Locale)
	if !known || isASCII(text) {
		return nil
	}
	runes := []rune(text)
	var found []string
	for _, name := range checkedScripts {
		if slices.Contains(own, name) {
			continue
		}
		script := unicode.Scripts[name]
		inAnswer := slices.ContainsFunc(runes, func(r rune) bool { return unicode.Is(script, r) })
		if name == "Greek" {
			inAnswer = hasGreekWord(runes)
		}
		// The source and the instructions are read once for each script, not for each letter.
		if inAnswer && !usesScript(in.Source, name) && !usesScript(in.Instructions, name) {
			found = append(found, name)
		}
	}
	return found
}

// hasGreekWord reports two Greek letters in a row. One on its own is a symbol: Ω, Δ or π.
func hasGreekWord(runes []rune) bool {
	previous := false
	for _, r := range runes {
		greek := unicode.Is(unicode.Greek, r)
		if greek && previous {
			return true
		}
		previous = greek
	}
	return false
}

func usesScript(text, name string) bool {
	return strings.ContainsFunc(text, func(r rune) bool { return unicode.Is(unicode.Scripts[name], r) })
}

func isASCII(text string) bool {
	for i := range len(text) {
		if text[i] >= 0x80 {
			return false
		}
	}
	return true
}
