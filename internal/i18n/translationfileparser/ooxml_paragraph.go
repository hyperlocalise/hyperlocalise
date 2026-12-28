package translationfileparser

import (
	"bytes"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

// An Office paragraph is one entry. Its text is the paragraph's visible text in
// the formatting that holds most of it. Text in other formatting or inside a
// link is wrapped in a pair of placeholders, and objects that are not text,
// such as images, fields, and footnote marks, are single placeholders:
//
//	Read the \x1eHLOXPH_6F30_0\x1fterms\x1eHLOXPH_6330_1\x1f first.
//
// A placeholder is \x1eHLOXPH_<hex>_<n>\x1f, where <hex> encodes "o<g>" or
// "c<g>" (open and close formatting group g) or "a<k>" (object k), and <n> is
// its position in the entry. Writers read groups and objects from the source
// paragraph, so a translation only has to keep the placeholders.

const (
	ooxmlTokenMarker    = "\x1eHLOXPH_"
	ooxmlTokenOpen      = 'o'
	ooxmlTokenClose     = 'c'
	ooxmlTokenAtom      = 'a'
	ooxmlKeySeparator   = "#"
	ooxmlLineBreak      = "\n"
	ooxmlParagraphLocal = "p"
)

const ooxmlPreservePlaceholdersLine = "Preserve every placeholder token matching \\x1eHLOXPH_…\\x1f exactly (do not translate, remove, or rename them). Text between an opening and a closing token keeps that formatting, so move the pair with the words it wraps."

var ooxmlTokenPattern = regexp.MustCompile(`\x1eHLOXPH_([A-F0-9]+)_([0-9]+)\x1f`)

// Models sometimes echo the token name as visible text next to the real sentinel.
var (
	leakedOOXMLTokenName      = regexp.MustCompile(`[^\S\n]*HLOXPH_[A-F0-9]+_[0-9]+[^\S\n]*`)
	extraOOXMLHorizontalSpace = regexp.MustCompile(`[^\S\n]{2,}`)
)

type ooxmlPiece struct {
	atom bool
	text string
	// props is the run's properties element as written; nil when empty.
	props []byte
	// inherit takes props and link from the neighbouring text, as line breaks do.
	inherit   bool
	link      *ooxmlNode
	atomNodes []*ooxmlNode
	atomProps []byte
	wrapRun   bool
}

type ooxmlParagraph struct {
	node       *ooxmlNode
	index      int
	isFallback bool
	head       []*ooxmlNode
	tail       []*ooxmlNode
	pieces     []ooxmlPiece
	context    string
	textSeen   bool
}

type ooxmlSpan struct {
	atom  bool
	plain bool
	text  string
	// props is the first run's properties as written; formatKey is what they look like.
	props     []byte
	formatKey string
	link      *ooxmlNode
	piece     *ooxmlPiece
}

type ooxmlParagraphSpans struct {
	spans     []ooxmlSpan
	groups    []*ooxmlSpan
	atoms     []*ooxmlSpan
	baseProps []byte
}

func (p *ooxmlParagraph) addText(text string, props []byte, link *ooxmlNode, inherit bool) {
	if text == "" {
		return
	}
	p.textSeen = true
	p.pieces = append(p.pieces, ooxmlPiece{text: text, props: props, link: link, inherit: inherit})
}

func (p *ooxmlParagraph) addAtom(nodes []*ooxmlNode, props []byte, wrapRun bool) {
	p.pieces = append(p.pieces, ooxmlPiece{atom: true, atomNodes: nodes, atomProps: props, wrapRun: wrapRun})
}

func (p *ooxmlParagraph) addMarker(node *ooxmlNode) {
	if p.textSeen {
		p.tail = append(p.tail, node)
		return
	}
	p.head = append(p.head, node)
}

func (p *ooxmlParagraph) resolveInheritance() {
	for i := range p.pieces {
		piece := &p.pieces[i]
		if piece.atom || !piece.inherit {
			continue
		}
		if source := p.neighbourText(i); source != nil {
			piece.props, piece.link = source.props, source.link
		}
	}
}

func (p *ooxmlParagraph) neighbourText(i int) *ooxmlPiece {
	for j := i - 1; j >= 0; j-- {
		if !p.pieces[j].atom && !p.pieces[j].inherit {
			return &p.pieces[j]
		}
	}
	for j := i + 1; j < len(p.pieces); j++ {
		if !p.pieces[j].atom && !p.pieces[j].inherit {
			return &p.pieces[j]
		}
	}
	return nil
}

// baseProps is the formatting holding most of the paragraph's text outside
// links, with ties going to the first one written. Runs that differ only in
// invisible properties count as one formatting, written as its first run's.
func (p *ooxmlParagraph) baseProps() []byte {
	order := []string{}
	counts := map[string]int{}
	values := map[string][]byte{}
	for _, piece := range p.pieces {
		if piece.atom || piece.link != nil {
			continue
		}
		key := ooxmlFormatKey(piece.props)
		if _, ok := counts[key]; !ok {
			order = append(order, key)
			values[key] = piece.props
		}
		counts[key] += len([]rune(piece.text))
	}
	best := ""
	bestCount := -1
	for _, key := range order {
		if counts[key] > bestCount {
			best, bestCount = key, counts[key]
		}
	}
	return values[best]
}

func (p *ooxmlParagraph) spans() ooxmlParagraphSpans {
	p.resolveInheritance()
	base := p.baseProps()
	baseKey := ooxmlFormatKey(base)
	out := ooxmlParagraphSpans{baseProps: base}
	for i := range p.pieces {
		piece := &p.pieces[i]
		if piece.atom {
			out.spans = append(out.spans, ooxmlSpan{atom: true, piece: piece})
			continue
		}
		key := ooxmlFormatKey(piece.props)
		plain := piece.link == nil && key == baseKey
		if n := len(out.spans); n > 0 {
			last := &out.spans[n-1]
			if !last.atom && last.plain == plain && last.link == piece.link && last.formatKey == key {
				last.text += piece.text
				continue
			}
		}
		out.spans = append(out.spans, ooxmlSpan{plain: plain, text: piece.text, props: piece.props, formatKey: key, link: piece.link})
	}
	for i := range out.spans {
		span := &out.spans[i]
		switch {
		case span.atom:
			out.atoms = append(out.atoms, span)
		case !span.plain:
			out.groups = append(out.groups, span)
		}
	}
	return out
}

func (s ooxmlParagraphSpans) segment() string {
	var b strings.Builder
	ordinal, group, atom := 0, 0, 0
	for _, span := range s.spans {
		switch {
		case span.atom:
			b.WriteString(ooxmlToken(ooxmlTokenAtom, atom, ordinal))
			atom++
			ordinal++
		case span.plain:
			b.WriteString(span.text)
		default:
			b.WriteString(ooxmlToken(ooxmlTokenOpen, group, ordinal))
			b.WriteString(span.text)
			b.WriteString(ooxmlToken(ooxmlTokenClose, group, ordinal+1))
			group++
			ordinal += 2
		}
	}
	return strings.TrimRight(b.String(), " ")
}

// inlineTags names what each placeholder in segment() stands for, by placeholder name (the
// token without its delimiters): <b> and </b> around bold text, <a> around a link, <drawing/>
// for an image. Two strings with the same text and tags look the same on the page; exports
// show the tags in place of placeholder names. Nil when the segment has no placeholders.
func (s ooxmlParagraphSpans) inlineTags() map[string]string {
	var tags map[string]string
	ordinal, group, atom := 0, 0, 0
	for _, span := range s.spans {
		switch {
		case span.atom:
			if tags == nil {
				tags = map[string]string{}
			}
			tags[ooxmlTokenName(ooxmlTokenAtom, atom, ordinal)] = "<" + ooxmlAtomTagName(span.piece) + "/>"
			atom++
			ordinal++
		case span.plain:
		default:
			if tags == nil {
				tags = map[string]string{}
			}
			words, ok := ooxmlFormatWords(span.props)
			if !ok {
				words = []string{"span"}
			}
			if span.link != nil {
				words = append([]string{"a"}, words...)
			}
			if len(words) == 0 {
				words = []string{"span"}
			}
			tags[ooxmlTokenName(ooxmlTokenOpen, group, ordinal)] = "<" + strings.Join(words, " ") + ">"
			tags[ooxmlTokenName(ooxmlTokenClose, group, ordinal+1)] = "</" + ooxmlTagWordName(words[0]) + ">"
			group++
			ordinal += 2
		}
	}
	return tags
}

func ooxmlTokenName(kind byte, index, ordinal int) string {
	token := ooxmlToken(kind, index, ordinal)
	return token[1 : len(token)-1]
}

// ooxmlTagWordName is a format word without its value: "color" for "color=C00000".
func ooxmlTagWordName(word string) string {
	if i := strings.IndexAny(word, "=("); i >= 0 {
		return word[:i]
	}
	return word
}

// ooxmlAtomTagName names an object placeholder by its first element. A field is a run of
// field characters, so its first element is a run.
func ooxmlAtomTagName(piece *ooxmlPiece) string {
	if piece == nil || len(piece.atomNodes) == 0 {
		return "object"
	}
	node := piece.atomNodes[0]
	// Alternate content names the object in its first choice: a text box's drawing.
	for node.local == "AlternateContent" || node.local == "Choice" {
		if len(node.children) == 0 {
			break
		}
		node = node.children[0]
	}
	switch local := node.local; local {
	case "r", "fldSimple", "fld":
		return "field"
	default:
		return local
	}
}

func ooxmlToken(kind byte, index, ordinal int) string {
	desc := string(kind) + strconv.Itoa(index)
	var b strings.Builder
	b.WriteString(ooxmlTokenMarker)
	for i := 0; i < len(desc); i++ {
		b.WriteByte(hexDigits[desc[i]>>4])
		b.WriteByte(hexDigits[desc[i]&0x0f])
	}
	b.WriteByte('_')
	b.WriteString(strconv.Itoa(ordinal))
	b.WriteByte('\x1f')
	return b.String()
}

func decodeOOXMLToken(hex string) (byte, int, bool) {
	desc, ok := decodeUnrealRichTextLiteralHex(hex)
	if !ok || len(desc) < 2 {
		return 0, 0, false
	}
	index, err := strconv.Atoi(desc[1:])
	if err != nil || index < 0 {
		return 0, 0, false
	}
	switch desc[0] {
	case ooxmlTokenOpen, ooxmlTokenClose, ooxmlTokenAtom:
		return desc[0], index, true
	}
	return 0, 0, false
}

type ooxmlTranslatedItem struct {
	text  string
	token bool
	kind  byte
	index int
}

func parseOOXMLTranslation(translated string) []ooxmlTranslatedItem {
	var items []ooxmlTranslatedItem
	pos := 0
	for _, match := range ooxmlTokenPattern.FindAllStringSubmatchIndex(translated, -1) {
		if match[0] > pos {
			items = append(items, ooxmlTranslatedItem{text: normalizeOOXMLText(stripLeakedOOXMLTokenNames(translated[pos:match[0]]))})
		}
		kind, index, ok := decodeOOXMLToken(translated[match[2]:match[3]])
		if ok {
			items = append(items, ooxmlTranslatedItem{token: true, kind: kind, index: index})
		}
		pos = match[1]
	}
	if pos < len(translated) {
		items = append(items, ooxmlTranslatedItem{text: normalizeOOXMLText(stripLeakedOOXMLTokenNames(translated[pos:]))})
	}
	return items
}

// stripLeakedOOXMLTokenNames drops token names that were copied as plaintext. Real
// sentinels stay intact because callers only pass the text between them.
func stripLeakedOOXMLTokenNames(s string) string {
	if !strings.Contains(s, "HLOXPH_") {
		return s
	}
	var b strings.Builder
	pos := 0
	for _, match := range leakedOOXMLTokenName.FindAllStringIndex(s, -1) {
		b.WriteString(s[pos:match[0]])
		b.WriteString(leakedOOXMLTokenReplacement(s, match[0], match[1]))
		pos = match[1]
	}
	b.WriteString(s[pos:])
	return extraOOXMLHorizontalSpace.ReplaceAllString(b.String(), " ")
}

func leakedOOXMLTokenReplacement(s string, start, end int) string {
	if start >= end {
		return ""
	}
	leadSpace := s[start] == ' ' || s[start] == '\t'
	trailSpace := s[end-1] == ' ' || s[end-1] == '\t'
	if leadSpace && trailSpace {
		return " "
	}
	if leadSpace && runeIsLetterAt(s, end) {
		return " "
	}
	if trailSpace && runeIsLetterBefore(s, start) {
		return " "
	}
	return ""
}

func runeIsLetterAt(s string, i int) bool {
	if i >= len(s) {
		return false
	}
	r, _ := utf8.DecodeRuneInString(s[i:])
	return unicode.IsLetter(r)
}

func runeIsLetterBefore(s string, i int) bool {
	if i <= 0 {
		return false
	}
	r, _ := utf8.DecodeLastRuneInString(s[:i])
	return unicode.IsLetter(r)
}

// normalizeOOXMLText turns other line separators into line breaks and drops
// characters XML 1.0 cannot hold.
func normalizeOOXMLText(value string) string {
	value = strings.ReplaceAll(value, "\r\n", ooxmlLineBreak)
	var b strings.Builder
	b.Grow(len(value))
	for _, r := range value {
		switch {
		case r == '\v' || r == '\r' || r == '\u2028':
			b.WriteString(ooxmlLineBreak)
		case r == '\t' || r == '\n' || (r >= 0x20 && r != 0xFFFE && r != 0xFFFF):
			b.WriteRune(r)
		}
	}
	return b.String()
}

func normalizeOOXMLSourceRunText(text string) string {
	if !strings.ContainsAny(text, "\r\n") {
		return text
	}
	return strings.Join(strings.FieldsFunc(text, func(r rune) bool { return r == '\r' || r == '\n' }), " ")
}

type ooxmlTextWriter func(b *bytes.Buffer, paragraph *ooxmlParagraph, props []byte, text string)

func (p *ooxmlParagraph) write(b *bytes.Buffer, r *ooxmlRenderer, translated string, writeText ooxmlTextWriter) {
	spans := p.spans()
	b.Write(r.content[p.node.start:p.node.startTagEnd])
	for _, node := range p.head {
		r.render(b, node)
	}
	used := make([]bool, len(spans.atoms))
	current := -1
	for _, item := range parseOOXMLTranslation(translated) {
		if !item.token {
			if current >= 0 {
				group := spans.groups[current]
				p.writeLinkedText(b, r, group.link, group.props, item.text, writeText)
			} else {
				writeText(b, p, spans.baseProps, item.text)
			}
			continue
		}
		switch item.kind {
		case ooxmlTokenOpen:
			if item.index < len(spans.groups) {
				current = item.index
			}
		case ooxmlTokenClose:
			if item.index == current {
				current = -1
			}
		case ooxmlTokenAtom:
			if item.index < len(spans.atoms) && !used[item.index] {
				used[item.index] = true
				p.writeAtom(b, r, spans.atoms[item.index].piece)
			}
		}
	}
	for i, atom := range spans.atoms {
		if !used[i] {
			p.writeAtom(b, r, atom.piece)
		}
	}
	for _, node := range p.tail {
		r.render(b, node)
	}
	b.Write(r.content[p.node.closeStart:p.node.end])
}

func (p *ooxmlParagraph) writeLinkedText(b *bytes.Buffer, r *ooxmlRenderer, link *ooxmlNode, props []byte, text string, writeText ooxmlTextWriter) {
	if link == nil || link.selfClosing || text == "" {
		writeText(b, p, props, text)
		return
	}
	b.Write(r.content[link.start:link.startTagEnd])
	writeText(b, p, props, text)
	b.Write(r.content[link.closeStart:link.end])
}

func (p *ooxmlParagraph) writeAtom(b *bytes.Buffer, r *ooxmlRenderer, piece *ooxmlPiece) {
	if piece.wrapRun {
		run := p.node.qualified("r")
		b.WriteString("<" + run + ">")
		b.Write(piece.atomProps)
	}
	for _, node := range piece.atomNodes {
		r.render(b, node)
	}
	if piece.wrapRun {
		b.WriteString("</" + p.node.qualified("r") + ">")
	}
}

// ooxmlAlternateFrame maps the Fallback copy of each paragraph in a Choice to
// that paragraph, so both copies share one entry.
type ooxmlAlternateFrame struct {
	choice []int
	cursor int
}

type ooxmlWalker struct {
	count       int
	paragraphs  []*ooxmlParagraph
	isParagraph func(*ooxmlNode) bool
	build       func(*ooxmlParagraph)
	enter       func(*ooxmlNode) func()
}

func (w *ooxmlWalker) walk(node *ooxmlNode, frame *ooxmlAlternateFrame, inChoice, inFallback bool) {
	for _, child := range node.children {
		if child.is(ooxmlNamespaceMarkup, "AlternateContent") {
			inner := &ooxmlAlternateFrame{}
			for _, branch := range child.children {
				switch {
				case branch.is(ooxmlNamespaceMarkup, "Choice"):
					w.walk(branch, inner, true, false)
				case branch.is(ooxmlNamespaceMarkup, "Fallback"):
					w.walk(branch, inner, false, true)
				}
			}
			continue
		}
		if w.isParagraph(child) {
			counted := w.count
			w.count++
			paragraph := &ooxmlParagraph{node: child, index: counted}
			switch {
			case inFallback && frame != nil && frame.cursor < len(frame.choice):
				paragraph.index = frame.choice[frame.cursor]
				paragraph.isFallback = true
				frame.cursor++
			case inChoice && frame != nil:
				frame.choice = append(frame.choice, counted)
			}
			w.build(paragraph)
			w.paragraphs = append(w.paragraphs, paragraph)
			w.walk(child, frame, inChoice, inFallback)
			continue
		}
		leave := func() {}
		if w.enter != nil {
			leave = w.enter(child)
		}
		w.walk(child, frame, inChoice, inFallback)
		leave()
	}
}

// OOXMLEntry is one translatable paragraph of an Office package.
type OOXMLEntry struct {
	Key     string `json:"key"`
	Text    string `json:"text"`
	Context string `json:"context,omitempty"`
	// InlineTags names what each placeholder in Text stands for; see inlineTags.
	InlineTags map[string]string `json:"inlineTags,omitempty"`
}

func ooxmlEntryKey(partName string, index int) string {
	return partName + ooxmlKeySeparator + strconv.Itoa(index)
}

func ooxmlPartEntries(partName string, paragraphs []*ooxmlParagraph) []OOXMLEntry {
	entries := make([]OOXMLEntry, 0, len(paragraphs))
	for _, paragraph := range paragraphs {
		if paragraph.isFallback {
			continue
		}
		spans := paragraph.spans()
		text := spans.segment()
		if !ooxmlHasLetter(text) {
			continue
		}
		context := paragraph.context
		if strings.Contains(text, ooxmlTokenMarker) {
			context = strings.TrimSpace(context + "\n" + ooxmlPreservePlaceholdersLine)
		}
		entries = append(entries, OOXMLEntry{
			Key:        ooxmlEntryKey(partName, paragraph.index),
			Text:       text,
			Context:    context,
			InlineTags: spans.inlineTags(),
		})
	}
	return entries
}

func ooxmlHasLetter(text string) bool {
	for _, r := range ooxmlTokenPattern.ReplaceAllString(text, "") {
		if unicode.IsLetter(r) {
			return true
		}
	}
	return false
}

// marshalOOXMLPart regenerates the paragraphs and alternative texts of one part that have a
// translation different from their source text. It returns nil when nothing
// changes, so callers can copy the part unchanged.
func marshalOOXMLPart(content []byte, root *ooxmlNode, paragraphs []*ooxmlParagraph, partName string, values map[string]string, writeText ooxmlTextWriter) []byte {
	renderer := newOOXMLRenderer(content, root)
	changed := applyOOXMLAltTexts(renderer, root, partName, values)
	for _, paragraph := range paragraphs {
		value, ok := values[ooxmlEntryKey(partName, paragraph.index)]
		if !ok || value == "" {
			continue
		}
		source := paragraph.spans().segment()
		// Placeholders are compared as they are: normalizing drops their delimiters.
		if !ooxmlHasLetter(source) || value == source || normalizeOOXMLText(value) == source {
			continue
		}
		paragraph := paragraph
		renderer.replace(paragraph.node, func(b *bytes.Buffer) {
			paragraph.write(b, renderer, value, writeText)
		})
		changed = true
	}
	if !changed {
		return nil
	}
	var out bytes.Buffer
	out.Grow(len(content) + len(content)/8)
	renderer.render(&out, root)
	return out.Bytes()
}

func ooxmlEntriesToMaps(entries []OOXMLEntry) (map[string]string, map[string]string) {
	values := make(map[string]string, len(entries))
	var entryContext map[string]string
	for _, entry := range entries {
		values[entry.Key] = entry.Text
		if entry.Context != "" {
			if entryContext == nil {
				entryContext = map[string]string{}
			}
			entryContext[entry.Key] = entry.Context
		}
	}
	return values, entryContext
}

func ooxmlIngestEntries(entries []OOXMLEntry) map[string]IngestEntry {
	out := make(map[string]IngestEntry, len(entries))
	for index, entry := range entries {
		out[entry.Key] = IngestEntry{Text: entry.Text, Context: entry.Context, InlineTags: entry.InlineTags, Position: index + 1}
	}
	return out
}

// OOXMLPlaceholderTokens returns the sorted Office placeholders in s.
func OOXMLPlaceholderTokens(s string) []string {
	if !strings.Contains(s, ooxmlTokenMarker) {
		return nil
	}
	matches := ooxmlTokenPattern.FindAllString(s, -1)
	slices.Sort(matches)
	return matches
}

// ValidateOOXMLPlaceholders returns an error when translated does not keep
// exactly the source's Office placeholders.
func ValidateOOXMLPlaceholders(source, translated string) error {
	src := OOXMLPlaceholderTokens(source)
	tgt := OOXMLPlaceholderTokens(translated)
	if slices.Equal(src, tgt) {
		return nil
	}
	return fmt.Errorf("office placeholder mismatch: expected %d token(s), got %d (source tokens %v vs candidate %v)", len(src), len(tgt), src, tgt)
}
