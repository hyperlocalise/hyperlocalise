package translationfileparser

import (
	"fmt"
	"slices"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf16"
	"unicode/utf8"
)

// JavaPropertiesParser parses Java .properties localization files.
type JavaPropertiesParser struct{}

type propertiesEntry struct {
	key         string
	sourceValue string
	valueStart  int
	valueEnd    int
	comments    []string
	line        int
}

type propertiesDocument struct {
	template string
	entries  []propertiesEntry
	// latin1 is set when the file was not UTF-8 and was read as ISO-8859-1, the
	// encoding Java used for .properties files before Java 9.
	latin1 bool
	// escapeNonASCII is set when written values must keep the file ASCII-safe:
	// it was ISO-8859-1, or it is ASCII and spells characters as \uXXXX escapes.
	escapeNonASCII bool
}

type propertiesLogicalLine struct {
	text string
	// rawStart and rawEnd are the byte offsets of the logical line in the raw template.
	rawStart int
	rawEnd   int
	// boundaryRaw maps indices in text back to raw byte offsets in the template.
	// It is optional and can be nil if the logical line has no escaped/continued content.
	boundaryRaw []int
	line        int
}

func (p JavaPropertiesParser) Parse(content []byte) (map[string]string, error) {
	values, _, err := p.ParseWithContext(content)
	if err != nil {
		return nil, err
	}
	return values, nil
}

func (p JavaPropertiesParser) ParseWithContext(content []byte) (map[string]string, map[string]string, error) {
	doc, err := parseJavaPropertiesDocument(content)
	if err != nil {
		return nil, nil, err
	}

	values := make(map[string]string, len(doc.entries))
	// BOLT OPTIMIZATION: Pre-allocate context map to avoid re-allocations during extraction.
	contextByKey := make(map[string]string, len(doc.entries))
	for _, entry := range doc.entries {
		values[entry.key] = entry.sourceValue
		// BOLT OPTIMIZATION: Use formatPropertiesComments to avoid strings.Join allocations.
		if context := formatPropertiesComments(entry.comments); context != "" {
			contextByKey[entry.key] = context
		}
	}
	if len(contextByKey) == 0 {
		contextByKey = nil
	}
	return values, contextByKey, nil
}

// MarshalJavaProperties preserves comments, key order, and key separators while
// replacing value literals. New keys are appended in sorted order.
func MarshalJavaProperties(template []byte, values map[string]string) ([]byte, error) {
	doc, err := parseJavaPropertiesDocument(template)
	if err != nil {
		return nil, err
	}
	return doc.render(values), nil
}

func parseJavaPropertiesDocument(content []byte) (propertiesDocument, error) {
	latin1 := !utf8.Valid(content)
	var text string
	if latin1 {
		text = decodeLatin1(content)
	} else {
		text = string(content)
	}
	// Pre-allocate from a sampled count of plausible property lines, not every
	// physical newline. Blank- or comment-heavy files would otherwise reserve
	// an entry slot and map bucket per line.
	capHint := propertiesEntryCapHint(text)
	doc := propertiesDocument{
		template:       text,
		entries:        make([]propertiesEntry, 0, capHint),
		latin1:         latin1,
		escapeNonASCII: latin1 || (isASCII(content) && strings.Contains(text, `\u`)),
	}
	seen := make(map[string]int, capHint)
	var pendingComments []string
	currentLine := 1

	for pos := 0; pos < len(text); {
		contentStart, contentEnd, next := readPropertiesPhysicalLine(text, pos)
		rawLine := text[contentStart:contentEnd]
		first := firstPropertiesNonWhitespace(rawLine)
		if first >= len(rawLine) {
			pendingComments = nil
			if contentEnd < next {
				currentLine++
			}
			pos = next
			continue
		}
		if rawLine[first] == '#' || rawLine[first] == '!' {
			// BOLT OPTIMIZATION: Defer strings.TrimSpace to formatPropertiesComments to avoid redundant allocations.
			// Handle the common space after # and ! without fully trimming every line.
			comment := rawLine[first+1:]
			if len(comment) > 0 && (comment[0] == ' ' || comment[0] == '\t') {
				comment = comment[1:]
			}
			pendingComments = append(pendingComments, comment)
			if contentEnd < next {
				currentLine++
			}
			pos = next
			continue
		}

		logical, nextPos, lineCount, err := readPropertiesLogicalLine(text, pos, contentStart, contentEnd, next, currentLine)
		if err != nil {
			return propertiesDocument{}, err
		}
		entry, err := parseJavaPropertiesEntry(logical, pendingComments)
		if err != nil {
			return propertiesDocument{}, err
		}
		pendingComments = nil

		if previousLine, ok := seen[entry.key]; ok {
			return propertiesDocument{}, fmt.Errorf("line %d: duplicate properties key %q first defined on line %d", entry.line, entry.key, previousLine)
		}
		seen[entry.key] = entry.line
		doc.entries = append(doc.entries, entry)
		currentLine += lineCount
		pos = nextPos
	}

	return doc, nil
}

const (
	propertiesEntryCapHintSampleBytes = 8 << 10
	propertiesEntryCapHintMax         = 8 << 10
)

func propertiesEntryCapHint(text string) int {
	if len(text) == 0 {
		return 0
	}

	sample := propertiesEntrySample(text)
	candidates := countPlausiblePropertiesEntryLines(sample)
	if candidates == 0 {
		return 0
	}
	if len(sample) >= len(text) {
		return min(candidates, propertiesEntryCapHintMax)
	}

	estimated := int(int64(candidates) * int64(len(text)) / int64(len(sample)))
	if estimated < candidates {
		estimated = candidates
	}
	return min(estimated, propertiesEntryCapHintMax)
}

func propertiesEntrySample(text string) string {
	if len(text) <= propertiesEntryCapHintSampleBytes {
		return text
	}
	prefix := text[:propertiesEntryCapHintSampleBytes]
	if nl := strings.LastIndexAny(prefix, "\n\r"); nl >= 0 {
		return text[:nl+1]
	}
	return prefix
}

func countPlausiblePropertiesEntryLines(text string) int {
	count := 0
	for pos := 0; pos < len(text); {
		start, end, next := readPropertiesPhysicalLine(text, pos)
		if isPlausiblePropertiesEntryLine(text[start:end]) {
			count++
		}
		pos = next
	}
	return count
}

func isPlausiblePropertiesEntryLine(rawLine string) bool {
	first := firstPropertiesNonWhitespace(rawLine)
	return first < len(rawLine) && rawLine[first] != '#' && rawLine[first] != '!'
}

func parseJavaPropertiesEntry(line propertiesLogicalLine, comments []string) (propertiesEntry, error) {
	text := line.text
	pos := 0
	if strings.HasPrefix(text, "\ufeff") {
		pos = len("\ufeff")
	}
	pos = skipPropertiesWhitespace(text, pos)
	keyStart := pos
	keyEnd := -1
	escaped := false

	for pos < len(text) {
		ch := text[pos]
		if escaped {
			escaped = false
			pos++
			continue
		}
		if ch == '\\' {
			escaped = true
			pos++
			continue
		}
		if ch == '=' || ch == ':' {
			keyEnd = pos
			pos++
			break
		}
		if isPropertiesWhitespace(ch) {
			keyEnd = pos
			pos = skipPropertiesWhitespace(text, pos)
			if pos < len(text) && (text[pos] == '=' || text[pos] == ':') {
				pos++
			}
			break
		}
		pos++
	}
	if escaped {
		return propertiesEntry{}, fmt.Errorf("line %d: dangling escape in key", line.line)
	}
	if keyEnd < 0 {
		keyEnd = len(text)
		pos = len(text)
	}

	valueStart := skipPropertiesWhitespace(text, pos)
	key, err := decodeJavaPropertiesEscapes(text[keyStart:keyEnd])
	if err != nil {
		return propertiesEntry{}, fmt.Errorf("line %d: decode key: %w", line.line, err)
	}
	if key == "" {
		return propertiesEntry{}, fmt.Errorf("line %d: properties key must not be empty", line.line)
	}

	value, err := decodeJavaPropertiesEscapes(text[valueStart:])
	if err != nil {
		return propertiesEntry{}, fmt.Errorf("line %d: decode value for key %q: %w", line.line, key, err)
	}

	valueStartRaw := line.rawStart + valueStart
	if line.boundaryRaw != nil {
		valueStartRaw = line.boundaryRaw[valueStart]
	}

	// BOLT OPTIMIZATION: Guard slices.Clone to avoid heap allocation when comments is empty.
	var commentsClone []string
	if len(comments) > 0 {
		commentsClone = slices.Clone(comments)
	}

	return propertiesEntry{
		key:         key,
		sourceValue: value,
		valueStart:  valueStartRaw,
		valueEnd:    line.rawEnd,
		comments:    commentsClone,
		line:        line.line,
	}, nil
}

func (d propertiesDocument) render(values map[string]string) []byte {
	entries := d.entries

	var b strings.Builder
	b.Grow(len(d.template))
	seen := make(map[string]struct{}, len(values))
	cursor := 0
	for _, entry := range entries {
		if entry.valueStart < cursor || entry.valueStart > len(d.template) || entry.valueEnd > len(d.template) {
			continue
		}

		b.WriteString(d.template[cursor:entry.valueStart])
		if value, ok := values[entry.key]; ok && value != entry.sourceValue {
			seen[entry.key] = struct{}{}
			b.WriteString(d.encodeValue(value))
		} else {
			if ok {
				// An unchanged value keeps its own spelling: escapes, line
				// continuations and all.
				seen[entry.key] = struct{}{}
			}
			b.WriteString(d.template[entry.valueStart:entry.valueEnd])
		}
		cursor = entry.valueEnd
	}
	b.WriteString(d.template[cursor:])

	// BOLT OPTIMIZATION: If all keys in values were present in the template, bypass missing slice allocations.
	if len(seen) == len(values) {
		return d.encodeOutput(b.String())
	}

	missing := make([]string, 0, len(values)-len(seen))
	for key := range values {
		if _, ok := seen[key]; ok {
			continue
		}
		missing = append(missing, key)
	}
	slices.Sort(missing)
	if len(missing) == 0 {
		return d.encodeOutput(b.String())
	}

	rendered := b.String()
	var out strings.Builder
	out.WriteString(rendered)
	if rendered != "" && !strings.HasSuffix(rendered, "\n") && !strings.HasSuffix(rendered, "\r") {
		out.WriteByte('\n')
	}
	for _, key := range missing {
		out.WriteString(d.escapeForFile(encodeJavaPropertiesKey(key)))
		out.WriteByte('=')
		out.WriteString(d.encodeValue(values[key]))
		out.WriteByte('\n')
	}
	return d.encodeOutput(out.String())
}

// encodeValue escapes a value for this file, spelling non-ASCII characters as
// \uXXXX escapes when the file must stay ASCII-safe.
func (d propertiesDocument) encodeValue(value string) string {
	return d.escapeForFile(encodeJavaPropertiesValue(value))
}

// escapeForFile takes an already-escaped key or value and spells its non-ASCII
// characters as \uXXXX escapes when the file must stay ASCII-safe.
func (d propertiesDocument) escapeForFile(encoded string) string {
	if !d.escapeNonASCII || isASCII([]byte(encoded)) {
		return encoded
	}
	var b strings.Builder
	b.Grow(len(encoded) + 16)
	for _, r := range encoded {
		if r < utf8.RuneSelf {
			b.WriteRune(r)
			continue
		}
		writeJavaPropertiesUnicodeEscape(&b, r)
	}
	return b.String()
}

// encodeOutput writes the rendered file back in the encoding it was read in.
func (d propertiesDocument) encodeOutput(rendered string) []byte {
	if !d.latin1 {
		return []byte(rendered)
	}
	out := make([]byte, 0, len(rendered))
	var escaped strings.Builder
	for _, r := range rendered {
		// Template text came from ISO-8859-1 bytes and new keys and values are
		// escaped to ASCII, so every rune should fit in a byte. Escape anything
		// that does not rather than truncating it to its low byte.
		if r <= 0xFF {
			out = append(out, byte(r))
			continue
		}
		escaped.Reset()
		writeJavaPropertiesUnicodeEscape(&escaped, r)
		out = append(out, escaped.String()...)
	}
	return out
}

func decodeLatin1(content []byte) string {
	runes := make([]rune, len(content))
	for i, c := range content {
		runes[i] = rune(c)
	}
	return string(runes)
}

func isASCII(content []byte) bool {
	for _, c := range content {
		if c >= utf8.RuneSelf {
			return false
		}
	}
	return true
}

func readPropertiesLogicalLine(text string, start, contentStart, contentEnd, next int, lineNumber int) (propertiesLogicalLine, int, int, error) {
	continued := propertiesLineContinues(text[contentStart:contentEnd])

	// Fast-path: Single-line properties without continuations (the common case)
	// avoid strings.Builder and boundaryRaw slice allocations.
	if !continued {
		lineCount := 0
		if contentEnd < next {
			lineCount = 1
		}
		return propertiesLogicalLine{
			text:        text[contentStart:contentEnd],
			rawStart:    contentStart,
			rawEnd:      contentEnd,
			boundaryRaw: nil,
			line:        lineNumber,
		}, next, lineCount, nil
	}

	var b strings.Builder
	boundaryRaw := []int{contentStart}
	pos := start
	firstPhysicalLine := true
	lineCount := 0

	for {
		// Use the already-calculated physical line bounds for the first iteration
		// to avoid redundant scanning.
		var pStart, pEnd, pNext int
		if firstPhysicalLine {
			pStart, pEnd, pNext = contentStart, contentEnd, next
		} else {
			pStart, pEnd, pNext = readPropertiesPhysicalLine(text, pos)
		}

		if pEnd < pNext {
			lineCount++
		}

		appendStart := pStart
		if !firstPhysicalLine {
			appendStart = skipPropertiesPhysicalWhitespace(text, appendStart, pEnd)
		}
		appendEnd := pEnd
		continued := propertiesLineContinues(text[pStart:pEnd])
		if continued {
			appendEnd--
		}
		appendPropertiesRawSpan(&b, &boundaryRaw, text, appendStart, appendEnd)

		if !continued {
			return propertiesLogicalLine{
				text:        b.String(),
				rawStart:    start,
				rawEnd:      pEnd,
				boundaryRaw: boundaryRaw,
				line:        lineNumber,
			}, pNext, lineCount, nil
		}

		if pNext >= len(text) {
			// lineCount already includes this physical line's terminator when
			// the dangling backslash is followed by a newline. Report the
			// source line of the backslash, not the empty line after it.
			precedingTerminators := lineCount
			if pEnd < pNext {
				precedingTerminators--
			}
			errLine := lineNumber + precedingTerminators
			return propertiesLogicalLine{}, pNext, lineCount, fmt.Errorf("line %d: continuation escape at end of file", errLine)
		}

		pos = pNext
		firstPhysicalLine = false
	}
}

func readPropertiesPhysicalLine(text string, start int) (int, int, int) {
	// BOLT OPTIMIZATION: Use strings.IndexAny to skip ahead to the next newline
	// instead of byte-by-byte iteration.
	idx := strings.IndexAny(text[start:], "\n\r")
	if idx < 0 {
		return start, len(text), len(text)
	}
	end := start + idx
	i := end
	if i < len(text) {
		if text[i] == '\r' && i+1 < len(text) && text[i+1] == '\n' {
			i += 2
		} else {
			i++
		}
	}
	return start, end, i
}

func appendPropertiesRawSpan(b *strings.Builder, boundaryRaw *[]int, text string, start, end int) {
	for i := start; i < end; i++ {
		b.WriteByte(text[i])
		*boundaryRaw = append(*boundaryRaw, i+1)
	}
}

func propertiesLineContinues(raw string) bool {
	count := 0
	for i := len(raw) - 1; i >= 0 && raw[i] == '\\'; i-- {
		count++
	}
	return count%2 == 1
}

func firstPropertiesNonWhitespace(raw string) int {
	i := 0
	if strings.HasPrefix(raw, "\ufeff") {
		i = len("\ufeff")
	}
	for i < len(raw) && isPropertiesWhitespace(raw[i]) {
		i++
	}
	return i
}

func skipPropertiesWhitespace(s string, start int) int {
	i := start
	for i < len(s) && isPropertiesWhitespace(s[i]) {
		i++
	}
	return i
}

func skipPropertiesPhysicalWhitespace(s string, start, end int) int {
	i := start
	for i < end && isPropertiesWhitespace(s[i]) {
		i++
	}
	return i
}

func isPropertiesWhitespace(ch byte) bool {
	return ch == ' ' || ch == '\t' || ch == '\f'
}

func decodeJavaPropertiesEscapes(raw string) (string, error) {
	// Fast-path for strings without escapes. Clone so keys and values do not
	// retain the document-wide backing array after the source bytes are gone.
	if !strings.Contains(raw, "\\") {
		return strings.Clone(raw), nil
	}

	var b strings.Builder
	b.Grow(len(raw))
	for i := 0; i < len(raw); i++ {
		ch := raw[i]
		if ch != '\\' {
			b.WriteByte(ch)
			continue
		}
		i++
		if i >= len(raw) {
			return "", fmt.Errorf("dangling escape")
		}
		switch raw[i] {
		case 't':
			b.WriteByte('\t')
		case 'n':
			b.WriteByte('\n')
		case 'r':
			b.WriteByte('\r')
		case 'f':
			b.WriteByte('\f')
		case 'u':
			r, next, err := decodeJavaPropertiesUnicodeEscape(raw, i)
			if err != nil {
				return "", err
			}
			b.WriteRune(r)
			i = next
		default:
			b.WriteByte(raw[i])
		}
	}
	return b.String(), nil
}

func decodeJavaPropertiesUnicodeEscape(raw string, escapeIndex int) (rune, int, error) {
	if escapeIndex+4 >= len(raw) {
		return 0, escapeIndex, fmt.Errorf("invalid \\u escape")
	}
	value, err := strconv.ParseUint(raw[escapeIndex+1:escapeIndex+5], 16, 16)
	if err != nil {
		return 0, escapeIndex, fmt.Errorf("invalid \\u escape")
	}
	next := escapeIndex + 4
	r := rune(value)
	if !utf16.IsSurrogate(r) {
		return r, next, nil
	}
	if r < 0xD800 || r > 0xDBFF {
		return 0, escapeIndex, fmt.Errorf("invalid low surrogate without high surrogate")
	}
	if next+6 >= len(raw) || raw[next+1] != '\\' || raw[next+2] != 'u' {
		return 0, escapeIndex, fmt.Errorf("invalid surrogate pair")
	}
	nextValue, err := strconv.ParseUint(raw[next+3:next+7], 16, 16)
	if err != nil {
		return 0, escapeIndex, fmt.Errorf("invalid surrogate pair")
	}
	nextRune := rune(nextValue)
	if nextRune < 0xDC00 || nextRune > 0xDFFF {
		return 0, escapeIndex, fmt.Errorf("invalid surrogate pair")
	}
	return utf16.DecodeRune(r, nextRune), next + 6, nil
}

func encodeJavaPropertiesKey(s string) string {
	if s == "" {
		return ""
	}
	// BOLT OPTIMIZATION: Fast-path to avoid strings.Builder allocation and rune
	// scanning if no key characters require escaping.
	needsEscaping := false
	for _, r := range s {
		if r == ' ' || r == '\\' || r == '=' || r == ':' || r == '#' || r == '!' ||
			r == '\t' || r == '\n' || r == '\r' || r == '\f' || r < 0x20 || r > 0xFFFF {
			needsEscaping = true
			break
		}
	}
	if !needsEscaping {
		return s
	}

	var b strings.Builder
	b.Grow(len(s) + 4)
	for _, r := range s {
		switch r {
		case ' ':
			b.WriteString(`\ `)
		case '\\':
			b.WriteString(`\\`)
		case '=', ':', '#', '!':
			b.WriteByte('\\')
			b.WriteRune(r)
		case '\t':
			b.WriteString(`\t`)
		case '\n':
			b.WriteString(`\n`)
		case '\r':
			b.WriteString(`\r`)
		case '\f':
			b.WriteString(`\f`)
		default:
			if !writeJavaPropertiesEscapedRune(&b, r) {
				b.WriteRune(r)
			}
		}
	}
	return b.String()
}

func encodeJavaPropertiesValue(s string) string {
	if s == "" {
		return ""
	}
	// BOLT OPTIMIZATION: Fast-path to avoid strings.Builder allocation and rune
	// scanning if no value characters require escaping (including leading spaces).
	needsEscaping := false
	leadingSpace := true
	for _, r := range s {
		if r == ' ' {
			if leadingSpace {
				needsEscaping = true
				break
			}
		} else {
			leadingSpace = false
			if r == '\\' || r == '\t' || r == '\n' || r == '\r' || r == '\f' || r < 0x20 || r > 0xFFFF {
				needsEscaping = true
				break
			}
		}
	}
	if !needsEscaping {
		return s
	}

	var b strings.Builder
	b.Grow(len(s) + 4)
	leadingSpace = true
	for _, r := range s {
		switch r {
		case ' ':
			if leadingSpace {
				b.WriteString(`\ `)
			} else {
				b.WriteRune(r)
			}
			continue
		case '\\':
			b.WriteString(`\\`)
		case '\t':
			b.WriteString(`\t`)
		case '\n':
			b.WriteString(`\n`)
		case '\r':
			b.WriteString(`\r`)
		case '\f':
			b.WriteString(`\f`)
		default:
			if !writeJavaPropertiesEscapedRune(&b, r) {
				b.WriteRune(r)
			}
		}
		leadingSpace = false
	}
	return b.String()
}

// writeJavaPropertiesUnicodeEscape writes r as one \uXXXX escape, or as a
// surrogate pair of escapes when it is outside the Basic Multilingual Plane.
func writeJavaPropertiesUnicodeEscape(b *strings.Builder, r rune) {
	if writeJavaPropertiesEscapedRune(b, r) {
		return
	}
	b.WriteString(`\u`)
	b.WriteByte(hexDigits[(r>>12)&0xF])
	b.WriteByte(hexDigits[(r>>8)&0xF])
	b.WriteByte(hexDigits[(r>>4)&0xF])
	b.WriteByte(hexDigits[r&0xF])
}

func writeJavaPropertiesEscapedRune(b *strings.Builder, r rune) bool {
	if r < 0x20 {
		// BOLT OPTIMIZATION: Use manual hex encoding instead of fmt.Fprintf to avoid reflection.
		b.WriteString(`\u`)
		b.WriteByte(hexDigits[(r>>12)&0xF])
		b.WriteByte(hexDigits[(r>>8)&0xF])
		b.WriteByte(hexDigits[(r>>4)&0xF])
		b.WriteByte(hexDigits[r&0xF])
		return true
	}
	if r > 0xFFFF {
		hi, lo := utf16.EncodeRune(r)
		// BOLT OPTIMIZATION: Use manual hex encoding instead of fmt.Fprintf to avoid reflection.
		b.WriteString(`\u`)
		b.WriteByte(hexDigits[(hi>>12)&0xF])
		b.WriteByte(hexDigits[(hi>>8)&0xF])
		b.WriteByte(hexDigits[(hi>>4)&0xF])
		b.WriteByte(hexDigits[hi&0xF])
		b.WriteString(`\u`)
		b.WriteByte(hexDigits[(lo>>12)&0xF])
		b.WriteByte(hexDigits[(lo>>8)&0xF])
		b.WriteByte(hexDigits[(lo>>4)&0xF])
		b.WriteByte(hexDigits[lo&0xF])
		return true
	}
	return false
}

func formatPropertiesComments(comments []string) string {
	if len(comments) == 0 {
		return ""
	}

	// Find the first and last lines that are not just whitespace.
	firstIdx := -1
	lastIdx := -1
	for i, comment := range comments {
		if strings.TrimSpace(comment) != "" {
			if firstIdx == -1 {
				firstIdx = i
			}
			lastIdx = i
		}
	}

	if firstIdx == -1 {
		return ""
	}

	// BOLT OPTIMIZATION: Fast-path for single non-empty comment to avoid strings.Builder.
	if firstIdx == lastIdx {
		return strings.TrimSpace(comments[firstIdx])
	}

	// BOLT OPTIMIZATION: Use strings.Builder to avoid intermediate slice and Join.
	var b strings.Builder
	// BOLT OPTIMIZATION: Pre-calculate total length to avoid re-allocations.
	totalLen := 0
	for i := firstIdx; i <= lastIdx; i++ {
		totalLen += len(comments[i]) + 1
	}
	b.Grow(totalLen)

	for i := firstIdx; i <= lastIdx; i++ {
		line := comments[i]
		if i == firstIdx {
			line = strings.TrimLeftFunc(line, unicode.IsSpace)
		}
		if i == lastIdx {
			line = strings.TrimRightFunc(line, unicode.IsSpace)
		}
		if i > firstIdx {
			b.WriteByte('\n')
		}
		b.WriteString(line)
	}

	return b.String()
}
