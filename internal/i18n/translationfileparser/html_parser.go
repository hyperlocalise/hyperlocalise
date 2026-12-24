package translationfileparser

// HTML file parser: extracts translatable text from open/close tag content.
// Each block-level sentence is one segment keyed by its block path (html.p,
// html.body.p.2). Inline tags inside it (<b>, <a>, <span>, …) become
// placeholders that marshal restores. The head <title> and the content of
// translatable <meta> tags are segments too (html.head.title,
// html.head.meta.description, html.head.meta.email-subject). Whitespace around a
// sentence stays in the page, so a segment is its text alone.
//
// Marshal also reads the earlier layouts: html.<hash> keys (CLI 1.13.3) and
// split path keys where each inline tag started a segment (CLI 1.13.4–1.15.x).

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/net/html"
)

// HTMLParser parses HTML files into translatable string segments.
type HTMLParser struct{}

func (p HTMLParser) Parse(content []byte) (map[string]string, error) {
	_, entries, err := parseHTMLDocument(content)
	return entries, err
}

// htmlPart is a segment of an HTML document: either a non-translatable literal
// or a translatable text node. Residual raw markup in a text node is placeholdered.
type htmlPart struct {
	literal      string
	key          string
	source       string            // translatable text with inline-tag placeholders
	placeholders map[string]string // placeholder token → original tag bytes
	// isVoidAttr is true when this part is a void-element translatable attribute (e.g. img alt).
	// render() writes: voidTagPrefix + html.EscapeString(translated) + voidTagSuffix.
	isVoidAttr    bool
	voidTagPrefix string
	voidTagSuffix string
	// BOLT OPTIMIZATION: precompute raw HTML syntax count to avoid redundant scans.
	sourceSyntaxCount int
	// legacySource is the segment with its surrounding whitespace, as CLI 1.13.3
	// hashed it. Empty when it equals source.
	legacySource string
	// original is the segment as the page has it, before whitespace inside it was
	// collapsed. Empty when it equals source. Render writes it when the
	// translation is the source itself or falls back.
	original string
	// attrs are translatable attributes (title, alt, aria-label, …) of the tags in
	// this part: in its literal, or in the tag behind one of its placeholders.
	attrs []htmlAttrSlot
}

// htmlAttrSlot is a translatable attribute value inside a tag.
type htmlAttrSlot struct {
	key    string
	source string // the decoded value
	// token is the placeholder whose tag holds the attribute; empty when the
	// attribute is in the part's literal.
	token      string
	start, end int // the value's span in that tag or literal, quotes excluded
	quoted     bool
}

// pageSource is the segment as the page has it.
func (p htmlPart) pageSource() string {
	if p.original != "" {
		return p.original
	}
	return p.source
}

// hashSource is the text CLI 1.13.3 hashed into html.<hash> keys.
func (p htmlPart) hashSource() string {
	if p.legacySource != "" {
		return p.legacySource
	}
	return p.source
}

type htmlDocument struct {
	parts []htmlPart
	// BOLT OPTIMIZATION: store original template length to hint strings.Builder capacity.
	templateLen int
}

// keyOrder lists the document's keys in reading order: a part's attributes outside its text,
// then its text, then the attributes of tags inside the text.
func (d htmlDocument) keyOrder() []string {
	keys := make([]string, 0, len(d.parts))
	for _, part := range d.parts {
		for _, slot := range part.attrs {
			if slot.token == "" {
				keys = append(keys, slot.key)
			}
		}
		if part.key != "" {
			keys = append(keys, part.key)
		}
		for _, slot := range part.attrs {
			if slot.token != "" {
				keys = append(keys, slot.key)
			}
		}
	}
	return keys
}

// HTMLRenderDiagnostics records keys that fell back to source text during render.
type HTMLRenderDiagnostics struct {
	SourceFallbackKeys []string
}

// htmlBlockElements flush the accumulated inline buffer when their start or end
// tag is encountered in fold-inline mode (native HTML and Liquid).
var htmlBlockElements = map[string]bool{
	"address": true, "article": true, "aside": true, "blockquote": true,
	"caption": true, "dd": true, "details": true, "dialog": true,
	"div": true, "dl": true, "dt": true, "fieldset": true,
	"figcaption": true, "figure": true, "footer": true, "form": true,
	"h1": true, "h2": true, "h3": true, "h4": true, "h5": true, "h6": true,
	"header": true, "hgroup": true, "li": true, "main": true,
	"nav": true, "ol": true, "p": true, "section": true,
	"summary": true, "table": true, "tbody": true, "td": true, "tfoot": true,
	"th": true, "thead": true, "tr": true, "ul": true,
	"label": true, "button": true, "legend": true, "option": true,
}

// htmlSkipElements cause all content until the matching close tag to be emitted
// verbatim without any translation extraction. Native HTML still reads <title>
// and <meta name="description"> directly inside head.
var htmlSkipElements = map[string]bool{
	"head": true, "script": true, "style": true, "pre": true,
}

// htmlTagPattern matches a complete HTML tag, including attribute values that
// may themselves contain '>'. It skips over double- and single-quoted strings
// before consuming any bare character that is not '>'.
//
// Assumption: attribute values are always quoted. Unquoted attribute values
// containing '>' (invalid HTML) are not handled and will cause the regex to
// split the tag at the first bare '>'. In practice this is not a problem
// because only tokens that golang.org/x/net/html successfully tokenized as
// tag tokens reach protectHTMLInlineSyntax; those tokens are syntactically
// complete (begin with '<', end with '>') even though z.Raw() returns the
// original unmodified bytes.
//
// A tag starts with a letter, '/', '!' or '?' after '<', as the tokenizer reads
// it: in "a < b and c > d" or "fees <0.02%" the '<' is text, not a tag.
var htmlTagPattern = regexp.MustCompile(`<[A-Za-z/!?](?:[^>"']*(?:"[^"]*"|'[^']*'))*[^>]*>`)

// IntroducesRawHTMLSyntax reports whether translated contains more raw
// tag-shaped syntax starts than the precomputed sourceCount. It catches
// incomplete tag openers that complete-tag regexes intentionally cannot see.
func IntroducesRawHTMLSyntax(sourceCount int, translated string) bool {
	return rawHTMLSyntaxStartCount(translated) > sourceCount
}

func RawHTMLSyntaxStartCount(s string) int {
	return rawHTMLSyntaxStartCount(s)
}

// isHTMLTranslatableText reports whether decoded text has a letter or digit.
// Named entities such as &nbsp; and &amp; stay literals: they have nothing to
// translate, and sending them to MT fails the whole target.
func isHTMLTranslatableText(s string) bool {
	decoded := html.UnescapeString(s)
	if decoded == "" || isAllHTMLWhitespace(decoded) {
		return false
	}
	return isTranslatableChunk(decoded)
}

func isAllHTMLWhitespace(s string) bool {
	for i := 0; i < len(s); {
		if s[i] < 0x80 {
			if s[i] != ' ' && s[i] != '\t' && s[i] != '\n' && s[i] != '\r' && s[i] != '\f' {
				return false
			}
			i++
			continue
		}
		r, size := utf8.DecodeRuneInString(s[i:])
		if !unicode.IsSpace(r) {
			return false
		}
		i += size
	}
	return true
}

func rawHTMLSyntaxStartCount(s string) int {
	count := 0
	for i := 0; i < len(s); {
		idx := strings.IndexByte(s[i:], '<')
		if idx < 0 {
			break
		}
		i += idx
		if i+1 >= len(s) {
			break
		}

		next := s[i+1]
		switch {
		case next == '>':
			count++
		case next == '/' || next == '!' || next == '?':
			count++
		case (next >= 'A' && next <= 'Z') || (next >= 'a' && next <= 'z'):
			count++
		}
		i++
	}
	return count
}

// htmlStructuralElements are container tags that are always emitted as
// literals rather than buffered as inline content in fold-inline mode.
var htmlStructuralElements = map[string]bool{
	"html": true, "body": true, "template": true, "colgroup": true,
}

// htmlVoidElements never enter the tag-path stack. Their markup stays literal.
var htmlVoidElements = map[string]bool{
	"area": true, "base": true, "br": true, "col": true, "embed": true,
	"hr": true, "img": true, "input": true, "link": true, "meta": true,
	"param": true, "source": true, "track": true, "wbr": true,
}

func htmlPushesPathWithSkip(tag string, skip map[string]bool) bool {
	return !skip[tag] && !htmlVoidElements[tag]
}

// htmlVoidTranslatableAttrs maps void element names to their translatable
// attribute name. Add entries here to support additional void elements.
var htmlVoidTranslatableAttrs = map[string]string{
	"img": "alt",
}

// splitVoidAttrTagPats caches the compiled regexes for each attr name in
// htmlVoidTranslatableAttrs so they are not recompiled on every token.
var splitVoidAttrTagPats map[string][2]*regexp.Regexp

func init() {
	attrs := []string{"content"} // <meta name="description" content="...">
	for _, attr := range htmlVoidTranslatableAttrs {
		attrs = append(attrs, attr)
	}
	splitVoidAttrTagPats = make(map[string][2]*regexp.Regexp, len(attrs))
	for _, attr := range attrs {
		a := regexp.QuoteMeta(attr)
		splitVoidAttrTagPats[attr] = [2]*regexp.Regexp{
			regexp.MustCompile(`(?i)[\s]` + a + `\s*=\s*"([^"]*)"`),
			regexp.MustCompile(`(?i)[\s]` + a + `\s*=\s*'([^']*)'`),
		}
	}
}

// splitVoidAttrTag splits raw around attrName's quoted value.
// prefix ends just after the opening quote; suffix starts at the closing quote.
// Returns ok=false when no quoted attribute with that name is present.
// Go's RE2 engine does not support backreferences, so double- and single-quoted
// forms are tried separately.
func splitVoidAttrTag(raw, attrName string) (prefix, rawVal, suffix string, ok bool) {
	for _, pat := range splitVoidAttrTagPats[attrName] {
		loc := pat.FindStringSubmatchIndex(raw)
		if loc != nil {
			// loc[2:4] = group 1 (value span, inside the quotes).
			return raw[:loc[2]], raw[loc[2]:loc[3]], raw[loc[3]:], true
		}
	}
	return "", "", "", false
}

// htmlParseOptions selects how inline markup and the document head are read.
type htmlParseOptions struct {
	// foldInline buffers inline tags into the surrounding block's text as
	// placeholders. Off, every inline tag starts a new segment (legacy split keys).
	foldInline bool
	// sentences is native HTML: fold inline tags, treat x-* custom elements as
	// blocks, and extract <title> and translatable <meta> tags from head.
	sentences bool
	skip      map[string]bool
	skipAttrs map[string]bool
	// metaNames are the <meta name|property> values whose content is a segment,
	// as htmlMetaKeyName normalizes them. Nil means htmlHeadMetaNames.
	metaNames map[string]bool
}

func htmlSkipAttrSet(extra []string) map[string]bool {
	if len(extra) == 0 {
		return nil
	}
	attrs := make(map[string]bool, len(extra))
	for _, raw := range extra {
		name := strings.ToLower(strings.TrimSpace(raw))
		if name != "" {
			attrs[name] = true
		}
	}
	if len(attrs) == 0 {
		return nil
	}
	return attrs
}

// trimsSurroundingSpace reports whether whitespace around a segment stays in the
// page. Native HTML layouts trim it; the fold-inline layout keeps it, because
// Liquid keys and CLI 1.13.3 html.<hash> keys hash the untrimmed text.
func (o htmlParseOptions) trimsSurroundingSpace() bool {
	return o.sentences || !o.foldInline
}

// parseHTMLDocument reads native HTML: one segment per block-level sentence,
// with inline tags as placeholders, plus the head title and meta description.
func parseHTMLDocument(content []byte) (htmlDocument, map[string]string, error) {
	return parseHTMLDocumentWithOptions(content, htmlParseOptions{foldInline: true, sentences: true})
}

// parseHTMLDocumentFoldingInline folds inline tags without head extraction.
// Liquid uses it, and CLI 1.13.3 hashed these segments (legacy html.<hash> keys).
func parseHTMLDocumentFoldingInline(content []byte) (htmlDocument, map[string]string, error) {
	return parseHTMLDocumentWithOptions(content, htmlParseOptions{foldInline: true})
}

// parseHTMLDocumentSplittingInline is the CLI 1.13.4–1.15.x layout: every inline
// tag starts a new segment (html.p, html.p.strong, html.p.2). Marshal still reads
// it so translations stored under those keys keep rendering.
func parseHTMLDocumentSplittingInline(content []byte) (htmlDocument, map[string]string, error) {
	return parseHTMLDocumentWithOptions(content, htmlParseOptions{})
}

func parseHTMLIngestEntries(content []byte, opts HTMLImportOptions) (map[string]IngestEntry, error) {
	doc, values, err := parseHTMLDocumentWithOptions(content, htmlParseOptions{
		foldInline: true,
		sentences:  true,
		skip:       htmlSkipElementSet(opts.ExcludedElements),
		skipAttrs:  htmlSkipAttrSet(opts.ExcludedAttributes),
		metaNames:  htmlMetaNameSet(opts.MetaNames),
	})
	if err != nil {
		return nil, err
	}
	entries := applyContentSubfiltersByKey(IngestEntriesFromStringMap(values), false, opts.ICUSubfilter)
	if entries == nil {
		return entries, nil
	}
	return applyPositionsByKeyOrder(entries, doc.keyOrder()), nil
}

// htmlHeadMetaNames lists the <meta name="..."> (or property="...") values whose
// content is translated by default, as htmlMetaKeyName normalizes them. Email
// builders put the subject line in <meta name="email subject">.
var htmlHeadMetaNames = map[string]bool{
	"description":         true,
	"email-subject":       true,
	"subject":             true,
	"og:title":            true,
	"og:description":      true,
	"twitter:title":       true,
	"twitter:description": true,
}

// htmlMetaKeyName is the key segment for a <meta> name: lowercase, with runs of
// whitespace as one hyphen, so name="Email Subject" reads html.head.meta.email-subject.
func htmlMetaKeyName(name string) string {
	return strings.Join(strings.Fields(strings.ToLower(name)), "-")
}

// htmlMetaNameSet is htmlHeadMetaNames plus extra names from import settings.
func htmlMetaNameSet(extra []string) map[string]bool {
	if len(extra) == 0 {
		return nil
	}
	names := make(map[string]bool, len(htmlHeadMetaNames)+len(extra))
	for name := range htmlHeadMetaNames {
		names[name] = true
	}
	for _, raw := range extra {
		if name := htmlMetaKeyName(raw); name != "" {
			names[name] = true
		}
	}
	return names
}

var htmlMetaValueKey = regexp.MustCompile(`^html\.head\.meta\.(.+?)(?:\.\d+)?$`)

// htmlMetaNamesForValues adds the meta names that values hold translations for,
// so marshal writes a meta an import setting made translatable.
func htmlMetaNamesForValues(values map[string]string) map[string]bool {
	var extra []string
	for key := range values {
		if match := htmlMetaValueKey.FindStringSubmatch(key); match != nil && !htmlHeadMetaNames[match[1]] {
			extra = append(extra, match[1])
		}
	}
	return htmlMetaNameSet(extra)
}

// htmlLayoutRun is whitespace (as unicode.IsSpace reads it) and the invisible
// entities email preheaders pad with (&nbsp;&zwnj;…). Around a segment it is
// layout, not text. Keep in step with html-ingest-entries.ts.
const htmlLayoutRun = `(?:[\t\n\v\f\r\x{85}\p{Z}]|&(?i:nbsp|zwnj|zwj|ensp|emsp|thinsp|shy|#0*160|#x0*a0|#0*173|#x0*ad|#0*847|#x0*34f|#0*8203|#x0*200b|#0*8204|#x0*200c|#0*8205|#x0*200d|#0*65279|#x0*feff);)+`

var (
	htmlLeadingLayout  = regexp.MustCompile(`^` + htmlLayoutRun)
	htmlTrailingLayout = regexp.MustCompile(htmlLayoutRun + `$`)
	// htmlInnerSpace is the whitespace HTML renders as one space.
	htmlInnerSpace = regexp.MustCompile(`[\t\n\f\r ]+`)
)

// splitSurroundingSpace splits s into its leading layout, the text between,
// and its trailing layout.
func splitSurroundingSpace(s string) (lead, core, trail string) {
	// A layout run starts with whitespace, a non-ASCII space or '&', and ends
	// with whitespace, a non-ASCII space or ';'. Most segments start and end
	// with a letter, so the patterns, which scan the whole string, are skipped.
	if s != "" && !htmlPlainEdgeByte(s[0], '&') {
		if loc := htmlLeadingLayout.FindStringIndex(s); loc != nil {
			lead, s = s[:loc[1]], s[loc[1]:]
		}
	}
	if s != "" && !htmlPlainEdgeByte(s[len(s)-1], ';') {
		if loc := htmlTrailingLayout.FindStringIndex(s); loc != nil {
			s, trail = s[:loc[0]], s[loc[0]:]
		}
	}
	return lead, s, trail
}

// htmlPlainEdgeByte reports whether c, at the edge of a segment, cannot be
// part of a layout run: an ASCII byte that is not whitespace and not edge
// ('&' at the start of an entity, ';' at its end).
func htmlPlainEdgeByte(c, edge byte) bool {
	return c < utf8.RuneSelf && c != edge && c != ' ' && (c < '\t' || c > '\r')
}

// trimHTMLLayout drops the layout around s.
func trimHTMLLayout(s string) string {
	_, core, _ := splitSurroundingSpace(s)
	return core
}

// collapseHTMLSpace writes each run of whitespace inside a segment as one
// space, so line breaks and indentation of the page's source are not in strings.
func collapseHTMLSpace(s string) string {
	// Same as htmlInnerSpace.ReplaceAllString(s, " "), without the pattern:
	// most segments have nothing to collapse and are returned as they are.
	changed := false
	for i := 0; i < len(s); i++ {
		if isHTMLInnerSpace(s[i]) && (s[i] != ' ' || (i+1 < len(s) && isHTMLInnerSpace(s[i+1]))) {
			changed = true
			break
		}
	}
	if !changed {
		return s
	}
	var b strings.Builder
	b.Grow(len(s))
	for i := 0; i < len(s); i++ {
		if !isHTMLInnerSpace(s[i]) {
			b.WriteByte(s[i])
			continue
		}
		b.WriteByte(' ')
		for i+1 < len(s) && isHTMLInnerSpace(s[i+1]) {
			i++
		}
	}
	return b.String()
}

// isHTMLInnerSpace is the whitespace htmlInnerSpace matches.
func isHTMLInnerSpace(c byte) bool {
	return c == ' ' || c == '\t' || c == '\n' || c == '\f' || c == '\r'
}

func parseHTMLDocumentWithOptions(content []byte, opts htmlParseOptions) (htmlDocument, map[string]string, error) {
	skip := opts.skip
	if skip == nil {
		skip = htmlSkipElements
	}
	metaNames := opts.metaNames
	if metaNames == nil {
		metaNames = htmlHeadMetaNames
	}
	trimSpace := opts.trimsSurroundingSpace()
	foldInline := opts.foldInline
	// BOLT OPTIMIZATION: Heuristic capacity hints to minimize re-allocations.
	doc := htmlDocument{
		parts:       make([]htmlPart, 0, len(content)/128),
		templateLen: len(content),
	}
	entries := make(map[string]string, len(content)/256)
	occurrences := make(map[string]int, len(content)/256)

	var z *html.Tokenizer

	skipDepth := 0
	skipRoot := ""
	inHeadTitle := false
	var stack []string
	var buffer strings.Builder

	// Plain markup between segments is gathered into one part. A part per token
	// made the parts slice, of large structs, grow and copy for every tag.
	var pendingLiteral strings.Builder
	flushLiteral := func() {
		if pendingLiteral.Len() > 0 {
			doc.parts = append(doc.parts, htmlPart{literal: pendingLiteral.String()})
			pendingLiteral.Reset()
		}
	}
	appendLiteral := func(s string) {
		pendingLiteral.WriteString(s)
	}

	// tagAttrSlots reads the translatable attributes of tag, found at offset base
	// of the string a slot points into, and keys them under the current block.
	tagAttrSlots := func(tag string, base int, token string) []htmlAttrSlot {
		if !opts.sentences {
			return nil
		}
		name, attrs := htmlTagAttrs(tag)
		var slots []htmlAttrSlot
		for _, attr := range attrs {
			if opts.skipAttrs[attr.name] || !htmlAttrTranslatable(name, attr.name, tag, attrs) {
				continue
			}
			decoded := html.UnescapeString(tag[attr.start:attr.end])
			if !isTranslatableChunk(decoded) {
				continue
			}
			key := htmlSlotKey(htmlPathFromStack(stack, name, attr.name), occurrences)
			entries[key] = decoded
			slots = append(slots, htmlAttrSlot{
				key: key, source: decoded, token: token,
				start: base + attr.start, end: base + attr.end, quoted: attr.quoted,
			})
		}
		return slots
	}

	// appendMarkup appends markup that holds no segment, with the translatable
	// attributes of its tags.
	appendMarkup := func(s string) {
		var slots []htmlAttrSlot
		if opts.sentences && strings.IndexByte(s, '<') >= 0 {
			for _, loc := range htmlTagPattern.FindAllStringIndex(s, -1) {
				slots = append(slots, tagAttrSlots(s[loc[0]:loc[1]], loc[0], "")...)
			}
		}
		if len(slots) == 0 {
			appendLiteral(s)
			return
		}
		flushLiteral()
		doc.parts = append(doc.parts, htmlPart{literal: s, attrs: slots})
	}

	pushTag := func(tag string) {
		stack = append(stack, tag)
	}

	popTag := func(tag string) {
		if len(stack) > 0 && stack[len(stack)-1] == tag {
			stack = stack[:len(stack)-1]
		}
	}

	isFoldBoundary := func(tag string) bool {
		if htmlBlockElements[tag] || htmlStructuralElements[tag] {
			return true
		}
		// Custom elements such as Customer.io <x-paragraph> are their own unit.
		return opts.sentences && strings.HasPrefix(tag, "x-")
	}

	// inHead reports whether the tokenizer sits directly inside <head>, where
	// sentence mode reads <title> and translatable <meta> tags.
	inHead := func() bool {
		return opts.sentences && skipDepth == 1 && skipRoot == "head"
	}

	appendText := func(key, placeholdered string, placeholders map[string]string) {
		var attrs []htmlAttrSlot
		if opts.sentences && len(placeholders) > 0 {
			for _, token := range htmlPlaceholderTokens(placeholdered) {
				attrs = append(attrs, tagAttrSlots(placeholders[token], 0, token)...)
			}
		}
		lead, core, trail := "", placeholdered, ""
		source := placeholdered
		if trimSpace {
			lead, core, trail = splitSurroundingSpace(placeholdered)
			source = collapseHTMLSpace(core)
		}
		if lead != "" {
			appendLiteral(lead)
		}
		part := htmlPart{
			key:               key,
			source:            source,
			placeholders:      placeholders,
			sourceSyntaxCount: rawHTMLSyntaxStartCount(source),
			attrs:             attrs,
		}
		if source != placeholdered {
			part.legacySource = placeholdered
		}
		if source != core {
			part.original = core
		}
		entries[key] = source
		flushLiteral()
		doc.parts = append(doc.parts, part)
		if trail != "" {
			appendLiteral(trail)
		}
	}

	flushBuffer := func() {
		raw := buffer.String()
		buffer.Reset()
		if raw == "" {
			return
		}
		// BOLT OPTIMIZATION: Use isAllHTMLWhitespace helper to avoid string allocation.
		if isAllHTMLWhitespace(raw) {
			appendLiteral(raw)
			return
		}
		placeholdered, placeholders, plainText, _ := protectHTMLInlineSyntax(raw)
		if !isHTMLTranslatableText(plainText) {
			appendMarkup(raw)
			return
		}
		appendText(htmlSlotKey(htmlPathFromStack(stack), occurrences), placeholdered, placeholders)
	}

	appendVoidAttr := func(key, prefix, decoded, suffix string) {
		entries[key] = decoded
		flushLiteral()
		doc.parts = append(doc.parts, htmlPart{
			key:               key,
			source:            decoded,
			isVoidAttr:        true,
			voidTagPrefix:     prefix,
			voidTagSuffix:     suffix,
			sourceSyntaxCount: rawHTMLSyntaxStartCount(decoded),
		})
	}

	handleVoidTranslatable := func(raw, tag, attrName string) {
		if opts.skipAttrs[attrName] {
			buffer.WriteString(raw)
			return
		}
		prefix, rawVal, suffix, found := splitVoidAttrTag(raw, attrName)
		decoded := html.UnescapeString(rawVal)
		if found && isTranslatableChunk(decoded) {
			flushBuffer()
			appendVoidAttr(htmlSlotKey(htmlPathFromStack(stack, tag, attrName), occurrences), prefix, decoded, suffix)
		} else {
			buffer.WriteString(raw)
		}
	}

	// handleHeadMeta extracts the content of a translatable <meta name="..."> or
	// <meta property="...">. It reports false when the tag is left as a literal.
	handleHeadMeta := func(raw string, hasAttr bool) bool {
		if !hasAttr || skip["meta"] {
			return false
		}
		name, property := "", ""
		for more := true; more; {
			var k, v []byte
			k, v, more = z.TagAttr()
			switch string(k) {
			case "name":
				name = htmlMetaKeyName(string(v))
			case "property":
				property = htmlMetaKeyName(string(v))
			}
		}
		if !metaNames[name] {
			name = property
		}
		if name == "" || !metaNames[name] {
			return false
		}
		prefix, rawVal, suffix, found := splitVoidAttrTag(raw, "content")
		decoded := html.UnescapeString(rawVal)
		if !found || !isTranslatableChunk(decoded) {
			return false
		}
		appendVoidAttr(htmlSlotKey("head.meta."+name, occurrences), prefix, decoded, suffix)
		return true
	}

	var walk func(content []byte) error
	walk = func(content []byte) error {
		z = html.NewTokenizer(bytes.NewReader(content))
		for {
			tt := z.Next()
			if tt == html.ErrorToken {
				if err := z.Err(); err != nil && !errors.Is(err, io.EOF) {
					return err
				}
				flushBuffer()
				// A tag the file never closes, such as one with a missing quote, runs to
				// the end of the file. It is no token, but a written file must keep it.
				appendLiteral(string(z.Raw()))
				return nil
			}

			// BOLT OPTIMIZATION: Use z.Raw() directly for TextToken to avoid allocations.
			// For tag tokens, we must copy z.Raw() before calling z.TagName() because
			// TagName may modify the tokenizer's internal buffer.
			rawBytes := z.Raw()

			if skipDepth > 0 {
				raw := string(rawBytes)
				switch tt {
				case html.TextToken:
					// The tokenizer reads <title> as RCDATA, so its text is one token.
					if inHeadTitle && !isAllHTMLWhitespace(raw) && isHTMLTranslatableText(raw) {
						appendText(htmlSlotKey("head.title", occurrences), raw, nil)
						continue
					}
				case html.EndTagToken:
					tn, _ := z.TagName()
					tag := string(tn)
					if tag == "title" {
						inHeadTitle = false
					}
					if skip[tag] {
						skipDepth--
					}
				case html.StartTagToken, html.SelfClosingTagToken:
					tn, hasAttr := z.TagName()
					tag := string(tn)
					if inHead() && tag == "title" && tt == html.StartTagToken && !skip["title"] {
						inHeadTitle = true
					} else if inHead() && tag == "meta" && handleHeadMeta(raw, hasAttr) {
						continue
					}
					if tt == html.StartTagToken && skip[tag] && !htmlVoidElements[tag] {
						skipDepth++
					}
				}
				appendLiteral(raw)
				continue
			}

			switch tt {
			case html.TextToken:
				buffer.Write(rawBytes)

			case html.DoctypeToken, html.CommentToken:
				flushBuffer()
				raw := string(rawBytes)
				if loc := htmlConditionalComment.FindStringSubmatchIndex(raw); tt == html.CommentToken && opts.sentences && loc != nil {
					// Outlook reads <!--[if mso]>…<![endif]--> as markup: VML buttons
					// carry their own copy. It is read under html.<block>.if, so the
					// blocks beside it keep their keys.
					appendLiteral(raw[:loc[2]])
					outerZ, outerStack := z, stack
					outerSkipDepth, outerSkipRoot := skipDepth, skipRoot
					stack = append(append(make([]string, 0, len(stack)+1), stack...), "if")
					skipDepth, skipRoot = 0, ""
					if err := walk([]byte(raw[loc[2]:loc[3]])); err != nil {
						return err
					}
					z, stack = outerZ, outerStack
					skipDepth, skipRoot = outerSkipDepth, outerSkipRoot
					appendLiteral(raw[loc[3]:])
					continue
				}
				appendLiteral(raw)

			case html.StartTagToken:
				raw := string(rawBytes)
				tn, _ := z.TagName()
				tag := string(tn)
				if skip[tag] && !htmlVoidElements[tag] {
					flushBuffer()
					skipDepth++
					skipRoot = tag
					appendLiteral(raw)
				} else if skip[tag] {
					// An excluded void element (<meta>, <img>) has no close tag to wait for.
					flushBuffer()
					appendLiteral(raw)
				} else if foldInline && isFoldBoundary(tag) {
					flushBuffer()
					appendMarkup(raw)
					pushTag(tag)
				} else if attrName, isVoid := htmlVoidTranslatableAttrs[tag]; isVoid && !opts.sentences {
					handleVoidTranslatable(raw, tag, attrName)
				} else if foldInline {
					buffer.WriteString(raw)
				} else {
					flushBuffer()
					appendLiteral(raw)
					if htmlPushesPathWithSkip(tag, skip) {
						pushTag(tag)
					}
				}

			case html.EndTagToken:
				raw := string(rawBytes)
				tn, _ := z.TagName()
				tag := string(tn)
				if foldInline && !isFoldBoundary(tag) {
					buffer.WriteString(raw)
				} else {
					flushBuffer()
					popTag(tag)
					appendLiteral(raw)
				}

			case html.SelfClosingTagToken:
				raw := string(rawBytes)
				tn, _ := z.TagName()
				tag := string(tn)
				if skip[tag] {
					flushBuffer()
					appendLiteral(raw)
				} else if foldInline && isFoldBoundary(tag) {
					flushBuffer()
					appendMarkup(raw)
				} else if attrName, isVoid := htmlVoidTranslatableAttrs[tag]; isVoid && !opts.sentences {
					handleVoidTranslatable(raw, tag, attrName)
				} else if foldInline {
					buffer.WriteString(raw)
				} else {
					flushBuffer()
					appendLiteral(raw)
				}
			}
		}
	}
	err := walk(content)
	flushLiteral()
	if err != nil {
		return doc, entries, err
	}
	return doc, entries, nil
}

// htmlConditionalComment is an Outlook conditional comment whose content is
// markup; group 1 is that content.
var htmlConditionalComment = regexp.MustCompile(`(?is)^<!--\[if [^\]]*\]>(.*)<!\[endif\]\s*-->$`)

// htmlTagAttr is an attribute of a start tag: its name and value span.
type htmlTagAttr struct {
	name       string
	start, end int
	quoted     bool
}

func isHTMLSpaceByte(c byte) bool {
	return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f'
}

// htmlTagAttrs reads the name and the valued attributes of a start tag. It
// returns no name for end tags, comments and anything else.
func htmlTagAttrs(tag string) (string, []htmlTagAttr) {
	if len(tag) < 3 || tag[0] != '<' || !isASCIILetter(tag[1]) {
		return "", nil
	}
	i := 1
	for i < len(tag) && !isHTMLSpaceByte(tag[i]) && tag[i] != '/' && tag[i] != '>' {
		i++
	}
	name := strings.ToLower(tag[1:i])
	var attrs []htmlTagAttr
	for i < len(tag) {
		for i < len(tag) && (isHTMLSpaceByte(tag[i]) || tag[i] == '/') {
			i++
		}
		if i >= len(tag) || tag[i] == '>' {
			break
		}
		nameStart := i
		for i < len(tag) && !isHTMLSpaceByte(tag[i]) && tag[i] != '=' && tag[i] != '>' && tag[i] != '/' {
			i++
		}
		attrName := strings.ToLower(tag[nameStart:i])
		for i < len(tag) && isHTMLSpaceByte(tag[i]) {
			i++
		}
		if i >= len(tag) || tag[i] != '=' {
			if i == nameStart {
				i++
			}
			continue
		}
		i++
		for i < len(tag) && isHTMLSpaceByte(tag[i]) {
			i++
		}
		if i < len(tag) && (tag[i] == '"' || tag[i] == '\'') {
			end := strings.IndexByte(tag[i+1:], tag[i])
			if end < 0 {
				break
			}
			attrs = append(attrs, htmlTagAttr{name: attrName, start: i + 1, end: i + 1 + end, quoted: true})
			i += end + 2
			continue
		}
		valueStart := i
		for i < len(tag) && !isHTMLSpaceByte(tag[i]) && tag[i] != '>' {
			i++
		}
		attrs = append(attrs, htmlTagAttr{name: attrName, start: valueStart, end: i})
	}
	return name, attrs
}

func isASCIILetter(c byte) bool {
	return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')
}

// htmlAttrTranslatable reports whether attr of tag holds copy, as translation tools read
// HTML: title and aria-label anywhere, alt, placeholder, and the
// label of a button input.
func htmlAttrTranslatable(tagName, attr, tag string, attrs []htmlTagAttr) bool {
	switch attr {
	case "title", "aria-label", "alt", "placeholder":
		return tagName != "meta"
	case "value":
		if tagName != "input" {
			return false
		}
		for _, other := range attrs {
			if other.name == "type" {
				switch strings.ToLower(strings.TrimSpace(tag[other.start:other.end])) {
				case "button", "submit", "reset":
					return true
				}
			}
		}
	}
	return false
}

// applyHTMLAttrs writes the translations of slots into s.
func applyHTMLAttrs(s string, slots []htmlAttrSlot, values map[string]string, diags *HTMLRenderDiagnostics) string {
	var b strings.Builder
	pos := 0
	for _, slot := range slots {
		translated, ok := values[slot.key]
		// An attribute has no placeholders: a sentinel byte in its value would be written as is.
		if ok && !htmlPlaceholdersRenderable(nil, translated) {
			ok = false
		}
		if !ok {
			diags.SourceFallbackKeys = append(diags.SourceFallbackKeys, slot.key)
		}
		if !ok || translated == slot.source {
			continue
		}
		b.WriteString(s[pos:slot.start])
		if slot.quoted {
			b.WriteString(html.EscapeString(translated))
		} else {
			b.WriteString(`"` + html.EscapeString(translated) + `"`)
		}
		pos = slot.end
	}
	if pos == 0 {
		return s
	}
	b.WriteString(s[pos:])
	return b.String()
}

// translatedPlaceholders is placeholders with the attribute translations of
// part written into their tags.
func (p htmlPart) translatedPlaceholders(values map[string]string, diags *HTMLRenderDiagnostics) map[string]string {
	if len(p.attrs) == 0 {
		return p.placeholders
	}
	out := make(map[string]string, len(p.placeholders))
	for token, literal := range p.placeholders {
		out[token] = literal
	}
	for i := 0; i < len(p.attrs); {
		j := i
		for j < len(p.attrs) && p.attrs[j].token == p.attrs[i].token {
			j++
		}
		token := p.attrs[i].token
		out[token] = applyHTMLAttrs(p.placeholders[token], p.attrs[i:j], values, diags)
		i = j
	}
	return out
}

// protectHTMLInlineSyntax replaces every HTML tag in segment with a sentinel
// placeholder. Returns the placeholdered string, the placeholder map, the plain
// text (tags removed), and a malformed flag (always false; reserved for future use).
func protectHTMLInlineSyntax(segment string) (string, map[string]string, string, bool) {
	var rendered strings.Builder
	var plain strings.Builder
	placeholders := map[string]string{}
	placeholderCount := 0

	appendPlaceholder := func(literal string) string {
		// BOLT OPTIMIZATION: Reduce allocations by using a stack buffer for hashing
		// and manual hex encoding to avoid hex.EncodeToString and strings.ToUpper.
		var buf [128]byte
		hInput := strconv.AppendInt(buf[:0], int64(placeholderCount), 10)
		hInput = append(hInput, ':')
		hInput = append(hInput, literal...)
		sum := sha256.Sum256(hInput)

		var sb strings.Builder
		sb.Grow(32)
		sb.WriteString("\x1eHLHTPH_")
		for i := 0; i < 6; i++ {
			b := sum[i]
			sb.WriteByte(hexDigits[b>>4])
			sb.WriteByte(hexDigits[b&0x0f])
		}
		sb.WriteByte('_')
		sb.WriteString(strconv.Itoa(placeholderCount))
		sb.WriteByte('\x1f')
		ph := sb.String()

		placeholderCount++
		placeholders[ph] = literal
		return ph
	}

	pos := 0
	for _, match := range htmlTagPattern.FindAllStringIndex(segment, -1) {
		text := segment[pos:match[0]]
		rendered.WriteString(text)
		plain.WriteString(text)
		rendered.WriteString(appendPlaceholder(segment[match[0]:match[1]]))
		pos = match[1]
	}
	tail := segment[pos:]
	rendered.WriteString(tail)
	plain.WriteString(tail)

	return rendered.String(), placeholders, plain.String(), false
}

// htmlPathFromStack builds a dotted tag path for CAT keys, omitting a leading
// html element so keys read html.body.p rather than html.html.body.p.
func htmlPathFromStack(stack []string, extra ...string) string {
	tags := stack
	if len(tags) > 0 && tags[0] == "html" {
		tags = tags[1:]
	}
	if len(extra) > 0 {
		copied := make([]string, 0, len(tags)+len(extra))
		copied = append(copied, tags...)
		copied = append(copied, extra...)
		tags = copied
	}
	if len(tags) == 0 {
		return "text"
	}
	return strings.Join(tags, ".")
}

// htmlSlotKey assigns html.<path>, then html.<path>.2, html.<path>.3, …
// Suffix numbering mirrors markdownSlotKey: the first occurrence has no suffix.
func htmlSlotKey(path string, occurrences map[string]int) string {
	if path == "" {
		path = "text"
	}
	count := occurrences[path]
	occurrences[path] = count + 1
	if count == 0 {
		return "html." + path
	}
	return "html." + path + "." + strconv.Itoa(count+1)
}

// expandHTMLPlaceholders replaces sentinel tokens in rendered with their original
// tag bytes.
func expandHTMLPlaceholders(rendered string, placeholders map[string]string) string {
	if len(placeholders) == 0 {
		return rendered
	}
	// BOLT OPTIMIZATION: Fast-path for single placeholder to avoid Replacer overhead (~10x faster).
	if len(placeholders) == 1 {
		for ph, original := range placeholders {
			return strings.ReplaceAll(rendered, ph, original)
		}
	}

	// BOLT OPTIMIZATION: Use strings.Replacer for single-pass replacement of all placeholders.
	// Sentinel tokens (\x1eHLHTPH_..._\x1f) have fixed length and do not collide,
	// and strings.Replacer internally handles overlapping matches by preferring
	// the longest match at any position, so sorting keys by length is unnecessary.
	oldnew := make([]string, 0, len(placeholders)*2)
	for ph, original := range placeholders {
		oldnew = append(oldnew, ph, original)
	}
	return strings.NewReplacer(oldnew...).Replace(rendered)
}

var hashedHTMLValueKey = regexp.MustCompile(`^html\.[0-9a-f]{16}(?:\.\d+)?(?:#srx\.\d+)?$`)

func htmlValuesUsePathKeys(values map[string]string) bool {
	for key := range values {
		if strings.HasPrefix(key, "html.") && !hashedHTMLValueKey.MatchString(key) {
			return true
		}
	}
	return false
}

var htmlPlaceholderToken = regexp.MustCompile("\x1eHLHTPH_[0-9A-F]{12}_\\d+\x1f")

// htmlPlaceholderPrefix starts every inline-tag placeholder token.
const htmlPlaceholderPrefix = "\x1eHLHTPH_"

// htmlPlaceholderTokenLen is the length of the token at s[i:] matching
// htmlPlaceholderToken, or 0. It does by hand what the pattern does, because
// the pattern ran for every segment on both the read and the write path.
func htmlPlaceholderTokenLen(s string, i int) int {
	if !strings.HasPrefix(s[i:], htmlPlaceholderPrefix) {
		return 0
	}
	j := i + len(htmlPlaceholderPrefix)
	if len(s) < j+12 {
		return 0
	}
	for k := j; k < j+12; k++ {
		if c := s[k]; (c < '0' || c > '9') && (c < 'A' || c > 'F') {
			return 0
		}
	}
	j += 12
	if j >= len(s) || s[j] != '_' {
		return 0
	}
	j++
	digits := j
	for j < len(s) && s[j] >= '0' && s[j] <= '9' {
		j++
	}
	if j == digits || j >= len(s) || s[j] != '\x1f' {
		return 0
	}
	return j + 1 - i
}

// eachHTMLPlaceholderToken calls fn with the start and end of every
// placeholder token in s, leftmost first and not overlapping, as
// htmlPlaceholderToken.FindAllStringIndex would.
func eachHTMLPlaceholderToken(s string, fn func(start, end int)) {
	for i := 0; i < len(s); {
		at := strings.IndexByte(s[i:], '\x1e')
		if at < 0 {
			return
		}
		i += at
		if n := htmlPlaceholderTokenLen(s, i); n > 0 {
			fn(i, i+n)
			i += n
			continue
		}
		i++
	}
}

// htmlPlaceholderTokens lists the placeholder tokens in s, in order.
func htmlPlaceholderTokens(s string) []string {
	var tokens []string
	eachHTMLPlaceholderToken(s, func(start, end int) {
		tokens = append(tokens, s[start:end])
	})
	return tokens
}

// replaceHTMLPlaceholderTokens replaces every placeholder token in s with
// what replace returns for it.
func replaceHTMLPlaceholderTokens(s string, replace func(token string) string) string {
	if strings.IndexByte(s, '\x1e') < 0 {
		return s
	}
	var b strings.Builder
	last := 0
	eachHTMLPlaceholderToken(s, func(start, end int) {
		b.WriteString(s[last:start])
		b.WriteString(replace(s[start:end]))
		last = end
	})
	if last == 0 {
		return s
	}
	b.WriteString(s[last:])
	return b.String()
}

// htmlLayoutForValues picks the layout the stored values were written for.
// Sentence keys and split keys share names (html.p is a whole sentence in one
// and its first text node in the other), so it counts the values each layout
// can render: the key exists and the value carries exactly that part's
// placeholders. Sentence layout wins ties. Hashed keys alone render through the
// sentence layout, whose body segments are the ones CLI 1.13.3 hashed.
func htmlLayoutForValues(template []byte, values map[string]string) htmlParseOptions {
	layout, _ := htmlDocumentForValues(template, values, HTMLImportOptions{})
	return layout
}

// htmlDocumentForValues picks the layout the stored values were written for, as
// htmlLayoutForValues does, and returns the template read in that layout, with
// the meta names the values ask for. Picking the layout already reads the
// template; that reading is reused when it is the one wanted.
func htmlDocumentForValues(template []byte, values map[string]string, importOpts HTMLImportOptions) (htmlParseOptions, htmlDocument) {
	skip := htmlSkipElementSet(importOpts.ExcludedElements)
	skipAttrs := htmlSkipAttrSet(importOpts.ExcludedAttributes)
	metaNames := htmlMetaNamesForValues(values)
	if len(importOpts.MetaNames) > 0 {
		merged := htmlMetaNameSet(importOpts.MetaNames)
		for name := range metaNames {
			merged[name] = true
		}
		metaNames = merged
	}
	sentences := htmlParseOptions{foldInline: true, sentences: true, skip: skip, skipAttrs: skipAttrs}
	if !htmlValuesUsePathKeys(values) {
		sentences.metaNames = metaNames
		doc, _, _ := parseHTMLDocumentWithOptions(template, sentences)
		return sentences, doc
	}
	sentenceDoc, _, _ := parseHTMLDocumentWithOptions(template, sentences)
	splitOpts := htmlParseOptions{skip: skip, skipAttrs: skipAttrs}
	splitDoc, _, _ := parseHTMLDocumentWithOptions(template, splitOpts)
	layout, doc := sentences, sentenceDoc
	if htmlValuesFit(splitDoc, values) > htmlValuesFit(sentenceDoc, values) {
		layout, doc = splitOpts, splitDoc
	}
	if metaNames != nil {
		layout.metaNames = metaNames
		doc, _, _ = parseHTMLDocumentWithOptions(template, layout)
	}
	return layout, doc
}

func htmlValuesFit(doc htmlDocument, values map[string]string) int {
	fit := 0
	for _, part := range doc.parts {
		if part.key == "" {
			continue
		}
		value, ok := values[part.key]
		if ok && htmlPlaceholdersMatch(part.placeholders, value) {
			fit++
		}
	}
	// The split layout keys attributes as parts of their own; the sentence layout keeps them on
	// their sentence. Count them in both, or a map of attribute values reads as split layout.
	for _, part := range doc.parts {
		for _, slot := range part.attrs {
			if _, ok := values[slot.key]; ok {
				fit++
			}
		}
	}
	return fit
}

func htmlPlaceholdersMatch(placeholders map[string]string, value string) bool {
	tokens := htmlPlaceholderTokens(value)
	seen := make(map[string]bool, len(tokens))
	for _, token := range tokens {
		if _, ok := placeholders[token]; !ok {
			return false
		}
		seen[token] = true
	}
	return len(seen) == len(placeholders)
}

// htmlPlaceholdersRenderable reports whether translated keeps every one of
// placeholders and carries no other placeholder or stray sentinel byte. The
// renderer writes the source for a translation that fails this, so segment
// validation rejects the same translations through
// ValidateHTMLInternalPlaceholders: a segment that passes always renders.
func htmlPlaceholdersRenderable(placeholders map[string]string, translated string) bool {
	if !strings.ContainsAny(translated, "\x1e\x1f") {
		return len(placeholders) == 0
	}
	for ph := range placeholders {
		if !strings.Contains(translated, ph) {
			return false
		}
	}
	rest := replaceHTMLPlaceholderTokens(translated, func(token string) string {
		if _, ok := placeholders[token]; ok {
			return ""
		}
		return token
	})
	return !strings.ContainsAny(rest, "\x1e\x1f")
}

// ValidateHTMLInternalPlaceholders reports an error when translated drops one
// of source's inline-tag placeholders or adds one it does not have. The HTML
// renderer writes the source in place of such a translation.
func ValidateHTMLInternalPlaceholders(source, translated string) error {
	tokens := htmlPlaceholderTokens(source)
	placeholders := make(map[string]string, len(tokens))
	for _, token := range tokens {
		placeholders[token] = ""
	}
	if htmlPlaceholdersRenderable(placeholders, translated) {
		return nil
	}
	return fmt.Errorf(
		"html inline tag placeholder mismatch: keep every placeholder token exactly as in the source and add none (source tokens %q, candidate tokens %q)",
		tokens,
		htmlPlaceholderTokens(translated),
	)
}

// MarshalHTML reconstructs template with translated values applied.
// Keys missing from values fall back to source text and are recorded in diagnostics.
func MarshalHTML(template []byte, values map[string]string) ([]byte, HTMLRenderDiagnostics) {
	return MarshalHTMLWithOptions(template, values, HTMLImportOptions{})
}

// MarshalHTMLWithOptions reconstructs template with translated values applied while
// honoring the file's HTML import options (such as ExcludedElements and MetaNames).
func MarshalHTMLWithOptions(template []byte, values map[string]string, opts HTMLImportOptions) ([]byte, HTMLRenderDiagnostics) {
	_, doc := htmlDocumentForValues(template, values, opts)
	return doc.render(values)
}

// MarshalHTMLWithTargetFallback is like MarshalHTML but also accepts an existing
// target file. For source keys absent from values, it recovers translations by
// structural position: the i-th translatable segment in the target file is used as
// the fallback for the i-th translatable segment in the source template.
//
// This preserves translations from previous runs and manual edits in the target
// file when only a subset of segments is present in values.
//
// NOTE: positional alignment is stable only when the source template's segment
// count and order match the existing target file. If segments are added or removed
// in the source, the fallback may associate the wrong target translation with some
// segments. Affected segments beyond the end of targetParts fall back to source text.
func MarshalHTMLWithTargetFallback(sourceTemplate, targetTemplate []byte, values map[string]string) ([]byte, HTMLRenderDiagnostics) {
	layout, sourceDoc := htmlDocumentForValues(sourceTemplate, values, HTMLImportOptions{})
	targetDoc, _, _ := parseHTMLDocumentWithOptions(targetTemplate, layout)

	// Collect target translatable parts in document order.
	targetParts := make([]htmlPart, 0)
	for _, p := range targetDoc.parts {
		if p.key != "" {
			targetParts = append(targetParts, p)
		}
	}

	// Build merged values: staged entries take priority; fill the rest by position.
	merged := make(map[string]string, len(values)+len(targetParts))
	for k, v := range values {
		merged[k] = v
	}
	si := 0
	for _, p := range sourceDoc.parts {
		if p.key == "" {
			continue
		}
		if _, ok := merged[p.key]; !ok && si < len(targetParts) {
			// Store the target's placeholderized source directly. render() will
			// check that all source placeholder tokens are present (they match when
			// inline tags are identical, since tokens are keyed on tag literal +
			// counter) and then expand them. Storing already-expanded HTML would
			// cause the placeholder-present check in render() to always fail.
			merged[p.key] = targetParts[si].source
		}
		si++
	}

	return sourceDoc.render(merged)
}

func expandLegacyHTMLValues(doc htmlDocument, values map[string]string) map[string]string {
	if len(values) == 0 {
		return values
	}
	merged := make(map[string]string, len(values))
	for key, value := range values {
		merged[key] = value
	}
	occurrences := make(map[string]int)
	for _, part := range doc.parts {
		// CLI 1.13.3 never hashed head segments, so they must not shift the count.
		if part.key == "" || strings.HasPrefix(part.key, "html.head.") {
			continue
		}
		legacy := htmlSegmentKey(part.hashSource(), occurrences)
		if _, ok := merged[part.key]; ok {
			continue
		}
		if value, ok := values[legacy]; ok {
			merged[part.key] = value
		}
	}
	return merged
}

func htmlSegmentKey(segment string, occurrences map[string]int) string {
	sum := sha256.Sum256([]byte(segment))
	hash := hex.EncodeToString(sum[:])[:16]
	count := occurrences[hash]
	occurrences[hash] = count + 1
	if count == 0 {
		return "html." + hash
	}
	return "html." + hash + "." + strconv.Itoa(count+1)
}

// LegacyHTMLKeyToPathKey maps pre-path-key hashes (html.<16 hex>) onto fold-inline
// block paths. CLI 1.13.3 hashed placeholdered paragraphs, not split text nodes.
func LegacyHTMLKeyToPathKey(content []byte) map[string]string {
	doc, _, _ := parseHTMLDocumentFoldingInline(content)
	occurrences := make(map[string]int)
	out := make(map[string]string)
	for _, part := range doc.parts {
		if part.key == "" {
			continue
		}
		out[htmlSegmentKey(part.hashSource(), occurrences)] = part.key
	}
	return out
}

func (d htmlDocument) render(values map[string]string) ([]byte, HTMLRenderDiagnostics) {
	values = expandLegacyHTMLValues(d, values)
	var diags HTMLRenderDiagnostics
	var b strings.Builder
	// BOLT OPTIMIZATION: hint builder capacity to minimize re-allocations.
	b.Grow(d.templateLen)
	for _, part := range d.parts {
		if part.isVoidAttr {
			translated, ok := values[part.key]
			if !ok || !htmlPlaceholdersRenderable(nil, translated) {
				diags.SourceFallbackKeys = append(diags.SourceFallbackKeys, part.key)
				translated = part.source
			}
			b.WriteString(part.voidTagPrefix + html.EscapeString(translated) + part.voidTagSuffix)
			continue
		}
		if part.key == "" {
			if len(part.attrs) > 0 {
				b.WriteString(applyHTMLAttrs(part.literal, part.attrs, values, &diags))
			} else {
				b.WriteString(part.literal)
			}
			continue
		}
		placeholders := part.translatedPlaceholders(values, &diags)
		translated, ok := values[part.key]
		if !ok {
			diags.SourceFallbackKeys = append(diags.SourceFallbackKeys, part.key)
			b.WriteString(expandHTMLPlaceholders(part.pageSource(), placeholders))
			continue
		}
		if translated == part.source {
			// The source itself, as the page wrote it.
			b.WriteString(expandHTMLPlaceholders(part.pageSource(), placeholders))
			continue
		}
		// Native segments carry no surrounding layout; translations stored before
		// they were trimmed may, and the page already writes it around them.
		rendered := preserveChunkBoundaryWhitespace(part.source, trimHTMLLayout(translated))
		// Ensure every placeholder survived translation. A dropped placeholder
		// means source markup was lost; fall back rather than emit incomplete HTML.
		// We also check for newly introduced raw HTML syntax to prevent XSS.
		if !htmlPlaceholdersRenderable(part.placeholders, rendered) || IntroducesRawHTMLSyntax(part.sourceSyntaxCount, rendered) {
			diags.SourceFallbackKeys = append(diags.SourceFallbackKeys, part.key)
			b.WriteString(expandHTMLPlaceholders(part.pageSource(), placeholders))
			continue
		}
		rendered = expandHTMLPlaceholders(rendered, placeholders)
		if strings.ContainsRune(rendered, '\x1e') || strings.ContainsRune(rendered, '\x1f') {
			diags.SourceFallbackKeys = append(diags.SourceFallbackKeys, part.key)
			b.WriteString(expandHTMLPlaceholders(part.pageSource(), placeholders))
			continue
		}
		b.WriteString(rendered)
	}
	return []byte(b.String()), diags
}
