package translationfileparser

import (
	"encoding/json"
	"math"
	"regexp"
	"strconv"
	"strings"
)

const maxIngestEntryLength = 100_000

// IngestEntry is a parsed translation entry with optional import metadata.
type IngestEntry struct {
	Text        string
	MaxLength   int
	Fingerprint string
	Path        string
	Kind        string
	Format      string
	Context     string
	// InlineTags names what each Office placeholder in Text stands for, such as <b> or
	// <drawing/>, by placeholder name.
	InlineTags map[string]string
	// Position is the entry's place in the file, counted from 1, so the editor can show
	// strings in reading order. 0 when the format does not report one.
	Position int
	// Plural is set when the entry is one form of a plural message, such as an Android
	// <plurals> item.
	Plural *PluralForm
}

var maxLengthCommentPattern = regexp.MustCompile(`(?i)(?:max[\s._-]?length|character[\s._-]?limit|hl:max-length)\s*[:=]\s*(\d+)`)

// ParseMaxLengthFromComment extracts a positive max-length limit from translator comments.
func ParseMaxLengthFromComment(comment string) (int, bool) {
	comment = strings.TrimSpace(comment)
	if comment == "" {
		return 0, false
	}

	match := maxLengthCommentPattern.FindStringSubmatch(comment)
	if len(match) < 2 {
		return 0, false
	}

	value, err := strconv.Atoi(match[1])
	if err != nil || value <= 0 || value > maxIngestEntryLength {
		return 0, false
	}

	return value, true
}

func positiveIntFromJSONValue(raw any) (int, bool) {
	switch typed := raw.(type) {
	case json.Number:
		parsed, err := typed.Int64()
		if err != nil || parsed <= 0 || parsed > maxIngestEntryLength {
			return 0, false
		}
		return int(parsed), true
	case float64:
		if typed <= 0 || typed > maxIngestEntryLength || math.Trunc(typed) != typed {
			return 0, false
		}
		return int(typed), true
	case int:
		if typed <= 0 || typed > maxIngestEntryLength {
			return 0, false
		}
		return typed, true
	case int64:
		if typed <= 0 || typed > maxIngestEntryLength {
			return 0, false
		}
		return int(typed), true
	default:
		return 0, false
	}
}

func maxLengthFromObjectFields(obj map[string]any) (int, bool) {
	for _, field := range []string{"maxLength", "characterLimit"} {
		raw, ok := obj[field]
		if !ok || raw == nil {
			continue
		}
		if value, ok := positiveIntFromJSONValue(raw); ok {
			return value, true
		}
	}
	return 0, false
}

// IngestEntriesFromStringMap wraps plain key/value parser output as ingest entries.
func IngestEntriesFromStringMap(values map[string]string) map[string]IngestEntry {
	if len(values) == 0 {
		return nil
	}

	out := make(map[string]IngestEntry, len(values))
	for key, text := range values {
		out[key] = IngestEntry{Text: text}
	}
	return out
}

func applyMaxLengthByKey(entries map[string]IngestEntry, maxLengthByKey map[string]int) map[string]IngestEntry {
	if len(maxLengthByKey) == 0 {
		return entries
	}

	out := make(map[string]IngestEntry, len(entries))
	for key, entry := range entries {
		if maxLength, ok := maxLengthByKey[key]; ok && maxLength > 0 {
			entry.MaxLength = maxLength
		}
		out[key] = entry
	}
	return out
}

// applyPositionsByKeyOrder numbers the entries in the order of keys, from 1. Keys that are
// not entries are passed over; entries missing from keys keep no position.
func applyPositionsByKeyOrder(entries map[string]IngestEntry, keys []string) map[string]IngestEntry {
	position := 0
	for _, key := range keys {
		entry, ok := entries[key]
		if !ok || entry.Position > 0 {
			continue
		}
		position++
		entry.Position = position
		entries[key] = entry
	}
	return entries
}

func joinParserContext(parts ...string) string {
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		if text := strings.TrimSpace(part); text != "" {
			out = append(out, text)
		}
	}
	return strings.Join(out, "\n")
}

func applyContextByKey(entries map[string]IngestEntry, contextByKey map[string]string) map[string]IngestEntry {
	if len(contextByKey) == 0 {
		return entries
	}

	out := make(map[string]IngestEntry, len(entries))
	for key, entry := range entries {
		if context := strings.TrimSpace(contextByKey[key]); context != "" {
			entry.Context = context
		}
		out[key] = entry
	}
	return out
}
