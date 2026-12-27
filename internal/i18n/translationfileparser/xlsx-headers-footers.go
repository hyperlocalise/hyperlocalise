package translationfileparser

import (
	"encoding/hex"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf16"

	"github.com/xuri/excelize/v2"
)

// Excel prints a header and a footer on each page of a sheet, stored as one string that holds
// the left, center, and right part and codes for what Excel fills in or how it looks:
//
//	&L&"Arial,Bold"Annual report&CPage &P of &N&R&D
//
// Each part with a letter in it is one entry, keyed by its place, such as
// "Sheet1!header:left". Formatting codes and spaces around the text stay out of the entry.
// Codes inside it are placeholders of the Office family (see ooxml_paragraph.go), where <hex>
// is the code itself and <n> its rank among the part's codes in sorted order, so a translation
// that moves a code still reads back with the same placeholders.
//
// The web app mirrors this file in src/lib/translation/xlsx/xlsx-headers-footers.ts; keep both
// in sync.

// xlsxHeaderFooterMaxLength is the most UTF-16 characters Excel opens in one header or footer,
// codes included.
const xlsxHeaderFooterMaxLength = 255

const xlsxHeaderFooterPlaceholdersLine = "Preserve every placeholder token matching \\x1eHLOXPH_…\\x1f exactly (do not translate, remove, or rename them). Each one stands for something Excel fills in or for formatting, such as the page number."

// xlsxHeaderFooterCodePattern matches one code. A page number can be moved by an offset, a
// font name is in quotes, and a color is RGB or a theme color with a tint. Characters XML
// cannot hold are written as _xHHHH_.
var xlsxHeaderFooterCodePattern = regexp.MustCompile(`(?s)&(?:"[^"]*"|[0-9]{1,3}|[Kk](?:[0-9]{2}[+-][0-9]{3}|[0-9A-Fa-f]{6})|[PpNn](?:[+-][0-9]+)?|.)|_x[0-9A-Fa-f]{4}_`)

type xlsxHeaderFooterField struct {
	id, name string
	value    *string
}

// xlsxHeaderFooterFields lists the headers and footers a sheet prints. Even and first pages
// have their own only when the sheet says so; Excel keeps the text of the others unused.
func xlsxHeaderFooterFields(options *excelize.HeaderFooterOptions) []xlsxHeaderFooterField {
	fields := []xlsxHeaderFooterField{
		{"header", "Page header", &options.OddHeader},
		{"footer", "Page footer", &options.OddFooter},
	}
	if options.DifferentOddEven {
		fields = append(fields,
			xlsxHeaderFooterField{"even-header", "Header of even pages", &options.EvenHeader},
			xlsxHeaderFooterField{"even-footer", "Footer of even pages", &options.EvenFooter})
	}
	if options.DifferentFirst {
		fields = append(fields,
			xlsxHeaderFooterField{"first-header", "Header of the first page", &options.FirstHeader},
			xlsxHeaderFooterField{"first-footer", "Footer of the first page", &options.FirstFooter})
	}
	return fields
}

// xlsxHeaderFooterPiece is a run of text, with its ampersands unescaped, or one code.
type xlsxHeaderFooterPiece struct {
	text string
	code bool
}

// xlsxHeaderFooterPart is a run of a header between two section codes.
type xlsxHeaderFooterPart struct {
	// raw is the whole part as written, its section code included.
	raw string
	// marker is the section code as written, empty for text before the first one, which Excel
	// prints in the center.
	marker  string
	section string
	// lead and trail are the formatting codes and spaces around body, as written.
	lead, trail string
	body        []xlsxHeaderFooterPiece
	// tokens holds the placeholder of each code in body, in order.
	tokens []string
}

func parseXLSXHeaderFooter(value string) []xlsxHeaderFooterPart {
	var parts []xlsxHeaderFooterPart
	marker, section := "", "center"
	var pieces []xlsxHeaderFooterPiece
	start := 0
	flush := func(end int) {
		if end > start {
			part := newXLSXHeaderFooterPart(marker, section, pieces)
			part.raw = value[start:end]
			parts = append(parts, part)
		}
		pieces, start = nil, end
	}
	addText := func(text string) {
		if text == "" {
			return
		}
		if last := len(pieces) - 1; last >= 0 && !pieces[last].code {
			pieces[last].text += text
			return
		}
		pieces = append(pieces, xlsxHeaderFooterPiece{text: text})
	}
	pos := 0
	for _, match := range xlsxHeaderFooterCodePattern.FindAllStringIndex(value, -1) {
		addText(value[pos:match[0]])
		pos = match[1]
		switch code := value[match[0]:match[1]]; code {
		case "&&":
			addText("&")
		case "&L", "&l":
			flush(match[0])
			marker, section = code, "left"
		case "&C", "&c":
			flush(match[0])
			marker, section = code, "center"
		case "&R", "&r":
			flush(match[0])
			marker, section = code, "right"
		default:
			pieces = append(pieces, xlsxHeaderFooterPiece{text: code, code: true})
		}
	}
	// A single ampersand at the end is not a code, and Excel prints nothing for it.
	addText(strings.TrimSuffix(value[pos:], "&"))
	flush(len(value))
	return parts
}

func newXLSXHeaderFooterPart(marker, section string, pieces []xlsxHeaderFooterPiece) xlsxHeaderFooterPart {
	part := xlsxHeaderFooterPart{marker: marker, section: section}
	var lead, trail string
	for len(pieces) > 0 {
		first := pieces[0]
		if first.code {
			if !isXLSXHeaderFooterFormat(first.text) {
				break
			}
			lead += first.text
			pieces = pieces[1:]
			continue
		}
		text := strings.TrimLeft(first.text, " \t\r\n")
		lead += first.text[:len(first.text)-len(text)]
		if text != "" {
			pieces = append([]xlsxHeaderFooterPiece{{text: text}}, pieces[1:]...)
			break
		}
		pieces = pieces[1:]
	}
	for len(pieces) > 0 {
		last := pieces[len(pieces)-1]
		if last.code {
			if !isXLSXHeaderFooterFormat(last.text) {
				break
			}
			trail = last.text + trail
			pieces = pieces[:len(pieces)-1]
			continue
		}
		text := strings.TrimRight(last.text, " \t\r\n")
		trail = last.text[len(text):] + trail
		if text != "" {
			pieces = append(slices.Clone(pieces[:len(pieces)-1]), xlsxHeaderFooterPiece{text: text})
			break
		}
		pieces = pieces[:len(pieces)-1]
	}
	part.lead, part.trail, part.body = lead, trail, pieces

	var codes []string
	for _, piece := range pieces {
		if piece.code {
			codes = append(codes, piece.text)
		}
	}
	ranked := slices.Clone(codes)
	slices.Sort(ranked)
	used := map[string]int{}
	for _, code := range codes {
		rank := slices.Index(ranked, code) + used[code]
		used[code]++
		part.tokens = append(part.tokens, xlsxHeaderFooterToken(code, rank))
	}
	return part
}

// isXLSXHeaderFooterFormat reports whether a code only changes how the text after it looks.
func isXLSXHeaderFooterFormat(code string) bool {
	if len(code) < 2 || code[0] != '&' {
		return false
	}
	return code[1] == '"' || (code[1] >= '0' && code[1] <= '9') || strings.ContainsRune("BbIiUuEeSsXxYyKkOoHh", rune(code[1]))
}

func xlsxHeaderFooterToken(code string, rank int) string {
	return ooxmlTokenMarker + strings.ToUpper(hex.EncodeToString([]byte(code))) + "_" + strconv.Itoa(rank) + "\x1f"
}

func xlsxHeaderFooterTagName(code string) string {
	if code[0] == '_' {
		return "break"
	}
	switch c := code[1]; c {
	case '"':
		return "font"
	case 'P', 'p':
		return "page"
	case 'N', 'n':
		return "pages"
	case 'D', 'd':
		return "date"
	case 'T', 't':
		return "time"
	case 'Z', 'z':
		return "path"
	case 'F', 'f':
		return "file"
	case 'A', 'a':
		return "sheet"
	case 'G', 'g':
		return "picture"
	case 'B', 'b':
		return "b"
	case 'I', 'i':
		return "i"
	case 'U', 'u', 'E', 'e':
		return "u"
	case 'S', 's':
		return "strike"
	case 'X', 'x':
		return "sup"
	case 'Y', 'y':
		return "sub"
	case 'K', 'k':
		return "color"
	default:
		if c >= '0' && c <= '9' {
			return "size"
		}
		return "code"
	}
}

// text is the part's entry text: its body with placeholders for codes.
func (p xlsxHeaderFooterPart) text() string {
	var b strings.Builder
	token := 0
	for _, piece := range p.body {
		if piece.code {
			b.WriteString(p.tokens[token])
			token++
			continue
		}
		b.WriteString(piece.text)
	}
	return b.String()
}

// visibleText is the part's text without its codes.
func (p xlsxHeaderFooterPart) visibleText() string {
	var b strings.Builder
	for _, piece := range p.body {
		if !piece.code {
			b.WriteString(piece.text)
		}
	}
	return b.String()
}

func (p xlsxHeaderFooterPart) inlineTags() map[string]string {
	if len(p.tokens) == 0 {
		return nil
	}
	tags := make(map[string]string, len(p.tokens))
	token := 0
	for _, piece := range p.body {
		if piece.code {
			name := p.tokens[token]
			tags[name[1:len(name)-1]] = "<" + xlsxHeaderFooterTagName(piece.text) + "/>"
			token++
		}
	}
	return tags
}

// translate returns the part's body with text in place of its own, as Excel stores it.
// Placeholders the part does not have are dropped, and missing ones are added at the end.
func (p xlsxHeaderFooterPart) translate(text string) []xlsxHeaderFooterPiece {
	codes := make(map[string]string, len(p.tokens))
	token := 0
	for _, piece := range p.body {
		if piece.code {
			codes[p.tokens[token]] = piece.text
			token++
		}
	}
	var pieces []xlsxHeaderFooterPiece
	addText := func(text string) {
		if text = normalizeOOXMLText(stripLeakedOOXMLTokenNames(text)); text != "" {
			pieces = append(pieces, xlsxHeaderFooterPiece{text: text})
		}
	}
	pos := 0
	for _, match := range ooxmlTokenPattern.FindAllStringIndex(text, -1) {
		addText(text[pos:match[0]])
		pos = match[1]
		if code, ok := codes[text[match[0]:match[1]]]; ok {
			pieces = append(pieces, xlsxHeaderFooterPiece{text: code, code: true})
			delete(codes, text[match[0]:match[1]])
		}
	}
	addText(text[pos:])
	for _, token := range p.tokens {
		if code, missing := codes[token]; missing {
			pieces = append(pieces, xlsxHeaderFooterPiece{text: code, code: true})
		}
	}
	return pieces
}

// write appends the part to a header with text as its translation.
func (p xlsxHeaderFooterPart) write(b *strings.Builder, text string) {
	b.WriteString(p.marker)
	b.WriteString(p.lead)
	previous := p.lead
	for _, piece := range p.translate(text) {
		if piece.code {
			b.WriteString(piece.text)
			previous = piece.text
			continue
		}
		if xlsxHeaderFooterRunsOn(previous, piece.text) {
			b.WriteByte(' ')
		}
		b.WriteString(strings.ReplaceAll(piece.text, "&", "&&"))
		previous = ""
	}
	b.WriteString(p.trail)
}

var (
	xlsxHeaderFooterSizeAtEnd = regexp.MustCompile(`&[0-9]{1,3}$`)
	xlsxHeaderFooterPageAtEnd = regexp.MustCompile(`&[PpNn]$`)
	xlsxHeaderFooterOffset    = regexp.MustCompile(`^[+-][0-9]`)
)

// xlsxHeaderFooterRunsOn reports whether Excel would read the start of text as a part of the
// code before it: "&12" and "2027" as size 122. Excel puts a space there as well.
func xlsxHeaderFooterRunsOn(code, text string) bool {
	if xlsxHeaderFooterSizeAtEnd.MatchString(code) {
		return text[0] >= '0' && text[0] <= '9'
	}
	return xlsxHeaderFooterPageAtEnd.MatchString(code) && xlsxHeaderFooterOffset.MatchString(text)
}

// xlsxHeaderFooterKeys gives each part its key: the section it prints in, numbered from the
// second part when a header names a section more than once.
func xlsxHeaderFooterKeys(sheet, field string, parts []xlsxHeaderFooterPart) []string {
	keys := make([]string, len(parts))
	seen := map[string]int{}
	for i, part := range parts {
		seen[part.section]++
		keys[i] = sheet + xlsxSheetSeparator + field + ":" + part.section
		if n := seen[part.section]; n > 1 {
			keys[i] += "#" + strconv.Itoa(n)
		}
	}
	return keys
}

func (s xlsxSheet) headerFooterEntries(workbook *excelize.File) ([]XLSXEntry, error) {
	options, err := workbook.GetHeaderFooter(s.name)
	if err != nil {
		return nil, fmt.Errorf("xlsx: sheet %q header and footer: %w", s.name, err)
	}
	if options == nil {
		return nil, nil
	}
	var entries []XLSXEntry
	for _, field := range xlsxHeaderFooterFields(options) {
		parts := parseXLSXHeaderFooter(*field.value)
		keys := xlsxHeaderFooterKeys(s.name, field.id, parts)
		free := xlsxHeaderFooterMaxLength - utf16Units(*field.value)
		for i, part := range parts {
			visible := part.visibleText()
			if !xlsxHasLetter(visible) {
				continue
			}
			comment := fmt.Sprintf("%s, %s part, on sheet %q.", field.name, part.section, s.name)
			if len(part.tokens) > 0 {
				comment += "\n" + xlsxHeaderFooterPlaceholdersLine
			}
			entries = append(entries, XLSXEntry{
				Key:        keys[i],
				Text:       part.text(),
				Sheet:      s.name,
				Comment:    comment,
				MaxLength:  max(utf16Units(visible)+free, 0),
				InlineTags: part.inlineTags(),
			})
		}
	}
	return entries, nil
}

// marshalHeaderFooter writes the sheet's translated headers and footers in place of the source
// text. One that would be longer than Excel opens keeps its source text.
func (s xlsxSheet) marshalHeaderFooter(workbook *excelize.File, values map[string]string) error {
	options, err := workbook.GetHeaderFooter(s.name)
	if err != nil {
		return fmt.Errorf("xlsx: sheet %q header and footer: %w", s.name, err)
	}
	if options == nil {
		return nil
	}
	changed := false
	for _, field := range xlsxHeaderFooterFields(options) {
		parts := parseXLSXHeaderFooter(*field.value)
		keys := xlsxHeaderFooterKeys(s.name, field.id, parts)
		var b strings.Builder
		translated := false
		for i, part := range parts {
			value := values[keys[i]]
			if strings.TrimSpace(value) == "" || value == part.text() || !xlsxHasLetter(part.visibleText()) {
				b.WriteString(part.raw)
				continue
			}
			part.write(&b, value)
			translated = true
		}
		if translated && utf16Units(b.String()) <= xlsxHeaderFooterMaxLength {
			*field.value = b.String()
			changed = true
		}
	}
	if !changed {
		return nil
	}
	if err := workbook.SetHeaderFooter(s.name, options); err != nil {
		return fmt.Errorf("xlsx: write header and footer of sheet %q: %w", s.name, err)
	}
	return nil
}

func utf16Units(text string) int {
	return len(utf16.Encode([]rune(text)))
}
