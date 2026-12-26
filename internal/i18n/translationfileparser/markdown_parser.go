package translationfileparser

import (
	"crypto/sha256"
	"encoding/hex"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

var markdownPlaceholderPattern = regexp.MustCompile("\x1eHLMDPH_[A-Z0-9_]+_(\\d+)\x1f")

type markdownPart struct {
	literal      string
	key          string
	source       string
	placeholders map[string]string
	path         string
	fingerprint  string
	kind         string
	yamlPlain    bool
	// BOLT OPTIMIZATION: precompute raw HTML syntax count to avoid redundant scans.
	sourceSyntaxCount int
}

type markdownDocument struct {
	parts []markdownPart
}

type markdownParseState struct {
	inJSXTag      bool
	jsxQuote      byte
	jsxEscaped    bool
	jsxBraceDepth int
}

type markdownKeyContext struct {
	text        string
	prevLiteral string
	nextLiteral string
	partIndex   int
	path        string
}

type MarkdownRenderDiagnostics struct {
	SourceFallbackKeys []string
}

// MarkdownASTPaths extracts stable structural paths for markdown or mdx text nodes.
func MarkdownASTPaths(content []byte, mdx bool) []string {
	doc, _ := parseMarkdownDocument(stripBOM(content), mdx)
	contexts := doc.keyContexts()
	paths := make([]string, 0, len(contexts))
	for _, ctx := range contexts {
		paths = append(paths, ctx.path)
	}
	slices.Sort(paths)
	paths = slices.Compact(paths)
	return paths
}

// LineForMarkdownKey returns the 1-based source line of the first translatable markdown or MDX segment
// with the given key (for example md.<hash>), or 0 if the key is not present.
func LineForMarkdownKey(content []byte, mdx bool, key string) int {
	doc, _ := parseMarkdownDocument(stripBOM(content), mdx)
	line := 1
	for _, part := range doc.parts {
		if part.key == key {
			return line
		}
		line += strings.Count(part.literal, "\n")
	}
	return 0
}

func (d markdownDocument) keyContexts() []markdownKeyContext {
	out := make([]markdownKeyContext, 0)
	for i, part := range d.parts {
		if part.key == "" {
			continue
		}
		prev := ""
		if i > 0 && d.parts[i-1].key == "" {
			prev = d.parts[i-1].literal
		}
		next := ""
		if i+1 < len(d.parts) && d.parts[i+1].key == "" {
			next = d.parts[i+1].literal
		}
		out = append(out, markdownKeyContext{text: renderMarkdownPart(part, part.source), prevLiteral: prev, nextLiteral: next, partIndex: i, path: part.path})
	}
	return out
}

func markdownContentFingerprint(segment string) string {
	sum := sha256.Sum256([]byte(segment))
	var hexBuf [16]byte
	hex.Encode(hexBuf[:], sum[:8])
	return string(hexBuf[:])
}

func markdownSlotKey(path string, occurrences map[string]int) string {
	if path == "" {
		path = "slot"
	}
	count := occurrences[path]
	occurrences[path] = count + 1
	if count == 0 {
		return "md." + path
	}
	return "md." + path + "." + strconv.Itoa(count+1)
}

func assignMarkdownKeyedPart(part *markdownPart, occurrences map[string]int) {
	part.fingerprint = markdownContentFingerprint(part.source)
	part.key = markdownSlotKey(part.path, occurrences)
	part.kind = string(markdownBlockKindForPath(part.path))
}

func markdownBlockKindForPath(path string) DocumentBlockKind {
	if strings.HasPrefix(path, "frontmatter/") {
		return DocumentBlockKindField
	}
	return DocumentBlockKindBody
}

func emitMarkdownLineParts(line string, doc *markdownDocument, appendKey func(markdownPart), state *markdownParseState, path string) {
	prefix := ""
	body := line
	if state.inJSXTag && strings.TrimSpace(line) == "" {
		doc.parts = append(doc.parts, markdownPart{literal: line})
		state.inJSXTag = false
		state.jsxQuote = 0
		state.jsxEscaped = false
		state.jsxBraceDepth = 0
		return
	}
	if !state.inJSXTag {
		prefix, body = splitMarkdownLinePrefix(line)
	}
	if prefix != "" {
		doc.parts = append(doc.parts, markdownPart{literal: prefix})
	}
	if body == "" {
		return
	}

	newline := ""
	if strings.HasSuffix(body, "\n") {
		newline = "\n"
		body = strings.TrimSuffix(body, "\n")
	}

	var literal string
	var consumed bool
	literal, body, consumed = consumeLeadingJSXLiteral(body, state)
	if consumed {
		doc.parts = append(doc.parts, markdownPart{literal: literal})
	}

	body, trailingLiterals := stripTrailingJSXClosingLiterals(body)
	for {
		literal, body, consumed = consumeLeadingJSXLiteral(body, state)
		if !consumed {
			break
		}
		doc.parts = append(doc.parts, markdownPart{literal: literal})
	}
	if body == "" {
		for _, literal := range trailingLiterals {
			doc.parts = append(doc.parts, markdownPart{literal: literal})
		}
		if newline != "" {
			doc.parts = append(doc.parts, markdownPart{literal: newline})
		}
		return
	}

	placeholdered, placeholders, plainText, malformed := protectMarkdownInlineSyntax(body)
	if malformed {
		doc.parts = append(doc.parts, markdownPart{literal: body})
		for _, literal := range trailingLiterals {
			doc.parts = append(doc.parts, markdownPart{literal: literal})
		}
		if newline != "" {
			doc.parts = append(doc.parts, markdownPart{literal: newline})
		}
		return
	}
	if !isTranslatableChunk(plainText) {
		doc.parts = append(doc.parts, markdownPart{literal: body})
		for _, literal := range trailingLiterals {
			doc.parts = append(doc.parts, markdownPart{literal: literal})
		}
		if newline != "" {
			doc.parts = append(doc.parts, markdownPart{literal: newline})
		}
		return
	}
	appendKey(markdownPart{source: placeholdered, placeholders: placeholders, path: path, sourceSyntaxCount: rawHTMLSyntaxStartCount(placeholdered)})
	for _, literal := range trailingLiterals {
		doc.parts = append(doc.parts, markdownPart{literal: literal})
	}
	if newline != "" {
		doc.parts = append(doc.parts, markdownPart{literal: newline})
	}
}

func findBraceExpressionEnd(line string, start int) (int, bool) {
	return scanMDXExpression(line, start)
}

func looksLikeJSXTagStart(line string, idx int) bool {
	if idx+1 >= len(line) {
		return false
	}
	next := line[idx+1]
	if next == '>' {
		return true
	}
	if next == '/' || next == '!' || next == '?' {
		return true
	}
	if (next >= 'A' && next <= 'Z') || (next >= 'a' && next <= 'z') {
		return !strings.HasPrefix(line[idx+1:], "http")
	}
	return false
}

func findJSXTagEnd(line string, start int) int {
	end, closed, _ := scanMDXTagLiteral(line, start)
	if !closed {
		return len(line)
	}
	return end
}

func findMarkdownLinkDestinationEnd(line string, start int) int {
	depth := 1
	var quote byte
	for idx := start; idx < len(line); idx++ {
		ch := line[idx]
		if ch == '\\' {
			idx++
			continue
		}

		if quote != 0 {
			if ch == quote {
				quote = 0
			}
			continue
		}

		switch ch {
		case '"', '\'':
			quote = ch
		case '(':
			depth++
		case ')':
			depth--
			if depth == 0 {
				return idx + 1
			}
		}
	}

	return len(line)
}

func splitMarkdownLinePrefix(line string) (string, string) {
	idx := 0
	for idx < len(line) && (line[idx] == ' ' || line[idx] == '\t') {
		idx++
	}

	// Preserve one or more blockquote markers as structural prefix.
	for idx < len(line) && line[idx] == '>' {
		idx++
		for idx < len(line) && line[idx] == ' ' {
			idx++
		}
	}

	switch {
	case hasHeadingPrefix(line[idx:]):
		for idx < len(line) && line[idx] == '#' {
			idx++
		}
		if idx < len(line) && line[idx] == ' ' {
			idx++
		}
	case hasBulletPrefix(line[idx:]):
		idx += 2
	case hasOrderedPrefix(line[idx:]):
		for idx < len(line) && line[idx] >= '0' && line[idx] <= '9' {
			idx++
		}
		if idx < len(line) && line[idx] == '.' {
			idx++
		}
		if idx < len(line) && line[idx] == ' ' {
			idx++
		}
	}

	return line[:idx], line[idx:]
}

func hasHeadingPrefix(s string) bool {
	if s == "" || s[0] != '#' {
		return false
	}
	count := 0
	for count < len(s) && s[count] == '#' {
		count++
	}
	return count > 0 && count <= 6 && count < len(s) && s[count] == ' '
}

func hasBulletPrefix(s string) bool {
	if len(s) < 2 || (s[0] != '-' && s[0] != '+' && s[0] != '*') || s[1] != ' ' {
		return false
	}
	if (s[0] == '-' || s[0] == '*') && isThematicBreak(s) {
		return false
	}
	return true
}

func hasOrderedPrefix(s string) bool {
	if s == "" || s[0] < '0' || s[0] > '9' {
		return false
	}
	idx := 0
	for idx < len(s) && s[idx] >= '0' && s[idx] <= '9' {
		idx++
	}
	return idx+1 < len(s) && s[idx] == '.' && s[idx+1] == ' '
}

func protectMarkdownInlineSyntax(segment string) (string, map[string]string, string, bool) {
	var rendered strings.Builder
	var plain strings.Builder
	placeholders := map[string]string{}
	placeholderCount := 0

	appendPlaceholder := func(literal string) {
		// BOLT OPTIMIZATION: Reduce allocations by using a stack buffer for hashing
		// and manual hex encoding to avoid hex.EncodeToString and strings.ToUpper.
		var buf [128]byte
		hInput := strconv.AppendInt(buf[:0], int64(placeholderCount), 10)
		hInput = append(hInput, ':')
		hInput = append(hInput, literal...)
		sum := sha256.Sum256(hInput)

		var sb strings.Builder
		sb.Grow(32)
		sb.WriteString("\x1eHLMDPH_")
		for i := 0; i < 6; i++ {
			b := sum[i]
			sb.WriteByte(hexDigits[b>>4])
			sb.WriteByte(hexDigits[b&0x0f])
		}
		sb.WriteByte('_')
		sb.WriteString(strconv.Itoa(placeholderCount))
		sb.WriteByte('\x1f')
		placeholder := sb.String()

		placeholderCount++
		// Placeholder sentinels are exposed through Parse() and must survive translation
		// round-trips so renderMarkdownPart can restore protected markdown/JSX literals.
		placeholders[placeholder] = literal
		rendered.WriteString(placeholder)
	}

	for idx := 0; idx < len(segment); {
		if idx == 0 {
			if start, end, ok := findMarkdownReferenceDefinitionDestination(segment); ok {
				rendered.WriteString(segment[idx:start])
				plain.WriteString(segment[idx:start])
				appendPlaceholder(segment[start:end])
				idx = end
				continue
			}
		}

		switch {
		case segment[idx] == '!' && idx+1 < len(segment) && startsMarkdownLinkLabel(segment, idx+1):
			// The image marker and opening bracket form one structural opener.
			// Keeping the marker out of translated text prevents an image from
			// silently degrading into a normal link.
			appendPlaceholder(segment[idx : idx+2])
			idx += 2
		case segment[idx] == '[' && startsMarkdownLinkLabel(segment, idx):
			// Keep the opening delimiter marshal-owned just like the closing
			// delimiter and destination below. Otherwise a translator can omit
			// this byte while preserving the closing placeholder, producing
			// syntactically invalid Markdown during expansion.
			appendPlaceholder(segment[idx : idx+1])
			idx++
		case segment[idx] == '`':
			run := 0
			for idx+run < len(segment) && segment[idx+run] == '`' {
				run++
			}
			end := idx + run
			closing := strings.Repeat("`", run)
			found := false
			for end <= len(segment)-run {
				if segment[end:end+run] == closing {
					end += run
					found = true
					break
				}
				end++
			}
			if !found {
				rendered.WriteString(segment[idx : idx+run])
				plain.WriteString(segment[idx : idx+run])
				idx += run
				continue
			}
			appendPlaceholder(segment[idx:end])
			idx = end
		case strings.HasPrefix(segment[idx:], "]("):
			end := findMarkdownLinkDestinationEnd(segment, idx+2)
			appendPlaceholder(segment[idx:end])
			idx = end
		case strings.HasPrefix(segment[idx:], "]["):
			// Reference-style link: [text][id] — protect the [id] part
			closeIdx := strings.IndexByte(segment[idx+2:], ']')
			if closeIdx < 0 {
				rendered.WriteByte(segment[idx])
				plain.WriteByte(segment[idx])
				idx++
				continue
			}
			end := idx + 2 + closeIdx + 1
			appendPlaceholder(segment[idx:end])
			idx = end
		case intercomHeadingIDEnd(segment, idx) > idx:
			end := intercomHeadingIDEnd(segment, idx)
			appendPlaceholder(segment[idx:end])
			idx = end
		case segment[idx] == '{':
			end, closed := findBraceExpressionEnd(segment, idx)
			if !closed {
				return segment, nil, segment, true
			}
			appendPlaceholder(segment[idx:end])
			idx = end
		case segment[idx] == '<' && looksLikeJSXTagStart(segment, idx):
			// This protection pass is single-line in scope. If an inline JSX tag
			// does not close within the current segment, the rest of the segment is
			// protected here; multi-line inline JSX continuation is handled by the
			// parser state in emitMarkdownLineParts.
			end := findJSXTagEnd(segment, idx)
			if end == len(segment) {
				return segment, nil, segment, true
			}
			appendPlaceholder(segment[idx:end])
			idx = end
		default:
			rendered.WriteByte(segment[idx])
			plain.WriteByte(segment[idx])
			idx++
		}
	}

	if len(placeholders) == 0 {
		return segment, nil, segment, false
	}
	return rendered.String(), placeholders, plain.String(), false
}

func startsMarkdownLinkLabel(segment string, start int) bool {
	if start < 0 || start >= len(segment) || segment[start] != '[' {
		return false
	}
	backslashes := 0
	for idx := start - 1; idx >= 0 && segment[idx] == '\\'; idx-- {
		backslashes++
	}
	if backslashes%2 != 0 {
		return false
	}

	depth := 1
	for idx := start + 1; idx < len(segment); idx++ {
		switch segment[idx] {
		case '\\':
			idx++
		case '[':
			depth++
		case ']':
			depth--
			if depth != 0 {
				continue
			}
			return idx+1 < len(segment) && (segment[idx+1] == '(' || segment[idx+1] == '[')
		}
	}
	return false
}

func findMarkdownReferenceDefinitionDestination(segment string) (int, int, bool) {
	trimmed := strings.TrimLeft(segment, " \t")
	leading := len(segment) - len(trimmed)
	if !strings.HasPrefix(trimmed, "[") {
		return 0, 0, false
	}
	closeBracket := strings.IndexByte(trimmed, ']')
	if closeBracket <= 1 || closeBracket+1 >= len(trimmed) || trimmed[closeBracket+1] != ':' {
		return 0, 0, false
	}

	destStart := closeBracket + 2
	for destStart < len(trimmed) && (trimmed[destStart] == ' ' || trimmed[destStart] == '\t') {
		destStart++
	}
	if destStart >= len(trimmed) {
		return 0, 0, false
	}

	destEnd := destStart
	if trimmed[destStart] == '<' {
		destEnd = strings.IndexByte(trimmed[destStart+1:], '>')
		if destEnd < 0 {
			return 0, 0, false
		}
		destEnd += destStart + 2
	} else {
		for destEnd < len(trimmed) && trimmed[destEnd] != ' ' && trimmed[destEnd] != '\t' {
			destEnd++
		}
	}

	return leading + destStart, leading + destEnd, true
}

func consumeLeadingJSXLiteral(body string, state *markdownParseState) (string, string, bool) {
	if body == "" {
		return "", body, false
	}
	start := 0
	if !state.inJSXTag {
		for start < len(body) && (body[start] == ' ' || body[start] == '\t') {
			start++
		}
		if start >= len(body) || body[start] != '<' || !looksLikeJSXTagStart(body, start) {
			return "", body, false
		}
	}

	end, closed := scanJSXTagFragment(body, start, state)
	if closed {
		state.inJSXTag = false
		state.jsxQuote = 0
		state.jsxEscaped = false
		state.jsxBraceDepth = 0
		return body[:end], body[end:], true
	}
	state.inJSXTag = true
	return body, "", true
}

func scanJSXTagFragment(line string, start int, state *markdownParseState) (int, bool) {
	loopStart := start + 1
	if !state.inJSXTag {
		state.jsxQuote = 0
		state.jsxEscaped = false
		state.jsxBraceDepth = 0
	} else {
		loopStart = start
	}

	for idx := loopStart; idx < len(line); idx++ {
		ch := line[idx]
		if state.jsxQuote != 0 {
			if state.jsxEscaped {
				state.jsxEscaped = false
				continue
			}
			if ch == '\\' {
				state.jsxEscaped = true
				continue
			}
			if ch == state.jsxQuote {
				state.jsxQuote = 0
			}
			continue
		}

		if ch == '\'' || ch == '"' {
			state.jsxQuote = ch
			continue
		}

		switch ch {
		case '{':
			state.jsxBraceDepth++
		case '}':
			if state.jsxBraceDepth > 0 {
				state.jsxBraceDepth--
			}
		case '>':
			if state.jsxBraceDepth == 0 {
				return idx + 1, true
			}
		}
	}

	return len(line), false
}

func stripTrailingJSXClosingLiterals(body string) (string, []string) {
	// BOLT OPTIMIZATION: Append to slice and reverse to avoid O(N^2) prepending allocations.
	var trailing []string
	for {
		end := len(body)
		for end > 0 && (body[end-1] == ' ' || body[end-1] == '\t') {
			end--
		}
		start := strings.LastIndex(body[:end], "</")
		if start < 0 || !looksLikeJSXTagStart(body, start) {
			slices.Reverse(trailing)
			return body, trailing
		}
		tagEnd := findJSXTagEnd(body, start)
		if tagEnd != end {
			slices.Reverse(trailing)
			return body, trailing
		}
		trailing = append(trailing, body[start:end])
		body = body[:start]
	}
}

func emitFrontmatterLineParts(line string, doc *markdownDocument, appendKey func(markdownPart)) {
	if strings.TrimSpace(line) == "" {
		doc.parts = append(doc.parts, markdownPart{literal: line})
		return
	}

	newline := ""
	body := line
	if strings.HasSuffix(body, "\n") {
		newline = "\n"
		body = strings.TrimSuffix(body, "\n")
	}

	colon := strings.IndexByte(body, ':')
	if colon <= 0 {
		doc.parts = append(doc.parts, markdownPart{literal: line})
		return
	}

	key := strings.TrimSpace(body[:colon])
	if key == "" {
		doc.parts = append(doc.parts, markdownPart{literal: line})
		return
	}

	valuePart := body[colon+1:]
	lead := len(valuePart) - len(strings.TrimLeftFunc(valuePart, unicode.IsSpace))
	if lead >= len(valuePart) {
		doc.parts = append(doc.parts, markdownPart{literal: line})
		return
	}

	valueRest := valuePart[lead:]
	if len(valueRest) < 2 {
		doc.parts = append(doc.parts, markdownPart{literal: line})
		return
	}

	quote := valueRest[0]
	if quote != '"' && quote != '\'' {
		// Plain (unquoted) scalar value
		plainValue := strings.TrimSpace(valueRest)
		if strings.HasPrefix(plainValue, "-") || strings.HasPrefix(plainValue, "[") ||
			strings.HasPrefix(plainValue, "{") || strings.HasPrefix(plainValue, "|") ||
			strings.HasPrefix(plainValue, ">") || plainValue == "" {
			doc.parts = append(doc.parts, markdownPart{literal: line})
			return
		}
		if !isTranslatableChunk(plainValue) {
			doc.parts = append(doc.parts, markdownPart{literal: line})
			return
		}
		doc.parts = append(doc.parts, markdownPart{literal: body[:colon+1] + valuePart[:lead]})
		appendKey(markdownPart{
			source:            plainValue,
			path:              "frontmatter/" + key,
			yamlPlain:         true,
			sourceSyntaxCount: rawHTMLSyntaxStartCount(plainValue),
		})
		doc.parts = append(doc.parts, markdownPart{literal: newline})
		return
	}

	end := findQuotedStringEnd(valueRest, quote)
	if end <= 1 {
		doc.parts = append(doc.parts, markdownPart{literal: line})
		return
	}

	quotedText := valueRest[1:end]
	if !isTranslatableChunk(quotedText) {
		doc.parts = append(doc.parts, markdownPart{literal: line})
		return
	}

	doc.parts = append(doc.parts, markdownPart{literal: body[:colon+1] + valuePart[:lead] + string(quote)})
	appendKey(markdownPart{
		source:            quotedText,
		path:              "frontmatter/" + key,
		sourceSyntaxCount: rawHTMLSyntaxStartCount(quotedText),
	})
	doc.parts = append(doc.parts, markdownPart{literal: valueRest[end:] + newline})
}

func findQuotedStringEnd(s string, quote byte) int {
	escaped := false
	for i := 1; i < len(s); i++ {
		ch := s[i]
		if escaped {
			escaped = false
			continue
		}
		if ch == '\\' && quote == '"' {
			escaped = true
			continue
		}
		if ch == quote {
			// YAML single-quote escaping: '' represents a literal '
			if quote == '\'' && i+1 < len(s) && s[i+1] == '\'' {
				i++ // skip the escaped quote
				continue
			}
			return i
		}
	}
	return -1
}

func isTranslatableChunk(chunk string) bool {
	// BOLT OPTIMIZATION: Manual byte loop for common ASCII characters to avoid rune decoding overhead.
	for i := 0; i < len(chunk); {
		ch := chunk[i]
		if ch < 0x80 {
			if (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') {
				return true
			}
			i++
			continue
		}

		r, size := utf8.DecodeRuneInString(chunk[i:])
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			return true
		}
		i += size
	}
	return false
}

func (d markdownDocument) render(values map[string]string) ([]byte, MarkdownRenderDiagnostics) {
	var diags MarkdownRenderDiagnostics
	var b strings.Builder
	for _, part := range d.parts {
		if part.key == "" {
			b.WriteString(part.literal)
			continue
		}
		if v, ok := values[part.key]; ok {
			b.WriteString(renderMarkdownPartWithDiagnostics(part, v, &diags, false))
			continue
		}
		b.WriteString(renderMarkdownPartWithDiagnostics(part, part.source, &diags, true))
	}
	return []byte(b.String()), diags
}

func renderMarkdownPart(part markdownPart, translated string) string {
	return renderMarkdownPartWithDiagnostics(part, translated, nil, false)
}

func renderMarkdownPartWithDiagnostics(part markdownPart, translated string, diags *MarkdownRenderDiagnostics, trustedFallback bool) string {
	rendered := preserveChunkBoundaryWhitespace(part.source, translated)
	if part.yamlPlain && yamlPlainScalarNeedsQuotes(rendered) {
		rendered = yamlDoubleQuoteScalar(rendered)
	}
	rendered = normalizeMarkdownTableRowBoundaries(part, rendered)
	if !trustedFallback && IntroducesRawHTMLSyntax(part.sourceSyntaxCount, rendered) {
		if diags != nil && part.key != "" {
			diags.SourceFallbackKeys = append(diags.SourceFallbackKeys, part.key)
		}
		return expandMarkdownPlaceholders(part.source, part.placeholders)
	}
	if len(part.placeholders) == 0 {
		return rendered
	}
	if !trustedFallback {
		// Detect omitted sentinels before expansion makes their absence
		// indistinguishable from ordinary translated text. A single placeholder
		// may still use the existing recognizable-token recovery below; multiple
		// placeholders must match exactly so duplicates or swaps cannot expand
		// into malformed Markdown without leaving a sentinel behind.
		placeholderErr := ValidateMarkdownInternalPlaceholders(part.source, rendered)
		canRecoverSingle := len(part.placeholders) == 1 && len(MarkdownInternalPlaceholderTokens(rendered)) == 1
		linkOrderValid := markdownLinkPlaceholderOrderValid(part.source, rendered, part.placeholders)
		if placeholderErr != nil {
			// The translation may link to pages in its own language.
			expanded := expandMarkdownPlaceholders(rendered, part.placeholders)
			if kept, err := RecoverMarkdownPlaceholdersKeepingOwnLinks(part.source, expanded); err == nil {
				rendered, placeholderErr, linkOrderValid = kept, nil, true
			}
		}
		if (placeholderErr != nil || !linkOrderValid) && !canRecoverSingle {
			if diags != nil && part.key != "" {
				diags.SourceFallbackKeys = append(diags.SourceFallbackKeys, part.key)
			}
			return expandMarkdownPlaceholders(part.source, part.placeholders)
		}
	}
	rendered = expandMarkdownPlaceholders(rendered, part.placeholders)
	rendered = normalizeMarkdownPlaceholders(rendered, part.placeholders)
	rendered = normalizeUnexpectedMarkdownLinkClosers(part, rendered)
	rendered = restoreSourceReferenceDefinitionDestination(part, rendered)
	if strings.ContainsRune(rendered, '\x1e') || strings.ContainsRune(rendered, '\x1f') {
		// If a translation corrupts placeholder sentinels beyond recovery, emit the
		// original source markdown for this segment instead of leaking control tokens.
		if diags != nil && part.key != "" {
			diags.SourceFallbackKeys = append(diags.SourceFallbackKeys, part.key)
		}
		return expandMarkdownPlaceholders(part.source, part.placeholders)
	}
	// Trusted target-fallback text is already expanded, so placeholder multiset checks
	// above are skipped. Still reject orphan link/image closers such as
	// `label](/url)` (missing `[` / `![`) that pre-fix translations can leave behind.
	if markdownHasOrphanLinkClosers(rendered) {
		if diags != nil && part.key != "" {
			diags.SourceFallbackKeys = append(diags.SourceFallbackKeys, part.key)
		}
		return expandMarkdownPlaceholders(part.source, part.placeholders)
	}
	return rendered
}

// markdownHasOrphanLinkClosers reports whether s contains a `](` / `][` closer
// without a matching `[` / `![` opener. Inline code spans and escapes are skipped.
// Escaped link-like constructs such as `\[label](/url)` are skipped entirely so
// intentional literal bracket syntax is not treated as an orphan closer.
func markdownHasOrphanLinkClosers(s string) bool {
	openerDepth := 0
	for idx := 0; idx < len(s); {
		if s[idx] == '\\' && idx+1 < len(s) {
			if s[idx+1] == '[' {
				idx = skipEscapedMarkdownBracketConstruct(s, idx)
				continue
			}
			idx += 2
			continue
		}
		if s[idx] == '`' {
			run := 0
			for idx+run < len(s) && s[idx+run] == '`' {
				run++
			}
			closing := strings.Repeat("`", run)
			end := idx + run
			found := false
			for end <= len(s)-run {
				if s[end:end+run] == closing {
					end += run
					found = true
					break
				}
				end++
			}
			if !found {
				idx += run
				continue
			}
			idx = end
			continue
		}
		if s[idx] == '!' && idx+1 < len(s) && s[idx+1] == '[' {
			openerDepth++
			idx += 2
			continue
		}
		if s[idx] == '[' {
			openerDepth++
			idx++
			continue
		}
		if strings.HasPrefix(s[idx:], "](") {
			if openerDepth == 0 {
				return true
			}
			openerDepth--
			idx = findMarkdownLinkDestinationEnd(s, idx+2)
			continue
		}
		if strings.HasPrefix(s[idx:], "][") {
			if openerDepth == 0 {
				return true
			}
			closeIdx := strings.IndexByte(s[idx+2:], ']')
			if closeIdx < 0 {
				return true
			}
			openerDepth--
			idx = idx + 2 + closeIdx + 1
			continue
		}
		if s[idx] == ']' {
			if openerDepth > 0 {
				openerDepth--
			}
			idx++
			continue
		}
		idx++
	}
	return false
}

// skipEscapedMarkdownBracketConstruct advances past `\[…](…)`, `\[…][…]`, or a
// bare `\[…]` so orphan-closer detection ignores escaped literal link syntax.
// idx must point at the backslash of `\[`.
func skipEscapedMarkdownBracketConstruct(s string, idx int) int {
	idx += 2 // skip \[
	for idx < len(s) {
		if s[idx] == '\\' && idx+1 < len(s) {
			idx += 2
			continue
		}
		if s[idx] == '`' {
			run := 0
			for idx+run < len(s) && s[idx+run] == '`' {
				run++
			}
			closing := strings.Repeat("`", run)
			end := idx + run
			found := false
			for end <= len(s)-run {
				if s[end:end+run] == closing {
					end += run
					found = true
					break
				}
				end++
			}
			if !found {
				return idx + run
			}
			idx = end
			continue
		}
		if s[idx] != ']' {
			idx++
			continue
		}
		idx++ // past ]
		if strings.HasPrefix(s[idx:], "(") {
			return findMarkdownLinkDestinationEnd(s, idx+1)
		}
		if strings.HasPrefix(s[idx:], "[") {
			closeIdx := strings.IndexByte(s[idx+1:], ']')
			if closeIdx < 0 {
				return idx
			}
			return idx + 1 + closeIdx + 1
		}
		return idx
	}
	return idx
}

func markdownLinkPlaceholderOrderValid(source, rendered string, placeholders map[string]string) bool {
	expectedCloserByOpener := make(map[string]string)
	var sourceOpeners []string
	for _, token := range markdownPlaceholderPattern.FindAllString(source, -1) {
		original, ok := placeholders[token]
		if !ok {
			continue
		}
		switch {
		case original == "[" || original == "![":
			sourceOpeners = append(sourceOpeners, token)
		case strings.HasPrefix(original, "](") || strings.HasPrefix(original, "]["):
			if len(sourceOpeners) == 0 {
				return false
			}
			opener := sourceOpeners[len(sourceOpeners)-1]
			sourceOpeners = sourceOpeners[:len(sourceOpeners)-1]
			expectedCloserByOpener[opener] = token
		}
	}
	if len(sourceOpeners) != 0 {
		return false
	}

	var expectedClosers []string
	for _, token := range markdownPlaceholderPattern.FindAllString(rendered, -1) {
		original, ok := placeholders[token]
		if !ok {
			continue
		}
		switch {
		case original == "[" || original == "![":
			expectedCloser, ok := expectedCloserByOpener[token]
			if !ok {
				return false
			}
			expectedClosers = append(expectedClosers, expectedCloser)
		case strings.HasPrefix(original, "](") || strings.HasPrefix(original, "]["):
			if len(expectedClosers) == 0 || expectedClosers[len(expectedClosers)-1] != token {
				return false
			}
			expectedClosers = expectedClosers[:len(expectedClosers)-1]
		}
	}
	return len(expectedClosers) == 0
}

func yamlPlainScalarNeedsQuotes(value string) bool {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" {
		return true
	}
	switch trimmed[0] {
	case '{', '[', '"', '\'', ':', '>', '|', '-', '!', '&', '*', '?', '@', '`':
		return true
	}
	return strings.Contains(trimmed, ": ")
}

func yamlDoubleQuoteScalar(value string) string {
	replacer := strings.NewReplacer(
		`\\`, `\\\\`,
		`"`, `\"`,
		"\n", `\n`,
		"\r", `\r`,
		"\t", `\t`,
	)
	return `"` + replacer.Replace(value) + `"`
}

func normalizeMarkdownTableRowBoundaries(part markdownPart, rendered string) string {
	sourceTrimmed := strings.TrimSpace(part.source)
	if !strings.HasPrefix(sourceTrimmed, "|") {
		return rendered
	}
	if strings.Count(sourceTrimmed, "|") < 2 {
		return rendered
	}

	lead := len(rendered) - len(strings.TrimLeftFunc(rendered, unicode.IsSpace))
	trail := len(rendered) - len(strings.TrimRightFunc(rendered, unicode.IsSpace))
	core := strings.TrimSpace(rendered)
	if core == "" {
		return rendered
	}

	if !strings.HasPrefix(core, "|") {
		core = "| " + strings.TrimLeft(core, " ")
	}
	if !strings.HasSuffix(core, "|") {
		core = strings.TrimRight(core, " ") + " |"
	}

	return rendered[:lead] + core + rendered[len(rendered)-trail:]
}

func normalizeUnexpectedMarkdownLinkClosers(part markdownPart, rendered string) string {
	source := expandMarkdownPlaceholders(part.source, part.placeholders)
	for _, original := range part.placeholders {
		if !strings.HasPrefix(original, "](") && !strings.HasPrefix(original, "][") {
			continue
		}
		// An image inside a link, such as [![Build](badge.svg)](https://ci.example.com), has
		// a bracket after the image that closes the link.
		for _, closer := range []string{"]", " ]"} {
			if !strings.Contains(source, original+closer) {
				rendered = strings.ReplaceAll(rendered, original+closer, original)
			}
		}
	}
	return rendered
}

func restoreSourceReferenceDefinitionDestination(part markdownPart, rendered string) string {
	sourceStart, sourceEnd, ok := findMarkdownReferenceDefinitionDestination(part.source)
	if !ok {
		return rendered
	}
	sourceDestination := part.source[sourceStart:sourceEnd]
	if expanded, ok := part.placeholders[sourceDestination]; ok {
		sourceDestination = expanded
	}

	renderedStart, renderedEnd, ok := findMarkdownReferenceDefinitionDestination(rendered)
	if !ok {
		return rendered
	}
	if rendered[renderedStart:renderedEnd] == sourceDestination {
		return rendered
	}

	return rendered[:renderedStart] + sourceDestination + rendered[renderedEnd:]
}

func expandMarkdownPlaceholders(rendered string, placeholders map[string]string) string {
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
	oldnew := make([]string, 0, len(placeholders)*2)
	for placeholder, original := range placeholders {
		oldnew = append(oldnew, placeholder, original)
	}
	return strings.NewReplacer(oldnew...).Replace(rendered)
}

func normalizeMarkdownPlaceholders(rendered string, placeholders map[string]string) string {
	if !strings.Contains(rendered, "\x1eHLMDPH_") {
		return rendered
	}
	// Only recover by index when there is exactly one placeholder in the part.
	// With multiple placeholders, index corruption could silently substitute the
	// wrong literal, so we intentionally fail closed to source fallback.
	if len(placeholders) != 1 {
		return rendered
	}
	var (
		expectedIdx int
		original    string
		ok          bool
	)
	for placeholder, v := range placeholders {
		match := markdownPlaceholderPattern.FindStringSubmatch(placeholder)
		if len(match) != 2 {
			return rendered
		}
		idx, err := strconv.Atoi(match[1])
		if err != nil {
			return rendered
		}
		expectedIdx = idx
		original = v
		ok = true
	}
	if !ok {
		return rendered
	}

	return markdownPlaceholderPattern.ReplaceAllStringFunc(rendered, func(token string) string {
		match := markdownPlaceholderPattern.FindStringSubmatch(token)
		if len(match) != 2 {
			return token
		}
		idx, err := strconv.Atoi(match[1])
		if err != nil {
			return token
		}
		if idx == expectedIdx {
			return original
		}
		return token
	})
}

func preserveChunkBoundaryWhitespace(source, translated string) string {
	leadEnd := len(source) - len(strings.TrimLeftFunc(source, unicode.IsSpace))
	trailStart := len(strings.TrimRightFunc(source, unicode.IsSpace))
	core := strings.TrimFunc(translated, unicode.IsSpace)
	return source[:leadEnd] + core + source[trailStart:]
}

func stripBOM(content []byte) []byte {
	if len(content) >= 3 && content[0] == 0xEF && content[1] == 0xBB && content[2] == 0xBF {
		return content[3:]
	}
	return content
}

// MarkdownParser parses markdown files into stable key/value text segments.
type MarkdownParser struct {
	MDX bool
}

func (p MarkdownParser) Parse(content []byte) (map[string]string, error) {
	_, entries := parseMarkdownDocument(stripBOM(content), p.MDX)
	return entries, nil
}

// ParseWithContext implements [ContextParser]: same entries as [MarkdownParser.Parse],
// plus per-key prompt context (structure path, adjacent literals, placeholder preservation).
func (p MarkdownParser) ParseWithContext(content []byte) (map[string]string, map[string]string, error) {
	doc, entries := parseMarkdownDocument(stripBOM(content), p.MDX)
	ctx := make(map[string]string, len(entries))
	for _, kc := range doc.keyContexts() {
		part := doc.parts[kc.partIndex]
		if part.key == "" {
			continue
		}
		ctx[part.key] = buildMarkdownSegmentContext(p.MDX, kc.path, kc.prevLiteral, kc.nextLiteral)
	}
	return entries, ctx, nil
}

func MarshalMarkdown(template []byte, values map[string]string, mdx bool) []byte {
	content, _ := MarshalMarkdownWithDiagnostics(template, values, mdx)
	return content
}

func MarshalMarkdownWithDiagnostics(template []byte, values map[string]string, mdx bool) ([]byte, MarkdownRenderDiagnostics) {
	plain, layout := splitTextLayout(template)
	doc, _ := parseMarkdownDocument(plain, mdx)
	content, diags := doc.render(values)
	return layout.restore(content), diags
}

func isThematicBreak(s string) bool {
	trimmed := strings.TrimRight(s, "\r\n")
	if trimmed == "" {
		return false
	}
	delim := trimmed[0]
	if delim != '-' && delim != '*' && delim != '_' {
		return false
	}

	count := 0
	for i := 0; i < len(trimmed); i++ {
		switch trimmed[i] {
		case delim:
			count++
		case ' ', '\t':
		default:
			return false
		}
	}
	return count >= 3
}

func markdownBlockFenceLine(line string) string {
	s := strings.TrimLeft(line, " \t")
	for {
		consumed := false

		for {
			trimmed := strings.TrimLeft(s, " \t")
			if trimmed == "" || trimmed[0] != '>' {
				s = trimmed
				break
			}
			s = trimmed[1:]
			if len(s) > 0 && s[0] == ' ' {
				s = s[1:]
			}
			consumed = true
		}

		if hasBulletPrefix(s) {
			s = strings.TrimLeft(s[2:], " \t")
			consumed = true
			continue
		}
		if hasOrderedPrefix(s) {
			idx := 0
			for idx < len(s) && s[idx] >= '0' && s[idx] <= '9' {
				idx++
			}
			if idx < len(s) && s[idx] == '.' {
				idx++
			}
			if idx < len(s) && s[idx] == ' ' {
				idx++
			}
			s = strings.TrimLeft(s[idx:], " \t")
			consumed = true
			continue
		}

		if !consumed {
			return s
		}
	}
}

func isIndentedCodeLine(line string) bool {
	if strings.TrimSpace(line) == "" {
		return false
	}

	width := 0
	for i := 0; i < len(line); i++ {
		switch line[i] {
		case ' ':
			width++
		case '\t':
			width += 4
		default:
			return width >= 4
		}
	}
	return width >= 4
}

// MarshalMarkdownWithTargetFallback renders markdown from the source template so new
// sections are included, while preserving existing target translations for entries
// not updated in the current run.
func MarshalMarkdownWithTargetFallback(sourceTemplate, targetTemplate []byte, values map[string]string, mdx bool) []byte {
	content, _ := MarshalMarkdownWithTargetFallbackDiagnostics(sourceTemplate, targetTemplate, values, mdx)
	return content
}

func MarshalMarkdownWithTargetFallbackDiagnostics(sourceTemplate, targetTemplate []byte, values map[string]string, mdx bool) ([]byte, MarkdownRenderDiagnostics) {
	source, _ := splitTextLayout(sourceTemplate)
	target, layout := splitTextLayout(targetTemplate)
	content, diags := renderMarkdownWithTargetFallback(source, target, values, mdx)
	return layout.restore(content), diags
}

func renderMarkdownWithTargetFallback(sourceTemplate, targetTemplate []byte, values map[string]string, mdx bool) ([]byte, MarkdownRenderDiagnostics) {
	sourceDoc, sourceEntries := parseMarkdownDocument(sourceTemplate, mdx)
	targetDoc, _ := parseMarkdownDocument(targetTemplate, mdx)
	targetContexts := targetDoc.keyContexts()
	targetPartUsed := make([]bool, len(targetDoc.parts))
	targetContextsByPath := indexMarkdownContextsByPath(targetContexts)
	targetCtxCursor := 0
	targetPartCursor := 0
	sourceContexts := sourceDoc.keyContexts()
	useStructuralPaths := len(sourceContexts) == len(targetContexts)
	sourceCtxIdx := 0
	var diags MarkdownRenderDiagnostics

	takeFallback := func(sourceCtx markdownKeyContext) (string, bool) {
		if useStructuralPaths {
			if idx, ok := selectMarkdownContextByPath(targetContexts, targetPartUsed, targetContextsByPath, sourceCtx.path); ok {
				targetPartUsed[targetContexts[idx].partIndex] = true
				if idx >= targetCtxCursor {
					targetCtxCursor = idx + 1
				}
				if targetContexts[idx].partIndex+1 > targetPartCursor {
					targetPartCursor = targetContexts[idx].partIndex + 1
				}
				return targetContexts[idx].text, true
			}
		}
		if idx, ok := selectMarkdownContextCandidate(targetContexts, targetPartUsed, sourceCtx, targetCtxCursor, sourceCtxIdx, len(sourceContexts)); ok {
			targetPartUsed[targetContexts[idx].partIndex] = true
			if idx >= targetCtxCursor {
				targetCtxCursor = idx + 1
			}
			if targetContexts[idx].partIndex+1 > targetPartCursor {
				targetPartCursor = targetContexts[idx].partIndex + 1
			}
			return targetContexts[idx].text, true
		}
		for _, startAt := range []int{targetPartCursor, 0} {
			if fallback, nextPartCursor, ok := takeMarkdownFallbackSpan(targetDoc, targetPartUsed, startAt, sourceCtx); ok {
				targetPartCursor = nextPartCursor
				return fallback, true
			}
		}
		for i := targetCtxCursor; i < len(targetContexts); i++ {
			if targetPartUsed[targetContexts[i].partIndex] {
				continue
			}
			targetPartUsed[targetContexts[i].partIndex] = true
			targetCtxCursor = i + 1
			if targetContexts[i].partIndex+1 > targetPartCursor {
				targetPartCursor = targetContexts[i].partIndex + 1
			}
			return targetContexts[i].text, true
		}
		for i := 0; i < len(targetContexts); i++ {
			if targetPartUsed[targetContexts[i].partIndex] {
				continue
			}
			targetPartUsed[targetContexts[i].partIndex] = true
			if i >= targetCtxCursor {
				targetCtxCursor = i + 1
			}
			if targetContexts[i].partIndex+1 > targetPartCursor {
				targetPartCursor = targetContexts[i].partIndex + 1
			}
			return targetContexts[i].text, true
		}
		return "", false
	}

	var b strings.Builder
	for _, part := range sourceDoc.parts {
		if part.key == "" {
			b.WriteString(part.literal)
			continue
		}

		if v, ok := values[part.key]; ok {
			b.WriteString(renderMarkdownPartWithDiagnostics(part, v, &diags, false))
			sourceCtxIdx++
			continue
		}

		// Only consume fallback translations for keys that are part of source extraction.
		// This avoids injecting fallback text into non-translatable structural segments.
		if _, ok := sourceEntries[part.key]; ok && sourceCtxIdx < len(sourceContexts) {
			if fallback, ok := takeFallback(sourceContexts[sourceCtxIdx]); ok {
				b.WriteString(renderMarkdownPartWithDiagnostics(part, fallback, &diags, true))
				sourceCtxIdx++
				continue
			}
		}
		if sourceCtxIdx < len(sourceContexts) {
			sourceCtxIdx++
		}
		b.WriteString(renderMarkdownPartWithDiagnostics(part, part.source, &diags, true))
	}

	return []byte(b.String()), diags
}

// AlignMarkdownTargetToSource maps translated target segments back to source-derived markdown keys.
// This is useful for status/reporting where source key identity must remain stable across locales.
func AlignMarkdownTargetToSource(sourceTemplate, targetTemplate []byte, mdx bool) map[string]string {
	return ParseMarkdownDocument(sourceTemplate, mdx).AlignTarget(targetTemplate)
}

func alignMarkdownFallback(sourceDoc markdownDocument, sourceEntries map[string]string, targetDoc markdownDocument) map[string]string {
	targetContexts := targetDoc.keyContexts()
	targetPartUsed := make([]bool, len(targetDoc.parts))
	targetContextsByPath := indexMarkdownContextsByPath(targetContexts)
	targetCtxCursor := 0
	targetPartCursor := 0
	sourceContexts := sourceDoc.keyContexts()
	useStructuralPaths := len(sourceContexts) == len(targetContexts)
	sourceCtxIdx := 0
	aligned := make(map[string]string, len(sourceEntries))

	takeFallback := func(sourceCtx markdownKeyContext) (string, bool) {
		if useStructuralPaths {
			if idx, ok := selectMarkdownContextByPath(targetContexts, targetPartUsed, targetContextsByPath, sourceCtx.path); ok {
				targetPartUsed[targetContexts[idx].partIndex] = true
				if idx >= targetCtxCursor {
					targetCtxCursor = idx + 1
				}
				if targetContexts[idx].partIndex+1 > targetPartCursor {
					targetPartCursor = targetContexts[idx].partIndex + 1
				}
				return targetContexts[idx].text, true
			}
		}
		if idx, ok := selectMarkdownContextCandidate(targetContexts, targetPartUsed, sourceCtx, targetCtxCursor, sourceCtxIdx, len(sourceContexts)); ok {
			targetPartUsed[targetContexts[idx].partIndex] = true
			if idx >= targetCtxCursor {
				targetCtxCursor = idx + 1
			}
			if targetContexts[idx].partIndex+1 > targetPartCursor {
				targetPartCursor = targetContexts[idx].partIndex + 1
			}
			return targetContexts[idx].text, true
		}
		for _, startAt := range []int{targetPartCursor, 0} {
			if fallback, nextPartCursor, ok := takeMarkdownFallbackSpan(targetDoc, targetPartUsed, startAt, sourceCtx); ok {
				targetPartCursor = nextPartCursor
				return fallback, true
			}
		}
		for i := targetCtxCursor; i < len(targetContexts); i++ {
			if targetPartUsed[targetContexts[i].partIndex] {
				continue
			}
			targetPartUsed[targetContexts[i].partIndex] = true
			targetCtxCursor = i + 1
			if targetContexts[i].partIndex+1 > targetPartCursor {
				targetPartCursor = targetContexts[i].partIndex + 1
			}
			return targetContexts[i].text, true
		}
		for i := range targetContexts {
			if targetPartUsed[targetContexts[i].partIndex] {
				continue
			}
			targetPartUsed[targetContexts[i].partIndex] = true
			if i >= targetCtxCursor {
				targetCtxCursor = i + 1
			}
			if targetContexts[i].partIndex+1 > targetPartCursor {
				targetPartCursor = targetContexts[i].partIndex + 1
			}
			return targetContexts[i].text, true
		}
		return "", false
	}

	for _, part := range sourceDoc.parts {
		if part.key == "" {
			continue
		}

		// Only consume fallback translations for keys that are part of source extraction.
		// This avoids injecting fallback text into non-translatable structural segments.
		if _, ok := sourceEntries[part.key]; ok && sourceCtxIdx < len(sourceContexts) {
			if fallback, ok := takeFallback(sourceContexts[sourceCtxIdx]); ok {
				aligned[part.key] = renderMarkdownPartWithDiagnostics(part, fallback, nil, true)
				sourceCtxIdx++
				continue
			}
		}
		if sourceCtxIdx < len(sourceContexts) {
			sourceCtxIdx++
		}
		if _, ok := sourceEntries[part.key]; ok {
			aligned[part.key] = ""
		}
	}

	return aligned
}

func indexMarkdownContextsByPath(targetContexts []markdownKeyContext) map[string][]int {
	indexed := make(map[string][]int, len(targetContexts))
	for i := range targetContexts {
		if targetContexts[i].path == "" {
			continue
		}
		indexed[targetContexts[i].path] = append(indexed[targetContexts[i].path], i)
	}
	return indexed
}

func selectMarkdownContextByPath(targetContexts []markdownKeyContext, targetPartUsed []bool, indexed map[string][]int, path string) (int, bool) {
	if path == "" {
		return 0, false
	}
	for _, idx := range indexed[path] {
		if targetPartUsed[targetContexts[idx].partIndex] {
			continue
		}
		return idx, true
	}
	return 0, false
}

func selectMarkdownContextCandidate(targetContexts []markdownKeyContext, targetPartUsed []bool, sourceCtx markdownKeyContext, targetCtxCursor, sourceCtxIdx, sourceTotal int) (int, bool) {
	best := -1
	bestScore := math.MaxFloat64
	for i := range targetContexts {
		if targetPartUsed[targetContexts[i].partIndex] {
			continue
		}
		if targetContexts[i].prevLiteral != sourceCtx.prevLiteral || targetContexts[i].nextLiteral != sourceCtx.nextLiteral {
			continue
		}
		score := markdownRelativeIndexDistance(i, len(targetContexts), sourceCtxIdx, sourceTotal)
		if i < targetCtxCursor {
			score += 0.25
		}
		if score < bestScore {
			best = i
			bestScore = score
		}
	}
	if best < 0 {
		return 0, false
	}
	return best, true
}

func markdownRelativeIndexDistance(targetIdx, targetTotal, sourceIdx, sourceTotal int) float64 {
	if targetTotal <= 1 || sourceTotal <= 1 {
		return 0
	}
	targetPos := float64(targetIdx) / float64(targetTotal-1)
	sourcePos := float64(sourceIdx) / float64(sourceTotal-1)
	return math.Abs(targetPos - sourcePos)
}

func takeMarkdownFallbackSpan(targetDoc markdownDocument, targetPartUsed []bool, startAt int, sourceCtx markdownKeyContext) (string, int, bool) {
	findSpan := func(searchStart int) (int, int, bool) {
		start := searchStart
		if sourceCtx.prevLiteral != "" {
			foundPrev := false
			for i := searchStart; i < len(targetDoc.parts); i++ {
				part := targetDoc.parts[i]
				if part.key == "" && part.literal == sourceCtx.prevLiteral {
					start = i + 1
					foundPrev = true
					break
				}
			}
			if !foundPrev {
				return 0, 0, false
			}
		}

		end := len(targetDoc.parts)
		if sourceCtx.nextLiteral != "" {
			foundNext := false
			for i := start; i < len(targetDoc.parts); i++ {
				part := targetDoc.parts[i]
				if part.key == "" && part.literal == sourceCtx.nextLiteral {
					end = i
					foundNext = true
					break
				}
			}
			if !foundNext {
				return 0, 0, false
			}
		} else {
			for i := start; i < len(targetDoc.parts); i++ {
				part := targetDoc.parts[i]
				if part.key == "" {
					end = i
					break
				}
			}
		}

		if end <= start {
			return 0, 0, false
		}

		for i := start; i < end; i++ {
			if targetPartUsed[i] {
				return 0, 0, false
			}
		}
		return start, end, true
	}

	spanStart, spanEnd, ok := findSpan(startAt)
	if !ok {
		return "", startAt, false
	}

	var b strings.Builder
	for i := spanStart; i < spanEnd; i++ {
		targetPartUsed[i] = true
		if targetDoc.parts[i].key == "" {
			b.WriteString(targetDoc.parts[i].literal)
			continue
		}
		b.WriteString(renderMarkdownPart(targetDoc.parts[i], targetDoc.parts[i].source))
	}

	nextCursor := startAt
	if spanEnd > nextCursor {
		nextCursor = spanEnd
	}
	return b.String(), nextCursor, true
}
