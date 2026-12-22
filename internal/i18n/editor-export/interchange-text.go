package editor_export

import "strings"

// EscapeXMLText escapes text for an XML element or attribute. Characters XML cannot hold and
// internal inline-tag markers are left out.
func EscapeXMLText(value string) string {
	return escapeXML(value)
}

// EscapeXLIFF2Inline escapes XLIFF 2.0 segment text and writes each internal inline-tag marker as
// a <ph> whose id is the marker name. InternalPlaceholderMarker reverses it.
func EscapeXLIFF2Inline(value string) string {
	if !strings.Contains(value, "\x1eHL") {
		return escapeXML(value)
	}
	var builder strings.Builder
	builder.Grow(len(value) + 64)
	pos := 0
	for _, match := range internalSegmentPlaceholderPattern.FindAllStringIndex(value, -1) {
		builder.WriteString(escapeXML(value[pos:match[0]]))
		name := placeholderName(value[match[0]:match[1]])
		builder.WriteString(`<ph id="` + name + `" equiv="{` + name + `}"/>`)
		pos = match[1]
	}
	builder.WriteString(escapeXML(value[pos:]))
	return builder.String()
}

// ReadablePlaceholders writes each internal inline-tag marker as {name}, for spreadsheet cells.
func ReadablePlaceholders(value string) string {
	return readableInternalSegmentPlaceholders(value, nil)
}

// RestorePlaceholders reverses ReadablePlaceholders.
func RestorePlaceholders(value string) string {
	return restoreReadableSegmentPlaceholders(value)
}
