package editor_export

import (
	"encoding/xml"
	"errors"
	"io"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"
)

var utf8BOM = []byte{0xEF, 0xBB, 0xBF}

const (
	// XMLDocumentOverheadBytes covers the XML declaration, format wrappers,
	// and closing tags in TMX and XLIFF documents.
	XMLDocumentOverheadBytes = 300

	// XMLTranslationUnitBytes covers one unit's tags plus typical key,
	// locale, source, and target text.
	XMLTranslationUnitBytes = 250
)

var internalSegmentPlaceholderPattern = regexp.MustCompile("\x1eHL[A-Z]+PH_[A-Z0-9_]+_\\d+\x1f")

// internalSegmentPlaceholderNamePattern matches a placeholder's name: the
// marker without its \x1e and \x1f delimiters. Exports carry the name so an
// import can rebuild the exact marker.
var internalSegmentPlaceholderNamePattern = regexp.MustCompile(`^HL[A-Z]+PH_[A-Z0-9_]+_\d+$`)

// readablePlaceholderPattern matches the {HL…PH_…} form that CSV and XLSX
// exports write in place of internal markers.
var readablePlaceholderPattern = regexp.MustCompile(`\{(HL[A-Z]+PH_[A-Z0-9_]+_\d+)\}`)

var xmlReplacer = strings.NewReplacer(
	"&", "&amp;",
	"<", "&lt;",
	">", "&gt;",
	"\"", "&quot;",
	"'", "&apos;",
)

func isInvalidXMLCharacter(r rune) bool {
	if r == 0x9 || r == 0xA || r == 0xD {
		return false
	}
	if r >= 0x20 && r != 0xFFFE && r != 0xFFFF {
		return false
	}
	return true
}

func sanitizeInvalidXMLCharacters(value string) string {
	if value == "" {
		return value
	}
	hasInvalid := false
	for _, r := range value {
		if isInvalidXMLCharacter(r) {
			hasInvalid = true
			break
		}
	}
	if !hasInvalid && utf8.ValidString(value) {
		return value
	}

	var builder strings.Builder
	builder.Grow(len(value))
	for _, r := range value {
		if isInvalidXMLCharacter(r) {
			continue
		}
		builder.WriteRune(r)
	}
	return builder.String()
}

func stripInternalSegmentPlaceholders(value string) string {
	if value == "" || !strings.Contains(value, "\x1eHL") {
		return value
	}
	return internalSegmentPlaceholderPattern.ReplaceAllString(value, "")
}

// InlineTagsMatch reports whether target carries exactly the internal inline
// tag markers of source, each as often. File renderers fall back to the source
// text when they do not, so an import should not save such a translation.
func InlineTagsMatch(source, target string) bool {
	hasSource := strings.Contains(source, "\x1eHL")
	hasTarget := strings.Contains(target, "\x1eHL")
	if !hasSource && !hasTarget {
		return true
	}
	expected := map[string]int{}
	for _, marker := range internalSegmentPlaceholderPattern.FindAllString(source, -1) {
		expected[marker]++
	}
	actual := map[string]int{}
	for _, marker := range internalSegmentPlaceholderPattern.FindAllString(target, -1) {
		actual[marker]++
	}
	if len(expected) != len(actual) {
		return false
	}
	for marker, count := range expected {
		if actual[marker] != count {
			return false
		}
	}
	return true
}

// placeholderName returns a marker's name: the marker without its delimiters.
func placeholderName(marker string) string {
	return marker[1 : len(marker)-1]
}

// placeholderMarker rebuilds the internal marker for a placeholder name.
func placeholderMarker(name string) string {
	return "\x1e" + name + "\x1f"
}

// readableInternalSegmentPlaceholders writes each internal marker as the tag
// it stands for when tags has it, and as {name} otherwise, so spreadsheet
// exports show inline tags. restoreSpreadsheetPlaceholders reverses it.
func readableInternalSegmentPlaceholders(value string, tags map[string]string) string {
	if value == "" || !strings.Contains(value, "\x1eHL") {
		return value
	}
	return internalSegmentPlaceholderPattern.ReplaceAllStringFunc(value, func(marker string) string {
		name := placeholderName(marker)
		if tag, ok := tags[name]; ok {
			return tag
		}
		return "{" + name + "}"
	})
}

// restoreSpreadsheetPlaceholders turns a spreadsheet cell back into internal
// markers: {name} always, and each tag in tags, in the order the placeholders
// that share it are numbered. A tag used more often than the source has it
// stays text.
func restoreSpreadsheetPlaceholders(value string, tags map[string]string) string {
	value = restoreReadableSegmentPlaceholders(value)
	if len(tags) == 0 || value == "" {
		return value
	}
	namesByTag := make(map[string][]string, len(tags))
	for name, tag := range tags {
		if tag == "" || !internalSegmentPlaceholderNamePattern.MatchString(name) {
			continue
		}
		namesByTag[tag] = append(namesByTag[tag], name)
	}
	if len(namesByTag) == 0 {
		return value
	}
	literals := make([]string, 0, len(namesByTag))
	for tag, names := range namesByTag {
		sort.Slice(names, func(i, j int) bool { return placeholderIndex(names[i]) < placeholderIndex(names[j]) })
		literals = append(literals, tag)
	}
	// Longest first, so <a href="/x"> is not read as a shorter tag that starts it.
	sort.Slice(literals, func(i, j int) bool {
		if len(literals[i]) != len(literals[j]) {
			return len(literals[i]) > len(literals[j])
		}
		return literals[i] < literals[j]
	})

	var builder strings.Builder
	builder.Grow(len(value))
	for pos := 0; pos < len(value); {
		matched := false
		for _, literal := range literals {
			names := namesByTag[literal]
			if len(names) == 0 || !strings.HasPrefix(value[pos:], literal) {
				continue
			}
			builder.WriteString(placeholderMarker(names[0]))
			namesByTag[literal] = names[1:]
			pos += len(literal)
			matched = true
			break
		}
		if !matched {
			builder.WriteByte(value[pos])
			pos++
		}
	}
	return builder.String()
}

// restoreReadableSegmentPlaceholders turns {name} back into internal markers.
func restoreReadableSegmentPlaceholders(value string) string {
	if !strings.Contains(value, "{HL") {
		return value
	}
	return readablePlaceholderPattern.ReplaceAllStringFunc(value, func(match string) string {
		return placeholderMarker(match[1 : len(match)-1])
	})
}

// escapeXMLInline escapes element text and writes each internal marker as an
// XLIFF 1.2 placeholder whose id is the marker name: <ph> holding the tag when
// tags has it, <x/> otherwise. CAT tools protect both as tags, and
// readXMLElementInner maps them back to the marker.
func escapeXMLInline(value string, tags map[string]string) string {
	if value == "" || !strings.Contains(value, "\x1eHL") {
		return escapeXML(value)
	}
	var builder strings.Builder
	builder.Grow(len(value) + 64)
	pos := 0
	for _, match := range internalSegmentPlaceholderPattern.FindAllStringIndex(value, -1) {
		builder.WriteString(escapeXML(value[pos:match[0]]))
		name := placeholderName(value[match[0]:match[1]])
		if tag, ok := tags[name]; ok {
			builder.WriteString(`<ph id="`)
			builder.WriteString(name)
			builder.WriteString(`" ctype="x-hl-inline">`)
			builder.WriteString(escapeXML(tag))
			builder.WriteString(`</ph>`)
		} else {
			builder.WriteString(`<x id="`)
			builder.WriteString(name)
			builder.WriteString(`" ctype="x-hl-inline" equiv-text="{`)
			builder.WriteString(name)
			builder.WriteString(`}"/>`)
		}
		pos = match[1]
	}
	builder.WriteString(escapeXML(value[pos:]))
	return builder.String()
}

// tmxPlaceholderTypePrefix starts the type of a TMX <ph> that stands for an
// internal marker: type="x-HLHTPH_…_0". TMX keeps user-defined types under x-.
const tmxPlaceholderTypePrefix = "x-"

// escapeTMXInline escapes segment text and writes each internal marker as a
// TMX 1.4 <ph> whose type carries the marker name and whose content is the tag
// (or {name} when tags lacks it). x pairs the same code in the source and
// target segments.
func escapeTMXInline(value string, tags map[string]string) string {
	if value == "" || !strings.Contains(value, "\x1eHL") {
		return escapeXML(value)
	}
	var builder strings.Builder
	builder.Grow(len(value) + 64)
	pos := 0
	for _, match := range internalSegmentPlaceholderPattern.FindAllStringIndex(value, -1) {
		builder.WriteString(escapeXML(value[pos:match[0]]))
		name := placeholderName(value[match[0]:match[1]])
		builder.WriteString(`<ph x="`)
		builder.WriteString(strconv.Itoa(placeholderIndex(name) + 1))
		builder.WriteString(`" type="`)
		builder.WriteString(tmxPlaceholderTypePrefix)
		builder.WriteString(name)
		builder.WriteString(`">`)
		if tag, ok := tags[name]; ok {
			builder.WriteString(escapeXML(tag))
		} else {
			builder.WriteString("{" + name + "}")
		}
		builder.WriteString(`</ph>`)
		pos = match[1]
	}
	builder.WriteString(escapeXML(value[pos:]))
	return builder.String()
}

// placeholderIndex returns the number after a placeholder name's last underscore.
func placeholderIndex(name string) int {
	index, _ := strconv.Atoi(name[strings.LastIndexByte(name, '_')+1:])
	return index
}

// inlinePlaceholderElementName reports whether an inline XLIFF or TMX element
// stands for an internal marker, and returns the marker's name. XLIFF carries
// the name in id; TMX in type, after x-.
func inlinePlaceholderElementName(start xml.StartElement) (string, bool) {
	switch xmlLocalName(start.Name) {
	case "x", "ph", "bx", "ex", "bpt", "ept", "it":
	default:
		return "", false
	}
	if id := strings.TrimSpace(xmlAttr(start, "id")); internalSegmentPlaceholderNamePattern.MatchString(id) {
		return id, true
	}
	if typ := strings.TrimSpace(xmlAttr(start, "type")); strings.HasPrefix(typ, tmxPlaceholderTypePrefix) {
		name := typ[len(tmxPlaceholderTypePrefix):]
		if internalSegmentPlaceholderNamePattern.MatchString(name) {
			return name, true
		}
	}
	return "", false
}

// InternalPlaceholderMarker returns the internal marker that an inline XLIFF
// or TMX element exported by this package stands for. Other TMX readers use it
// to restore inline tags; the caller skips the element's content.
func InternalPlaceholderMarker(start xml.StartElement) (string, bool) {
	name, ok := inlinePlaceholderElementName(start)
	if !ok {
		return "", false
	}
	return placeholderMarker(name), true
}

func stripBOM(body []byte) []byte {
	if len(body) >= 3 && body[0] == utf8BOM[0] && body[1] == utf8BOM[1] && body[2] == utf8BOM[2] {
		return body[3:]
	}
	return body
}

func xmlLocalName(name xml.Name) string {
	return strings.ToLower(name.Local)
}

func xmlAttr(start xml.StartElement, local string) string {
	want := strings.ToLower(local)
	for _, attr := range start.Attr {
		if strings.ToLower(attr.Name.Local) == want {
			return attr.Value
		}
	}
	return ""
}

func writeXMLAttributes(builder *strings.Builder, start xml.StartElement) {
	for _, attr := range start.Attr {
		builder.WriteByte(' ')
		if attr.Name.Space == "xmlns" {
			builder.WriteString("xmlns:")
			builder.WriteString(attr.Name.Local)
		} else if attr.Name.Local == "xmlns" && attr.Name.Space == "" {
			builder.WriteString("xmlns")
		} else if attr.Name.Space == "xml" || attr.Name.Space == "http://www.w3.org/XML/1998/namespace" {
			builder.WriteString("xml:")
			builder.WriteString(attr.Name.Local)
		} else {
			builder.WriteString(attr.Name.Local)
		}
		builder.WriteString(`="`)
		builder.WriteString(escapeXML(attr.Value))
		builder.WriteString(`"`)
	}
}

func writeXMLStart(builder *strings.Builder, start xml.StartElement, selfClosing bool) {
	builder.WriteByte('<')
	builder.WriteString(start.Name.Local)
	writeXMLAttributes(builder, start)
	if selfClosing {
		builder.WriteString("/>")
		return
	}
	builder.WriteByte('>')
}

type xmlStartFrame struct {
	start   xml.StartElement
	written bool
	// transparent frames (<mrk>) are never written: only their content is kept.
	transparent bool
}

func flushXMLOpenStarts(builder *strings.Builder, stack []xmlStartFrame) {
	for i := range stack {
		if stack[i].written || stack[i].transparent {
			continue
		}
		writeXMLStart(builder, stack[i].start, false)
		stack[i].written = true
	}
}

// readXMLElementInner consumes tokens until the current element's end tag and
// returns mixed content as CAT plain text: character data stays unescaped,
// <x/> and <ph> placeholders for internal markers become those markers again,
// and other nested inline tags are serialized so repaired <ph>/<g> markup
// round-trips.
func readXMLElementInner(decoder *xml.Decoder) (string, error) {
	var builder strings.Builder
	var stack []xmlStartFrame
	depth := 1
	for depth > 0 {
		token, err := decoder.Token()
		if err != nil {
			if errors.Is(err, io.EOF) {
				return builder.String(), io.ErrUnexpectedEOF
			}
			return "", err
		}
		switch t := token.(type) {
		case xml.StartElement:
			if name, ok := inlinePlaceholderElementName(t); ok {
				// An exported internal marker: restore it and drop the element.
				if err := decoder.Skip(); err != nil {
					if errors.Is(err, io.EOF) {
						return builder.String(), io.ErrUnexpectedEOF
					}
					return "", err
				}
				flushXMLOpenStarts(&builder, stack)
				builder.WriteString(placeholderMarker(name))
				continue
			}
			if xmlLocalName(t.Name) == "mrk" {
				// Segment and annotation markers wrap translatable text: keep the text, drop the marker.
				depth++
				stack = append(stack, xmlStartFrame{start: t, transparent: true})
				continue
			}
			depth++
			stack = append(stack, xmlStartFrame{start: t})
		case xml.EndElement:
			depth--
			if depth == 0 {
				continue
			}
			if len(stack) == 0 {
				continue
			}
			frame := stack[len(stack)-1]
			stack = stack[:len(stack)-1]
			if frame.transparent {
				continue
			}
			flushXMLOpenStarts(&builder, stack)
			if !frame.written {
				writeXMLStart(&builder, frame.start, true)
				continue
			}
			builder.WriteString("</")
			builder.WriteString(t.Name.Local)
			builder.WriteByte('>')
		case xml.CharData:
			if len(t) == 0 {
				continue
			}
			flushXMLOpenStarts(&builder, stack)
			builder.Write(t)
		}
	}
	return builder.String(), nil
}

func escapeXML(value string) string {
	safe := stripInternalSegmentPlaceholders(value)
	safe = sanitizeInvalidXMLCharacters(safe)
	// Performance optimization: xmlReplacer is pre-constructed at package level
	// to avoid rebuilding the replacer trie on every invocation.
	return xmlReplacer.Replace(safe)
}
