package segmentedit

import (
	"maps"
	"slices"
	"testing"
)

func TestJoinKeyRoundTrip(t *testing.T) {
	keys := []string{"word/document.xml#3", "word/document.xml#4", "word/document.xml#5"}
	got, ok := SplitJoinKey(JoinKey(keys))
	if !ok || !slices.Equal(got, keys) {
		t.Fatalf("SplitJoinKey(JoinKey(%q)) = %q, %v", keys, got, ok)
	}
	for _, key := range []string{"word/document.xml#3", "md.0.1#srx.2", "#join.a", "a#join."} {
		if IsJoinKey(key) {
			t.Errorf("IsJoinKey(%q) = true", key)
		}
	}
}

func TestSplitJoinedText(t *testing.T) {
	texts := []string{"The quick brown", "fox jumps", "over the dog."}
	got, ok := SplitJoinedText(JoinText(texts), len(texts))
	if !ok || !slices.Equal(got, texts) {
		t.Fatalf("SplitJoinedText(JoinText) = %q, %v", got, ok)
	}

	spaced := "Le renard " + JoinMarker(1) + "\tsaute " + JoinMarker(2) + "  par-dessus."
	got, ok = SplitJoinedText(spaced, 3)
	if want := []string{"Le renard", "saute", "par-dessus."}; !ok || !slices.Equal(got, want) {
		t.Fatalf("SplitJoinedText(%q) = %q, %v; want %q", spaced, got, ok, want)
	}

	for name, text := range map[string]string{
		"marker missing":    "Le renard " + JoinMarker(1) + " saute par-dessus.",
		"markers reordered": "a" + JoinMarker(2) + "b" + JoinMarker(1) + "c",
		"marker repeated":   "a" + JoinMarker(1) + "b" + JoinMarker(1) + "c",
	} {
		if parts, ok := SplitJoinedText(text, 3); ok {
			t.Errorf("%s: SplitJoinedText(%q) = %q, want not ok", name, text, parts)
		}
	}
}

func TestExpandJoinedValues(t *testing.T) {
	joined := JoinKey([]string{"p#1", "p#2"})
	got := ExpandJoinedValues(map[string]string{
		joined: "Bonjour " + JoinMarker(1) + " le monde",
		"p#3":  "Fin",
		// A stale value for a joined key loses to the joined segment's part.
		"p#2": "stale",
	})
	want := map[string]string{"p#1": "Bonjour", "p#2": "le monde", "p#3": "Fin"}
	if !maps.Equal(got, want) {
		t.Fatalf("ExpandJoinedValues = %q, want %q", got, want)
	}

	// A translation that lost its marker is dropped: its paragraphs keep their source.
	got = ExpandJoinedValues(map[string]string{joined: "Bonjour le monde", "p#3": "Fin"})
	if want := map[string]string{"p#3": "Fin"}; !maps.Equal(got, want) {
		t.Fatalf("ExpandJoinedValues without marker = %q, want %q", got, want)
	}
}

func TestExpandValuesJoinsSpans(t *testing.T) {
	got := ExpandValues(
		map[string]string{"p#1#srx.0": "Un. ", "p#1#srx.1": "Deux.", "p#2": "Trois"},
		map[string]string{"p#1#srx.0": "One. ", "p#1#srx.1": "Two."},
	)
	want := map[string]string{"p#1": "Un. Deux.", "p#2": "Trois"}
	if !maps.Equal(got, want) {
		t.Fatalf("ExpandValues = %q, want %q", got, want)
	}
}

func TestJoinMarkerTags(t *testing.T) {
	tags := JoinMarkerTags(3)
	for n := 1; n <= 2; n++ {
		if tags[JoinMarkerName(n)] != JoinMarkerTag {
			t.Errorf("JoinMarkerTags(3) lacks marker %d: %q", n, tags)
		}
	}
	if JoinMarkerName(1) != "HLJNPH_0_1" {
		t.Errorf("JoinMarkerName(1) = %q", JoinMarkerName(1))
	}
}

func TestSplitJoinedSourceKeepsEdgeSpace(t *testing.T) {
	texts := []string{"Ends with a space ", " starts with one"}
	got, ok := SplitJoinedSource(JoinText(texts), 2)
	if !ok || !slices.Equal(got, texts) {
		t.Fatalf("SplitJoinedSource = %q, %v; want %q", got, ok, texts)
	}
	if spans := JoinMarkerSpans(JoinText(texts)); len(spans) != 1 || spans[0][0] != len(texts[0]) {
		t.Fatalf("JoinMarkerSpans = %v", spans)
	}
}

func TestShiftJoinMarkers(t *testing.T) {
	in := "a" + JoinMarker(1) + "b" + JoinMarker(2) + "c"
	want := "a" + JoinMarker(3) + "b" + JoinMarker(4) + "c"
	if got := ShiftJoinMarkers(in, 2); got != want {
		t.Fatalf("ShiftJoinMarkers(%q, 2) = %q; want %q", in, got, want)
	}
	if got := ShiftJoinMarkers(in, 0); got != in {
		t.Fatalf("ShiftJoinMarkers(%q, 0) = %q; want unchanged", in, got)
	}
	if got := ShiftJoinMarkers("plain text", 3); got != "plain text" {
		t.Fatalf("ShiftJoinMarkers plain = %q", got)
	}
}
