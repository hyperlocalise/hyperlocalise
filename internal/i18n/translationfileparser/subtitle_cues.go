package translationfileparser

import (
	"path"
	"strconv"
	"strings"
)

// SubtitleCue is one translatable cue with its place on the timeline. Key is the string key
// the parser gives the cue, so cues with the same text stay apart.
type SubtitleCue struct {
	Key     string
	Text    string
	StartMs int
	EndMs   int
}

// TimedSubtitleKind reports the kind of a .srt or .vtt file.
func TimedSubtitleKind(sourcePath string) (SubtitleKind, bool) {
	switch strings.ToLower(path.Ext(sourcePath)) {
	case ".srt":
		return SubtitleSRT, true
	case ".vtt":
		return SubtitleVTT, true
	default:
		return 0, false
	}
}

// ParseSubtitleCues lists a SubRip or WebVTT file's cues in file order. A cue that ends
// before it starts is left out: it never shows.
func ParseSubtitleCues(content []byte, kind SubtitleKind) ([]SubtitleCue, error) {
	doc, err := parseSubtitleDocument(content, kind)
	if err != nil {
		return nil, err
	}
	cues := make([]SubtitleCue, 0, len(doc.entries))
	for _, entry := range doc.entries {
		from, to, ok := strings.Cut(entry.timing, "-->")
		if !ok {
			continue
		}
		start, startOK := subtitleTimestampMs(from)
		end, endOK := subtitleTimestampMs(to)
		if !startOK || !endOK || end <= start {
			continue
		}
		cues = append(cues, SubtitleCue{Key: entry.key, Text: entry.sourceValue, StartMs: start, EndMs: end})
	}
	return cues, nil
}

// subtitleTimestampMs reads [hours:]minutes:seconds[,.]fraction, ignoring cue settings after it.
func subtitleTimestampMs(value string) (int, bool) {
	fields := strings.Fields(value)
	if len(fields) == 0 {
		return 0, false
	}
	clock, fraction, ok := strings.Cut(strings.Replace(fields[0], ",", ".", 1), ".")
	if !ok || len(fraction) > 3 {
		return 0, false
	}
	seconds := 0
	for part := range strings.SplitSeq(clock, ":") {
		n, err := strconv.Atoi(part)
		// The bound keeps a damaged hour field from overflowing.
		if err != nil || n < 0 || n > 100_000 {
			return 0, false
		}
		seconds = seconds*60 + n
	}
	ms, err := strconv.Atoi((fraction + "000")[:3])
	if err != nil {
		return 0, false
	}
	return seconds*1000 + ms, true
}
