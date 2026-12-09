package translationfileparser

// HTML file parser: extracts translatable text from open/close tag content.
// Each block-level sentence is one segment keyed by its block path (html.p,
// html.body.p.2). Inline tags inside it (<b>, <a>, <span>, …) become
// placeholders that marshal restores. The head <title> and
// <meta name="description"> content are segments too (html.head.title,
// html.head.meta.description).
//
// Marshal also reads the earlier layouts: html.<hash> keys (CLI 1.13.3) and
// split path keys where each inline tag started a segment (CLI 1.13.4–1.15.x).

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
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
}

type htmlDocument struct {
	parts []htmlPart
	// BOLT OPTIMIZATION: store original template length to hint strings.Builder capacity.
	templateLen int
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
var htmlTagPattern = regexp.MustCompile(`<(?:[^>"']*(?:"[^"]*"|'[^']*'))*[^>]*>`)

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
	// blocks, and extract <title> and <meta name="description"> from head.
	sentences bool
	skip      map[string]bool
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
	_, values, err := parseHTMLDocumentWithOptions(content, htmlParseOptions{
		foldInline: true,
		sentences:  true,
		skip:       htmlSkipElementSet(opts.ExcludedElements),
	})
	if err != nil {
		return nil, err
	}
	return applyContentSubfiltersByKey(IngestEntriesFromStringMap(values), false, opts.ICUSubfilter), nil
}

// htmlHeadMetaNames lists <meta name="..."> values whose content is translated.
var htmlHeadMetaNames = map[string]bool{"description": true}

func parseHTMLDocumentWithOptions(content []byte, opts htmlParseOptions) (htmlDocument, map[string]string, error) {
	skip := opts.skip
	if skip == nil {
		skip = htmlSkipElements
	}
	foldInline := opts.foldInline
	// BOLT OPTIMIZATION: Heuristic capacity hints to minimize re-allocations.
	doc := htmlDocument{
		parts:       make([]htmlPart, 0, len(content)/128),
		templateLen: len(content),
	}
	entries := make(map[string]string, len(content)/256)
	occurrences := make(map[string]int, len(content)/256)

	z := html.NewTokenizer(bytes.NewReader(content))

	skipDepth := 0
	skipRoot := ""
	inHeadTitle := false
	var stack []string
	var buffer strings.Builder

	appendLiteral := func(s string) {
		doc.parts = append(doc.parts, htmlPart{literal: s})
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
		entries[key] = placeholdered
		doc.parts = append(doc.parts, htmlPart{
			key:               key,
			source:            placeholdered,
			placeholders:      placeholders,
			sourceSyntaxCount: rawHTMLSyntaxStartCount(placeholdered),
		})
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
			appendLiteral(raw)
			return
		}
		appendText(htmlSlotKey(htmlPathFromStack(stack), occurrences), placeholdered, placeholders)
	}

	appendVoidAttr := func(key, prefix, decoded, suffix string) {
		entries[key] = decoded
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
		prefix, rawVal, suffix, found := splitVoidAttrTag(raw, attrName)
		decoded := html.UnescapeString(rawVal)
		if found && isTranslatableChunk(decoded) {
			flushBuffer()
			appendVoidAttr(htmlSlotKey(htmlPathFromStack(stack, tag, attrName), occurrences), prefix, decoded, suffix)
		} else {
			buffer.WriteString(raw)
		}
	}

	// handleHeadMeta extracts <meta name="description" content="...">. It
	// reports false when the tag is left as a literal.
	handleHeadMeta := func(raw string, hasAttr bool) bool {
		if !hasAttr || skip["meta"] {
			return false
		}
		name := ""
		for more := true; more; {
			var k, v []byte
			k, v, more = z.TagAttr()
			if string(k) == "name" {
				name = strings.ToLower(strings.TrimSpace(string(v)))
			}
		}
		if !htmlHeadMetaNames[name] {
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

	for {
		tt := z.Next()
		if tt == html.ErrorToken {
			if err := z.Err(); err != nil && err != io.EOF {
				return doc, entries, err
			}
			flushBuffer()
			break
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
			appendLiteral(string(rawBytes))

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
				appendLiteral(raw)
				pushTag(tag)
			} else if attrName, isVoid := htmlVoidTranslatableAttrs[tag]; isVoid {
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
			if foldInline && isFoldBoundary(tag) {
				flushBuffer()
				appendLiteral(raw)
			} else if attrName, isVoid := htmlVoidTranslatableAttrs[tag]; isVoid {
				handleVoidTranslatable(raw, tag, attrName)
			} else if foldInline {
				buffer.WriteString(raw)
			} else {
				flushBuffer()
				appendLiteral(raw)
			}
		}
	}

	return doc, entries, nil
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

// htmlLayoutForValues picks the layout the stored values were written for.
// Sentence keys and split keys share names (html.p is a whole sentence in one
// and its first text node in the other), so it counts the values each layout
// can render: the key exists and the value carries exactly that part's
// placeholders. Sentence layout wins ties. Hashed keys alone render through the
// sentence layout, whose body segments are the ones CLI 1.13.3 hashed.
func htmlLayoutForValues(template []byte, values map[string]string) htmlParseOptions {
	sentences := htmlParseOptions{foldInline: true, sentences: true}
	if !htmlValuesUsePathKeys(values) {
		return sentences
	}
	sentenceDoc, _, _ := parseHTMLDocumentWithOptions(template, sentences)
	splitDoc, _, _ := parseHTMLDocumentSplittingInline(template)
	if htmlValuesFit(splitDoc, values) > htmlValuesFit(sentenceDoc, values) {
		return htmlParseOptions{}
	}
	return sentences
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
	return fit
}

func htmlPlaceholdersMatch(placeholders map[string]string, value string) bool {
	tokens := htmlPlaceholderToken.FindAllString(value, -1)
	seen := make(map[string]bool, len(tokens))
	for _, token := range tokens {
		if _, ok := placeholders[token]; !ok {
			return false
		}
		seen[token] = true
	}
	return len(seen) == len(placeholders)
}

// MarshalHTML reconstructs template with translated values applied.
// Keys missing from values fall back to source text and are recorded in diagnostics.
func MarshalHTML(template []byte, values map[string]string) ([]byte, HTMLRenderDiagnostics) {
	doc, _, _ := parseHTMLDocumentWithOptions(template, htmlLayoutForValues(template, values))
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
	layout := htmlLayoutForValues(sourceTemplate, values)
	sourceDoc, _, _ := parseHTMLDocumentWithOptions(sourceTemplate, layout)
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
		legacy := htmlSegmentKey(part.source, occurrences)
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
		out[htmlSegmentKey(part.source, occurrences)] = part.key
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
			if !ok {
				diags.SourceFallbackKeys = append(diags.SourceFallbackKeys, part.key)
				translated = part.source
			}
			b.WriteString(part.voidTagPrefix + html.EscapeString(translated) + part.voidTagSuffix)
			continue
		}
		if part.key == "" {
			b.WriteString(part.literal)
			continue
		}
		translated, ok := values[part.key]
		if !ok {
			diags.SourceFallbackKeys = append(diags.SourceFallbackKeys, part.key)
			b.WriteString(expandHTMLPlaceholders(part.source, part.placeholders))
			continue
		}
		rendered := preserveChunkBoundaryWhitespace(part.source, translated)
		// Ensure every placeholder survived translation. A dropped placeholder
		// means source markup was lost; fall back rather than emit incomplete HTML.
		// We also check for newly introduced raw HTML syntax to prevent XSS.
		allPresent := true
		for ph := range part.placeholders {
			if !strings.Contains(rendered, ph) {
				allPresent = false
				break
			}
		}
		if !allPresent || IntroducesRawHTMLSyntax(part.sourceSyntaxCount, rendered) {
			diags.SourceFallbackKeys = append(diags.SourceFallbackKeys, part.key)
			b.WriteString(expandHTMLPlaceholders(part.source, part.placeholders))
			continue
		}
		rendered = expandHTMLPlaceholders(rendered, part.placeholders)
		if strings.ContainsRune(rendered, '\x1e') || strings.ContainsRune(rendered, '\x1f') {
			diags.SourceFallbackKeys = append(diags.SourceFallbackKeys, part.key)
			b.WriteString(expandHTMLPlaceholders(part.source, part.placeholders))
			continue
		}
		b.WriteString(rendered)
	}
	return []byte(b.String()), diags
}
