// Package pseudo writes pseudo-translations: source text changed so that developers can test a
// layout before real translations exist. It has the four pseudo-locales of our JavaScript
// package (github.com/hyperlocalise/pseudolocalise), and writes the same text for them.
//
// Accents show text that is not translatable (it stays plain), the extra length shows what
// breaks in longer languages, and the marks at both ends show text that is cut off or put
// together from parts. Placeholders, markup and ICU syntax are kept, so the text still works in
// the app.
package pseudo

import (
	"fmt"
	"math"
	"path/filepath"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf16"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
)

// Style is a way to change text, named after the region of its pseudo-locale.
type Style string

const (
	// StyleAccents (en-XA) puts accents on Latin letters: "Ṕâẏ ńŏẘ".
	StyleAccents Style = "XA"
	// StyleBrackets (en-XB) also repeats letters, and puts marks around each part of a message:
	// "[!! Ṕâẏẏẏ ńŏŏŏẘ !!]".
	StyleBrackets Style = "XB"
	// StyleLong (en-XC) also makes the text longer, with a tall letter at both ends:
	// "မြ······Ṕâẏ ńŏẘ······မြ".
	StyleLong Style = "XC"
	// StyleReadable (en-XD) is StyleLong with accents on small vowels only, which is easier to
	// read, for people with dyslexia too: "မြ······Pâẏ nŏw······မြ".
	StyleReadable Style = "XD"

	// DefaultStyle tests accents, length and cut-off text at once.
	DefaultStyle = StyleLong
)

// Locale returns the pseudo-locale of a source language in a style, such as en-XC for en-US. It
// keeps the source language, so apps use that language's plural rules, dates and numbers.
func Locale(sourceLocale string, style Style) string {
	language, _, _ := strings.Cut(strings.ReplaceAll(strings.TrimSpace(sourceLocale), "_", "-"), "-")
	if language == "" {
		language = "en"
	}
	return strings.ToLower(language) + "-" + string(style)
}

var localePattern = regexp.MustCompile(`^[a-z]{2,3}-(X[A-D])$`)

// IsLocale reports whether locale is a pseudo-locale.
func IsLocale(locale string) bool {
	return localePattern.MatchString(locale)
}

// StyleOf returns the style of a pseudo-locale.
func StyleOf(locale string) (Style, error) {
	match := localePattern.FindStringSubmatch(locale)
	if match == nil {
		return "", fmt.Errorf("%q is not a pseudo-locale: use a language with region XA, XB, XC or XD, such as en-XC", locale)
	}
	return Style(match[1]), nil
}

// Translator pseudo-translates texts in one style.
type Translator struct {
	style  Style
	custom []*regexp.Regexp
}

// New returns a Translator. placeholderPatterns are the file's custom placeholder regular
// expressions; those that do not compile are ignored, as validation ignores them.
func New(style Style, placeholderPatterns []string) *Translator {
	return &Translator{
		style:  style,
		custom: segmentvalidate.CompileCustomPlaceholderPatterns(placeholderPatterns),
	}
}

// Translate returns the pseudo-translation of source, a string of the file at sourcePath. Text
// without letters outside its placeholders is returned as it is. Text whose changed form would
// not pass the checks a translation must pass gets accents only, or stays as it is, so a pseudo
// file always works.
func (t *Translator) Translate(sourcePath, source string) string {
	extension := strings.ToLower(filepath.Ext(sourcePath))
	transform := func(source string, style Style) string {
		return t.transform(source, style, extension == ".pdf")
	}
	switch extension {
	case ".md", ".mdx", ".markdown":
		transform = t.transformMarkdown
	}
	for _, style := range []Style{t.style, StyleAccents} {
		out := transform(source, style)
		if out == source || segmentvalidate.FirstValidationError(sourcePath, source, out) == nil {
			return out
		}
	}
	return source
}

var (
	checkboxPattern = regexp.MustCompile(`^\s*\[[ xX]\]\s`)
	// cellPattern matches a pipe, or what a pipe inside does not count: an escape or code.
	cellPattern = regexp.MustCompile("\\\\(?s:.)|`[^`]*`|\\|")
)

// transformMarkdown changes each cell of a table row on its own, because a row with marks
// around it is not a row any more. The box of a task list item stays in front of the marks.
func (t *Translator) transformMarkdown(source string, style Style) string {
	var out strings.Builder
	start := len(checkboxPattern.FindString(source))
	out.WriteString(source[:start])
	for _, loc := range cellPattern.FindAllStringIndex(source, -1) {
		if source[loc[0]] != '|' || loc[0] < start {
			continue
		}
		out.WriteString(t.transform(source[start:loc[0]], style, false))
		out.WriteByte('|')
		start = loc[1]
	}
	out.WriteString(t.transform(source[start:], style, false))
	return out.String()
}

func (t *Translator) transform(source string, style Style, pdf bool) string {
	w := &writer{
		style:   style,
		pdf:     pdf,
		custom:  t.customSpans(source),
		closers: closingBraces(source),
		source:  source,
	}
	// Spaces around the text belong to the file: gettext compares the line breaks, for example.
	start := len(source) - len(strings.TrimLeftFunc(source, unicode.IsSpace))
	end := max(start, len(strings.TrimRightFunc(source, unicode.IsSpace)))
	w.message(start, end, false)
	if !w.hasLetters {
		return source
	}
	left, right := "", ""
	if style == StyleLong || style == StyleReadable {
		dots := strings.Repeat("·", paddingLength(w.length))
		left, right = tallLetter+dots, dots+tallLetter
		if pdf {
			left, right = dots, dots
		}
	}
	return source[:start] + left + w.out.String() + right + source[end:]
}

// tallLetter is a Burmese letter that is taller than Latin ones, to show lines that are too low.
const tallLetter = "မြ"

// paddingLength is the number of dots on each side of a text of length UTF-16 units. Short texts
// grow most in translation: https://www.w3.org/International/articles/article-text-size/#predict
func paddingLength(length int) int {
	ratio := 1.3
	switch {
	case length < 11:
		ratio = 3
	case length < 21:
		ratio = 2
	case length < 31:
		ratio = 1.8
	case length < 51:
		ratio = 1.6
	case length < 71:
		ratio = 1.7
	}
	return int(math.Ceil(max(1, float64(length)*ratio) / 4))
}

// customSpans maps the start of each custom placeholder in source to its end.
func (t *Translator) customSpans(source string) map[int]int {
	if len(t.custom) == 0 {
		return nil
	}
	spans := map[int]int{}
	for _, re := range t.custom {
		for _, loc := range re.FindAllStringIndex(source, -1) {
			spans[loc[0]] = max(spans[loc[0]], loc[1])
		}
	}
	return spans
}

// writer walks a source text once. Plain text, with the syntax inside it, collects in literal and
// is changed when a placeholder, a tag or the end is reached.
type writer struct {
	style      Style
	pdf        bool
	custom     map[int]int
	closers    map[int]int
	source     string
	out        strings.Builder
	literal    []part
	length     int
	hasLetters bool
}

// part is a piece of a literal. Kept ones, such as URLs, are written as they are.
type part struct {
	text string
	kept bool
}

// protectedPattern matches what must stay as it is at the start of the remaining text: internal
// tokens, tags, entities, escapes, code, Markdown link targets, addresses and URLs.
var protectedPattern = regexp.MustCompile(
	`^(?:\x1e[^\x1f]*\x1f` +
		`|</?[A-Za-z](?:[^<>"']|"[^"]*"|'[^']*')*>` +
		`|<!--(?s:.*?)-->|<[!?%0-9][^<>]*>` +
		`|&(?:#[0-9]+|#[xX][0-9A-Fa-f]+|[A-Za-z][A-Za-z0-9]*);` +
		`|\\(?:u[0-9A-Fa-f]{4}|(?s:.))` +
		"|`[^`]*`" +
		`|\]\([^()\s]*(?:\s+"[^"]*")?\)|\]\[[^\[\]]*\]|\[\^[^\[\]\s]+\]` +
		`|(?:https?|ftp|mailto|tel):[^\s<>"'(){}\[\]]+` +
		`|[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)`,
)

// formatPattern matches a printf, Qt, i18next or template placeholder at the start of the
// remaining text.
var formatPattern = regexp.MustCompile(`^(?:` + segmentvalidate.ExtraPlaceholderPattern.String() + `)`)

// icuBranchesPattern matches the opening of an ICU argument with branches.
var icuBranchesPattern = regexp.MustCompile(`^\{\s*[^\s{},]+\s*,\s*(plural|selectordinal|select)\s*,`)

// isWordByte tells where a word starts, so that addresses and URLs are looked for only there.
func isWordByte(b byte) bool {
	return b == '.' || b == '_' || b == '+' || b == '-' ||
		(b >= '0' && b <= '9') || (b >= 'A' && b <= 'Z') || (b >= 'a' && b <= 'z')
}

// message writes source[start:end]. In a plural, # is the number.
func (w *writer) message(start, end int, plural bool) {
	plain := start
	collect := func(to int) {
		if plain < to {
			w.literal = append(w.literal, part{text: w.source[plain:to]})
		}
	}
	for i := start; i < end; {
		if next, inLiteral := w.protectedEnd(i, start, end); next > i {
			collect(i)
			if inLiteral {
				w.literal = append(w.literal, part{text: w.source[i:next], kept: true})
			} else {
				w.placeholder(w.source[i:next])
			}
			i, plain = next, next
			continue
		}
		if plural && w.source[i] == '#' {
			collect(i)
			w.placeholder("#")
			i, plain = i+1, i+1
			continue
		}
		if closing, ok := w.closers[i]; ok && closing < end {
			collect(i)
			w.argument(i, closing)
			i, plain = closing+1, closing+1
			continue
		}
		_, size := utf8.DecodeRuneInString(w.source[i:end])
		i += size
	}
	collect(end)
	w.flush()
}

func (w *writer) placeholder(text string) {
	w.flush()
	w.out.WriteString(text)
}

// protectedEnd returns the end of the protected part that starts at i, or i. A part inLiteral
// belongs to the text around it; the others are placeholders and tags.
func (w *writer) protectedEnd(i, start, end int) (next int, inLiteral bool) {
	if custom, ok := w.custom[i]; ok && custom <= end {
		return custom, false
	}
	rest := w.source[i:end]
	switch c := rest[0]; {
	case c == '%' || c == '$':
		if loc := formatPattern.FindStringIndex(rest); loc != nil {
			return i + loc[1], false
		}
	case c == '\'' && len(rest) > 1 && (rest[1] == '{' || rest[1] == '}'):
		// ICU quotes literal braces: '{'name'}'.
		if closing := strings.IndexByte(rest[1:], '\''); closing >= 0 {
			return i + closing + 2, true
		}
	case strings.IndexByte("\x1e<&\\`[]", c) >= 0,
		isWordByte(c) && (i == start || !isWordByte(w.source[i-1])):
		if loc := protectedPattern.FindStringIndex(rest); loc != nil {
			return i + loc[1], c != '<' && c != '\x1e'
		}
	}
	return i, false
}

// argument writes the {argument} between two braces. The branches of a plural or select are
// texts of their own.
func (w *writer) argument(open, closing int) {
	header := icuBranchesPattern.FindStringSubmatch(w.source[open:closing])
	if header == nil {
		w.placeholder(w.source[open : closing+1])
		return
	}
	w.placeholder(header[0])
	pos := open + len(header[0])
	for pos < closing {
		branch := strings.IndexByte(w.source[pos:closing], '{')
		if branch < 0 {
			break
		}
		branch += pos
		branchEnd, ok := w.closers[branch]
		if !ok || branchEnd >= closing {
			break
		}
		w.out.WriteString(w.source[pos : branch+1])
		w.message(branch+1, branchEnd, header[1] != "select")
		pos = branchEnd
	}
	w.out.WriteString(w.source[pos : closing+1])
}

// closingBraces maps each opening brace in text to the brace that closes it. Braces in ICU
// quotes do not count, and an opening brace that is never closed has no entry.
func closingBraces(text string) map[int]int {
	if !strings.Contains(text, "{") {
		return nil
	}
	closers := map[int]int{}
	var open []int
	for i := 0; i < len(text); i++ {
		switch text[i] {
		case '{':
			open = append(open, i)
		case '}':
			if len(open) > 0 {
				closers[open[len(open)-1]] = i
				open = open[:len(open)-1]
			}
		case '\'':
			if i+1 < len(text) && (text[i+1] == '{' || text[i+1] == '}') {
				if quote := strings.IndexByte(text[i+1:], '\''); quote >= 0 {
					i += quote + 1
				}
			}
		}
	}
	return closers
}

// flush changes the collected literal and writes it.
func (w *writer) flush() {
	if len(w.literal) == 0 {
		return
	}
	if w.style == StyleBrackets {
		w.out.WriteString("[!! ")
	}
	position := 0
	for _, part := range w.literal {
		for i, r := range part.text {
			_, size := utf8.DecodeRuneInString(part.text[i:])
			position += max(1, utf16.RuneLen(r))
			if part.kept {
				w.out.WriteString(part.text[i : i+size])
				continue
			}
			w.hasLetters = w.hasLetters || unicode.IsLetter(r)
			accented, ok := w.accent(r)
			if !ok {
				w.out.WriteString(part.text[i : i+size])
				continue
			}
			w.out.WriteRune(accented)
			if w.style == StyleBrackets && position%3 == 0 {
				w.out.WriteRune(accented)
				w.out.WriteRune(accented)
			}
		}
	}
	if w.style == StyleBrackets {
		w.out.WriteString(" !!]")
	}
	w.length += position
	w.literal = w.literal[:0]
}

// accent returns the letter that replaces r, if one does.
func (w *writer) accent(r rune) (rune, bool) {
	accented, ok := accents[r]
	if !ok || w.style == StyleReadable && !strings.ContainsRune("aeiouy", r) {
		return r, false
	}
	if w.pdf && strings.ContainsRune(notInPDFFonts, accented) {
		return r, true
	}
	return accented, true
}

var accents = func() map[rune]rune {
	plain := []rune("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ")
	accented := []rune("âḃćḋèḟĝḫíĵǩĺṁńŏṗɋŕśṭůṿẘẋẏẓḀḂḈḊḔḞḠḢḬĴḴĻḾŊÕṔɊŔṠṮŨṼẄẌŸƵ")
	out := make(map[rune]rune, len(plain))
	for i, r := range plain {
		out[r] = accented[i]
	}
	return out
}()

// notInPDFFonts are accented letters that the fonts of the PDF writer do not have. One of them
// would fail the whole file, so these letters stay plain in a PDF. The tall letter is left out.
const notInPDFFonts = "ḃḋḟḫǩṁṗɋṭṿẘẋẏẓḂḈḊḔḞḠḢḬḴṔɊṠṮṼẌƵ"
