package translationfileparser

import "sort"

// EntriesOrderMetaKey holds, in `hl entries` output, the keys in the order the file has them,
// for formats that report it. Readers skip `__hl_` keys, so per-key values stay as they were.
const EntriesOrderMetaKey = "__hl_order"

// EntriesCommandOutputValue is the JSON shape emitted by `hl entries` for one key.
// Keys without metadata stay plain strings for backward compatibility.
type EntriesCommandOutputValue any

func ingestEntryNeedsObject(entry IngestEntry) bool {
	return entry.MaxLength > 0 ||
		entry.Fingerprint != "" ||
		entry.Path != "" ||
		entry.Kind != "" ||
		entry.Format != "" ||
		entry.Context != "" ||
		len(entry.InlineTags) > 0 ||
		entry.Plural != nil
}

func ingestEntryObject(entry IngestEntry) map[string]any {
	payload := map[string]any{
		"text": entry.Text,
	}
	if entry.MaxLength > 0 {
		payload["maxLength"] = entry.MaxLength
	}
	if entry.Fingerprint != "" {
		payload["fingerprint"] = entry.Fingerprint
	}
	if entry.Path != "" {
		payload["path"] = entry.Path
	}
	if entry.Kind != "" {
		payload["kind"] = entry.Kind
	}
	if entry.Format != "" {
		payload["format"] = entry.Format
	}
	if entry.Context != "" {
		payload["context"] = entry.Context
	}
	if len(entry.InlineTags) > 0 {
		payload["inlineTags"] = entry.InlineTags
	}
	if entry.Plural != nil {
		payload["plural"] = map[string]string{
			"base":     entry.Plural.Base,
			"category": entry.Plural.Category,
		}
	}
	return payload
}

// EncodeEntriesCommandOutput renders ingest entries for `hl entries` JSON output.
func EncodeEntriesCommandOutput(entries map[string]IngestEntry) map[string]EntriesCommandOutputValue {
	if len(entries) == 0 {
		return map[string]EntriesCommandOutputValue{}
	}

	out := make(map[string]EntriesCommandOutputValue, len(entries)+1)
	for key, entry := range entries {
		if ingestEntryNeedsObject(entry) {
			out[key] = ingestEntryObject(entry)
			continue
		}
		out[key] = entry.Text
	}
	if order := entriesInFileOrder(entries); len(order) > 0 {
		out[EntriesOrderMetaKey] = order
	}
	return out
}

// entriesInFileOrder lists the keys that have a position, in position order.
func entriesInFileOrder(entries map[string]IngestEntry) []string {
	keys := make([]string, 0, len(entries))
	for key, entry := range entries {
		if entry.Position > 0 {
			keys = append(keys, key)
		}
	}
	sort.Slice(keys, func(i, j int) bool {
		left, right := entries[keys[i]].Position, entries[keys[j]].Position
		if left != right {
			return left < right
		}
		return keys[i] < keys[j]
	})
	return keys
}
