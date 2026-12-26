package translationfileparser

import (
	"maps"
	"slices"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentedit"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/srx"
)

// segmentEditFormats are the formats whose segments a translator can split and join.
var segmentEditFormats = []string{"docx", "pptx", "html", "markdown"}

// TestSegmentEditRoundTrip joins the file's first two segments, splits its third in two,
// translates the edited segments, and checks export writes each part into its own place.
func TestSegmentEditRoundTrip(t *testing.T) {
	formats := map[string]roundTripFormat{}
	for _, format := range roundTripFormats() {
		formats[format.name] = format
	}
	for _, name := range segmentEditFormats {
		format, ok := formats[name]
		if !ok {
			t.Fatalf("no round-trip sample for %s", name)
		}
		t.Run(name, func(t *testing.T) {
			template := format.sample(t)
			source, err := format.parse(template)
			if err != nil {
				t.Fatalf("parse sample: %v", err)
			}
			keys := keysInReadingOrder(t, format.path, template)
			if len(keys) < 3 {
				t.Fatalf("sample has %d segments, want at least 3", len(keys))
			}
			joined, splitKey := keys[:2], keys[2]
			head, tail, ok := splitAtMiddleSpace(source[splitKey])
			if !ok {
				t.Fatalf("segment %q has no space to split at: %q", splitKey, source[splitKey])
			}

			want := maps.Clone(source)
			for _, key := range append(slices.Clone(joined), splitKey) {
				want[key] = format.translation(key, source[key])
			}

			// The joined segment's translation keeps its marker, with the spaces a
			// translator types around it.
			values := map[string]string{
				segmentedit.JoinKey(joined): want[joined[0]] + " " + segmentedit.JoinMarker(1) + " " + want[joined[1]],
			}
			// The split segment's parts are translated apart: the first as is, the second
			// translated, so they join to the whole segment's translation.
			translatedTail := strings.TrimPrefix(want[splitKey], head)
			if translatedTail == want[splitKey] {
				t.Fatalf("translation of %q does not start with its first part", splitKey)
			}
			values[srx.SpanKey(splitKey, 0)] = head
			values[srx.SpanKey(splitKey, 1)] = translatedTail
			sourceSpans := map[string]string{
				srx.SpanKey(splitKey, 0): head,
				srx.SpanKey(splitKey, 1): tail,
			}

			out, err := format.marshal(template, segmentedit.ExpandValues(values, sourceSpans))
			if err != nil {
				t.Fatalf("marshal: %v", err)
			}
			assertRoundTripValues(t, format, out, want)
		})
	}
}

func keysInReadingOrder(t *testing.T, path string, content []byte) []string {
	t.Helper()
	entries, err := NewDefaultStrategy().ParseIngestEntriesWithOptions(path, content, "en", "en", ImportOptions{})
	if err != nil {
		t.Fatalf("parse ingest entries: %v", err)
	}
	keys := slices.Collect(maps.Keys(entries))
	slices.SortFunc(keys, func(a, b string) int {
		if diff := entries[a].Position - entries[b].Position; diff != 0 {
			return diff
		}
		return strings.Compare(a, b)
	})
	return keys
}

// splitAtMiddleSpace cuts text after the first space from its middle on that sits outside
// a placeholder, so each part keeps whole placeholders.
func splitAtMiddleSpace(text string) (head, tail string, ok bool) {
	inPlaceholder := false
	for index, r := range text {
		switch r {
		case '\x1e':
			inPlaceholder = true
		case '\x1f':
			inPlaceholder = false
		case ' ':
			if !inPlaceholder && index >= len(text)/2 && index+1 < len(text) {
				return text[:index+1], text[index+1:], true
			}
		}
	}
	return "", "", false
}
