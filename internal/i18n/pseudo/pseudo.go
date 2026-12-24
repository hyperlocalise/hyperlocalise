// Package pseudo writes pseudo-translations: source text made longer and accented, in brackets,
// so that developers can test a layout before real translations exist.
//
// Accents show text that is not translatable (it stays plain), the extra length shows what
// breaks in longer languages, and the brackets show text that is cut off or put together from
// parts. Placeholders, markup and ICU syntax are kept, so the text still works in the app.
package pseudo

import (
	"fmt"
	"math"
	"path/filepath"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
)

const (
	// DefaultExpansionPercent is how much longer a pseudo-translation is than its source:
	// European languages often need about a third more room than English.
	DefaultExpansionPercent = 35
	// MaxExpansionPercent is the longest a pseudo-translation can be made.
	MaxExpansionPercent = 300

	// localeRegion is the region Android and CLDR use for accented pseudo-locales (en-XA).
	localeRegion = "XA"
)

// Options say how the text is changed.
type Options struct {
	// ExpansionPercent is the extra length, as a percentage of the text's letters.
	ExpansionPercent int
	// Accents replaces Latin letters with accented ones that stay readable.
	Accents bool
	// Brackets puts [ and ] around each text.
	Brackets bool
	// PlaceholderPatterns are the file's custom placeholder regular expressions.
	PlaceholderPatterns []string
}

// DefaultOptions are accents, brackets and a third more length.
func DefaultOptions() Options {
	return Options{ExpansionPercent: DefaultExpansionPercent, Accents: true, Brackets: true}
}

// Validate reports options that are out of range.
func (o Options) Validate() error {
	if o.ExpansionPercent < 0 || o.ExpansionPercent > MaxExpansionPercent {
		return fmt.Errorf("extra length must be between 0 and %d percent", MaxExpansionPercent)
	}
	return nil
}

// Locale returns the pseudo-locale of a source language, such as en-XA for en-US. It keeps the
// source language, so apps use that language's plural rules, dates and numbers.
func Locale(sourceLocale string) string {
	language, _, _ := strings.Cut(strings.ReplaceAll(strings.TrimSpace(sourceLocale), "_", "-"), "-")
	if language == "" {
		language = "en"
	}
	return strings.ToLower(language) + "-" + localeRegion
}

var localePattern = regexp.MustCompile(`^[a-z]{2,3}-` + localeRegion + `$`)

// IsLocale reports whether locale is one that Locale returns.
func IsLocale(locale string) bool {
	return localePattern.MatchString(locale)
}

// Translator pseudo-translates texts with one set of options.
type Translator struct {
	options Options
	custom  []*regexp.Regexp
}

// New returns a Translator. Custom patterns that do not compile are ignored, as validation
// ignores them.
func New(options Options) *Translator {
	return &Translator{
		options: options,
		custom:  segmentvalidate.CompileCustomPlaceholderPatterns(options.PlaceholderPatterns),
	}
}

// Translate returns the pseudo-translation of source, a string of the file at sourcePath. Text
// without letters outside its placeholders is returned as it is. So is text whose changed form
// would not pass the checks a translation must pass, so a pseudo file always works.
func (t *Translator) Translate(sourcePath, source string) string {
	extension := strings.ToLower(filepath.Ext(sourcePath))
	transform := func(source string, brackets bool) string {
		return t.transform(source, brackets, extension == ".pdf")
	}
	switch extension {
	case ".md", ".mdx", ".markdown":
		transform = t.transformMarkdown
	}
	for _, brackets := range []bool{t.options.Brackets, false} {
		out := transform(source, brackets)
		if out == source {
			return source
		}
		if segmentvalidate.FirstValidationError(sourcePath, source, out) == nil {
			return out
		}
		if !brackets {
			break
		}
	}
	return source
}

var (
	checkboxPattern = regexp.MustCompile(`^\s*\[[ xX]\]\s`)
	// cellPattern matches a pipe, or what a pipe inside does not count: an escape or code.
	cellPattern = regexp.MustCompile("\\\\(?s:.)|`[^`]*`|\\|")
)

// transformMarkdown changes each cell of a table row on its own, because a row in one pair of
// brackets is not a row any more. The box of a task list item stays in front of the brackets.
func (t *Translator) transformMarkdown(source string, brackets bool) string {
	var out strings.Builder
	start := len(checkboxPattern.FindString(source))
	out.WriteString(source[:start])
	for _, loc := range cellPattern.FindAllStringIndex(source, -1) {
		if source[loc[0]] != '|' || loc[0] < start {
			continue
		}
		out.WriteString(t.transform(source[start:loc[0]], brackets, false))
		out.WriteByte('|')
		start = loc[1]
	}
	out.WriteString(t.transform(source[start:], brackets, false))
	return out.String()
}

func (t *Translator) transform(source string, brackets, pdf bool) string {
	w := &writer{
		options: t.options,
		pdf:     pdf,
		custom:  t.customSpans(source),
		closers: closingBraces(source),
		source:  source,
	}
	w.message(0, len(source))
	if w.letters == 0 {
		return source
	}
	out := w.out.String()
	if !brackets {
		return out
	}
	start := len(out) - len(strings.TrimLeftFunc(out, unicode.IsSpace))
	end := len(strings.TrimRightFunc(out, unicode.IsSpace))
	return out[:start] + "[" + out[start:end] + "]" + out[end:]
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

// writer walks a source text once. Plain text collects in run and is changed when a protected
// part, or the end, is reached.
type writer struct {
	options Options
	pdf     bool
	custom  map[int]int
	closers map[int]int
	source  string
	out     strings.Builder
	run     []rune
	letters int
	// owed is the part of a letter of extra length that earlier runs were too short for.
	owed float64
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
var icuBranchesPattern = regexp.MustCompile(`^\{\s*[^\s{},]+\s*,\s*(?:plural|select|selectordinal)\s*,`)

// isWordByte tells where a word starts, so that addresses and URLs are looked for only there.
func isWordByte(b byte) bool {
	return b == '.' || b == '_' || b == '+' || b == '-' ||
		(b >= '0' && b <= '9') || (b >= 'A' && b <= 'Z') || (b >= 'a' && b <= 'z')
}

func (w *writer) message(start, end int) {
	for i := start; i < end; {
		if next := w.protectedEnd(i, start, end); next > i {
			w.flush()
			w.out.WriteString(w.source[i:next])
			i = next
			continue
		}
		if w.source[i] == '{' {
			if next, ok := w.argument(i, end); ok {
				i = next
				continue
			}
		}
		r, size := utf8.DecodeRuneInString(w.source[i:end])
		if r == utf8.RuneError && size <= 1 {
			w.flush()
			w.out.WriteString(w.source[i : i+size])
		} else {
			w.run = append(w.run, r)
		}
		i += size
	}
	w.flush()
}

// protectedEnd returns the end of the protected part that starts at i, or i.
func (w *writer) protectedEnd(i, start, end int) int {
	if custom, ok := w.custom[i]; ok && custom <= end {
		return custom
	}
	rest := w.source[i:end]
	switch c := rest[0]; {
	case c == '%' || c == '$':
		if loc := formatPattern.FindStringIndex(rest); loc != nil {
			return i + loc[1]
		}
	case c == '\'' && len(rest) > 1 && (rest[1] == '{' || rest[1] == '}'):
		// ICU quotes literal braces: '{'name'}'.
		if closing := strings.IndexByte(rest[1:], '\''); closing >= 0 {
			return i + closing + 2
		}
	case strings.IndexByte("\x1e<&\\`[]", c) >= 0,
		isWordByte(c) && (i == start || !isWordByte(w.source[i-1])):
		if loc := protectedPattern.FindStringIndex(rest); loc != nil {
			return i + loc[1]
		}
	}
	return i
}

// argument copies the {argument} that starts at i and returns its end. The branches of a plural
// or select are texts of their own.
func (w *writer) argument(i, end int) (int, bool) {
	closing, ok := w.closers[i]
	if !ok || closing >= end {
		return i, false
	}
	w.flush()
	header := icuBranchesPattern.FindString(w.source[i:closing])
	if header == "" {
		w.out.WriteString(w.source[i : closing+1])
		return closing + 1, true
	}
	pos := i + len(header)
	w.out.WriteString(header)
	for pos < closing {
		open := strings.IndexByte(w.source[pos:closing], '{')
		if open < 0 {
			break
		}
		open += pos
		branchEnd, ok := w.closers[open]
		if !ok || branchEnd >= closing {
			break
		}
		w.out.WriteString(w.source[pos : open+1])
		w.message(open+1, branchEnd)
		pos = branchEnd
	}
	w.out.WriteString(w.source[pos : closing+1])
	return closing + 1, true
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

// flush changes the collected text and writes it.
func (w *writer) flush() {
	if len(w.run) == 0 {
		return
	}
	letters := 0
	var vowels []int
	for i, r := range w.run {
		if !unicode.IsLetter(r) {
			continue
		}
		letters++
		if strings.ContainsRune("aeiouAEIOU", r) {
			vowels = append(vowels, i)
		}
	}
	w.letters += letters
	extra := 0
	if letters > 0 {
		w.owed += float64(letters*w.options.ExpansionPercent) / 100
		extra = int(math.Round(w.owed))
		w.owed -= float64(extra)
	}

	repeats := map[int]int{}
	tail := 0
	if len(vowels) > 0 {
		for n := range extra {
			repeats[vowels[n%len(vowels)]]++
		}
	} else {
		tail = extra
	}
	// Text without vowels gets a tail, before the spaces it ends with.
	last := len(w.run) - 1
	for last > 0 && unicode.IsSpace(w.run[last]) {
		last--
	}
	for i, r := range w.run {
		if w.options.Accents {
			if accented, ok := accents[r]; ok && (!w.pdf || !strings.ContainsRune(notInPDFFonts, accented)) {
				r = accented
			}
		}
		for range 1 + repeats[i] {
			w.out.WriteRune(r)
		}
		if i == last && tail > 0 {
			w.out.WriteString(strings.Repeat("~", tail))
		}
	}
	w.run = w.run[:0]
}

// accents are the letters the Figma plugin uses too (apps/figma-plugin/src/pseudo-localize.ts).
var accents = func() map[rune]rune {
	plain := []rune("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ")
	accented := []rune("áƀçðéƒĝĥíĵķļɱñóþǫŕšţúṽŵẋýžÁƁÇÐÉƑĜĤÍĴĶĻṀÑÓÞǪŔŠŢÚṼŴẊÝŽ")
	out := make(map[rune]rune, len(plain))
	for i, r := range plain {
		out[r] = accented[i]
	}
	return out
}()

// notInPDFFonts are accented letters that the fonts of the PDF writer do not have. One of them
// would fail the whole file, so these letters stay plain in a PDF.
const notInPDFFonts = "ƀɱǫṽẋƁƑṀǪṼẊ"
