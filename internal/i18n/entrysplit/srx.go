package entrysplit

import (
	"fmt"
	"os"
	"sort"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/srx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

// CompileSpec loads a built-in SRX template or parses a project-relative SRX 2.0 file.
func CompileSpec(spec string) (*srx.Document, error) {
	spec = srx.NormalizeSpec(spec)
	if spec == "" {
		return nil, nil
	}
	if srx.IsNamedTemplate(spec) {
		return srx.LoadTemplate(strings.ToLower(spec))
	}

	content, err := os.ReadFile(spec)
	if err != nil {
		return nil, fmt.Errorf("read srx %q: %w", spec, err)
	}
	doc, err := srx.Parse(content)
	if err != nil {
		return nil, fmt.Errorf("compile srx %q: %w", spec, err)
	}
	return doc, nil
}

// ApplyToIngestEntries splits string values into SRX span keys before translation ingest.
func ApplyToIngestEntries(
	doc *srx.Document,
	sourcePath,
	parserMode,
	language string,
	entries map[string]translationfileparser.IngestEntry,
) (map[string]translationfileparser.IngestEntry, []string, error) {
	if doc == nil || len(entries) == 0 {
		return entries, nil, nil
	}
	if !srx.FormatSupports(sourcePath, parserMode) {
		return entries, []string{
			fmt.Sprintf("srx ignored for %s: format is already segmented or incompatible", sourcePath),
		}, nil
	}

	textByKey := make(map[string]string, len(entries))
	for key, entry := range entries {
		textByKey[key] = entry.Text
	}
	if reserved := srx.ReservedSpanKeys(textByKey); len(reserved) > 0 {
		return nil, nil, fmt.Errorf(
			"source %q has keys that collide with reserved srx span keys: %s",
			sourcePath,
			strings.Join(reserved, ", "),
		)
	}

	split := make(map[string]translationfileparser.IngestEntry, len(entries))
	// Each entry's place, with a span's index in its entry, so positions stay in reading order.
	order := make([]spanOrder, 0, len(entries))
	for key, entry := range entries {
		if srx.ShouldSkipValue(entry.Text, parserMode) {
			split[key] = entry
			order = append(order, spanOrder{key: key, position: entry.Position})
			continue
		}
		spans := doc.Segment(entry.Text, language)
		if len(spans) <= 1 {
			split[key] = entry
			order = append(order, spanOrder{key: key, position: entry.Position})
			continue
		}
		for index, span := range spans {
			spanKey := srx.SpanKey(key, index)
			order = append(order, spanOrder{key: spanKey, position: entry.Position, span: index})
			split[spanKey] = translationfileparser.IngestEntry{
				Text:        span.Text,
				MaxLength:   entry.MaxLength,
				Fingerprint: entry.Fingerprint,
				Path:        entry.Path,
				Kind:        entry.Kind,
				Format:      entry.Format,
				Context:     entry.Context,
				InlineTags:  inlineTagsIn(entry.InlineTags, span.Text),
			}
		}
	}
	renumberSpanPositions(split, order)
	return split, nil, nil
}

type spanOrder struct {
	key      string
	position int
	span     int
}

// renumberSpanPositions numbers the split entries from 1 in their entries' order, then span
// order. Entries without a position keep none.
func renumberSpanPositions(split map[string]translationfileparser.IngestEntry, order []spanOrder) {
	positioned := order[:0:0]
	for _, item := range order {
		if item.position > 0 {
			positioned = append(positioned, item)
		}
	}
	if len(positioned) == 0 {
		return
	}
	sort.Slice(positioned, func(i, j int) bool {
		if positioned[i].position != positioned[j].position {
			return positioned[i].position < positioned[j].position
		}
		if positioned[i].span != positioned[j].span {
			return positioned[i].span < positioned[j].span
		}
		return positioned[i].key < positioned[j].key
	})
	for index, item := range positioned {
		entry := split[item.key]
		entry.Position = index + 1
		split[item.key] = entry
	}
}

// inlineTagsIn keeps the inline tags whose placeholder appears in text, so each sentence
// carries only its own.
func inlineTagsIn(tags map[string]string, text string) map[string]string {
	var out map[string]string
	for name, tag := range tags {
		if !strings.Contains(text, "\x1e"+name+"\x1f") {
			continue
		}
		if out == nil {
			out = map[string]string{}
		}
		out[name] = tag
	}
	return out
}
