// Package segmentedit names the segments a translator makes by joining or splitting the
// segments a document parser produced, and folds their translations back into one value per
// parser key for export.
//
// A split segment reuses the SRX span keys (`<fileKey>#srx.<n>`), so export joins it back
// the way it joins sentences that SRX split. A joined segment covers whole neighbouring
// parser keys: its key lists them (`<k1>#join.<k2>#join.<k3>`) and its source text puts a
// join marker between theirs. A translation keeps the markers, and export cuts it at them
// back into one value per parser key, so each paragraph gets its own part.
package segmentedit

import (
	"regexp"
	"strconv"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/srx"
)

const (
	// JoinKeyInfix separates the parser keys of a joined segment's key.
	JoinKeyInfix = "#join."
	// joinMarkerPrefix opens a join marker: \x1eHLJNPH_0_<n>\x1f, the n-th join point.
	joinMarkerPrefix = "\x1eHLJNPH_0_"
	joinMarkerSuffix = "\x1f"
	// JoinMarkerTag is what a join marker stands for, shown by the editor like an inline tag.
	JoinMarkerTag = "¶"
	// markerSpace is the space SplitJoinedText drops beside a marker.
	markerSpace = " \t"
)

var joinMarkerPattern = regexp.MustCompile("\x1eHLJNPH_0_([0-9]+)\x1f")

// JoinKey is the key of the segment that joins keys, in reading order. It needs two or more.
func JoinKey(keys []string) string {
	return strings.Join(keys, JoinKeyInfix)
}

// SplitJoinKey returns the parser keys a joined segment's key lists, or ok false when key
// is not one.
func SplitJoinKey(key string) (keys []string, ok bool) {
	if !strings.Contains(key, JoinKeyInfix) {
		return nil, false
	}
	keys = strings.Split(key, JoinKeyInfix)
	for _, part := range keys {
		if part == "" {
			return nil, false
		}
	}
	return keys, len(keys) >= 2
}

// IsJoinKey reports whether key names a joined segment.
func IsJoinKey(key string) bool {
	_, ok := SplitJoinKey(key)
	return ok
}

// JoinMarker is the marker of the n-th join point of a joined segment, from 1.
func JoinMarker(n int) string {
	return joinMarkerPrefix + strconv.Itoa(n) + joinMarkerSuffix
}

// JoinMarkerName is JoinMarker without its delimiters: the name an inline tag map uses.
func JoinMarkerName(n int) string {
	return strings.TrimSuffix(strings.TrimPrefix(JoinMarker(n), "\x1e"), joinMarkerSuffix)
}

// IsJoinMarkerName reports whether name, from an inline tag map, names a join marker.
func IsJoinMarkerName(name string) bool {
	return strings.HasPrefix(name, strings.TrimPrefix(joinMarkerPrefix, "\x1e"))
}

// JoinText is the source text of a segment that joins texts: theirs, with a join marker
// between each two.
func JoinText(texts []string) string {
	var b strings.Builder
	for index, text := range texts {
		if index > 0 {
			b.WriteString(JoinMarker(index))
		}
		b.WriteString(text)
	}
	return b.String()
}

// JoinMarkerTags maps the name of each join marker of a segment joining count texts to what
// it stands for, so the editor shows the markers as tags.
func JoinMarkerTags(count int) map[string]string {
	tags := make(map[string]string, count-1)
	for n := 1; n < count; n++ {
		tags[JoinMarkerName(n)] = JoinMarkerTag
	}
	return tags
}

// SplitJoinedText cuts the translation of a segment joining count parser keys at its join
// markers. ok is false unless it has each marker 1..count-1 once, in order. Spaces and tabs
// next to a marker are dropped: a translator often types one around it, and each part becomes
// the whole text of its own paragraph.
func SplitJoinedText(text string, count int) (parts []string, ok bool) {
	parts, ok = SplitJoinedSource(text, count)
	if !ok {
		return nil, false
	}
	for index := range parts {
		if index > 0 {
			parts[index] = strings.TrimLeft(parts[index], markerSpace)
		}
		if index < len(parts)-1 {
			parts[index] = strings.TrimRight(parts[index], markerSpace)
		}
	}
	return parts, true
}

// SplitJoinedSource cuts a joined segment's source text back into its paragraphs' texts,
// exactly as JoinText put them together. ok is as for SplitJoinedText.
func SplitJoinedSource(text string, count int) (parts []string, ok bool) {
	matches := joinMarkerPattern.FindAllStringSubmatchIndex(text, -1)
	if count < 2 || len(matches) != count-1 {
		return nil, false
	}
	parts = make([]string, 0, count)
	cursor := 0
	for index, match := range matches {
		n, err := strconv.Atoi(text[match[2]:match[3]])
		if err != nil || n != index+1 {
			return nil, false
		}
		parts = append(parts, text[cursor:match[0]])
		cursor = match[1]
	}
	return append(parts, text[cursor:]), true
}

// JoinMarkerSpans returns the [start, end) byte range of each join marker in text, in order.
func JoinMarkerSpans(text string) [][2]int {
	matches := joinMarkerPattern.FindAllStringIndex(text, -1)
	spans := make([][2]int, len(matches))
	for index, match := range matches {
		spans[index] = [2]int{match[0], match[1]}
	}
	return spans
}

// StripJoinMarkers removes every join marker from text.
func StripJoinMarkers(text string) string {
	return joinMarkerPattern.ReplaceAllString(text, "")
}

// HasJoinMarker reports whether text has a join marker.
func HasJoinMarker(text string) bool {
	return strings.Contains(text, joinMarkerPrefix)
}

// ShiftJoinMarkers adds delta to every join marker's number in text (e.g. when appending an
// already-joined segment after another). Markers that would become non-positive are left alone.
func ShiftJoinMarkers(text string, delta int) string {
	if delta == 0 || !HasJoinMarker(text) {
		return text
	}
	matches := joinMarkerPattern.FindAllStringSubmatchIndex(text, -1)
	if len(matches) == 0 {
		return text
	}
	var b strings.Builder
	b.Grow(len(text))
	cursor := 0
	for _, match := range matches {
		b.WriteString(text[cursor:match[0]])
		n, err := strconv.Atoi(text[match[2]:match[3]])
		if err != nil || n+delta < 1 {
			b.WriteString(text[match[0]:match[1]])
		} else {
			b.WriteString(JoinMarker(n + delta))
		}
		cursor = match[1]
	}
	b.WriteString(text[cursor:])
	return b.String()
}

// ExpandJoinedValues replaces the value of each joined segment by one value per parser key
// it joins. A value that lost or reordered its join markers is dropped, so its paragraphs
// keep their source text rather than receive misplaced text. Other values pass through; a
// joined segment's part wins over a value its parser key may still have.
func ExpandJoinedValues(values map[string]string) map[string]string {
	hasJoin := false
	for key := range values {
		if IsJoinKey(key) {
			hasJoin = true
			break
		}
	}
	if !hasJoin {
		return values
	}
	expanded := make(map[string]string, len(values))
	for key, value := range values {
		if !IsJoinKey(key) {
			if _, set := expanded[key]; !set {
				expanded[key] = value
			}
		}
	}
	for key, value := range values {
		keys, ok := SplitJoinKey(key)
		if !ok {
			continue
		}
		parts, ok := SplitJoinedText(value, len(keys))
		if !ok {
			continue
		}
		for index, part := range parts {
			expanded[keys[index]] = part
		}
	}
	return expanded
}

// ExpandValues folds every edited segment's value back into one value per parser key:
// joined segments are cut at their markers, and split segments (SRX span keys, with their
// source text in sourceSpans) are joined. See srx.JoinSpanValues.
func ExpandValues(values, sourceSpans map[string]string) map[string]string {
	return srx.JoinSpanValues(ExpandJoinedValues(values), sourceSpans)
}
