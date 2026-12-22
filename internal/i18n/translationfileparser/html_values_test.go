package translationfileparser

import (
	"slices"
	"strings"
	"testing"
)

func TestHTMLEntryKeysInOrder(t *testing.T) {
	t.Parallel()
	page := []byte(`<html><body><p>First <a title="Help" href="#">link</a>.</p><img src="a.png" alt="App Store"><p>Last</p></body></html>`)
	got := HTMLEntryKeysInOrder(page)
	want := []string{"html.body.p", "html.body.p.a.title", "html.body.img.alt", "html.body.p.2"}
	if !slices.Equal(got, want) {
		t.Fatalf("HTMLEntryKeysInOrder = %q, want %q", got, want)
	}
	entries, err := (HTMLParser{}).Parse(page)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if len(entries) != len(got) {
		t.Fatalf("order lists %d keys, the parser %d: %q", len(got), len(entries), entries)
	}
}

func TestHTMLSegmentHasNothingToTranslate(t *testing.T) {
	t.Parallel()
	token := "\x1eHLHTPH_0420179F52CD_0\x1f"
	cases := map[string]bool{
		"2026":                           true,
		"&copy; 2026":                    true,
		"$9.99 – 12%":                    true,
		token + "2026" + token:           true,
		"BTC/USDT":                       false,
		"App Store":                      false,
		"Prix " + token + "9" + token:    false,
		"":                               false,
		"&nbsp;":                         false,
		token + "${coupon}" + token:      true,
		`${coupon}`:                      true,
		`<%link%>`:                       true,
		`&lt;%= user.name %&gt;`:         true,
		`{{ user.name }}`:                true,
		`{{{body}}}`:                     true,
		`{name}`:                         true,
		`%{name}`:                        true,
		`%name%`:                         true,
		`%%name%%`:                       true,
		`*|FNAME|*`:                      true,
		`${price} / 12 — {{unit}}`:       true,
		`Hello ${name}`:                  false,
		`${price} per month`:             false,
		`{{ name | default: "friend" }}`: false,
		`{count, plural, one {# bag} other {# bags}}`: false,
		`{Shop now}`:      false,
		`<% if member %>`: false,
		`50% off`:         false,
	}
	for segment, want := range cases {
		if got := HTMLSegmentHasNothingToTranslate(segment); got != want {
			t.Errorf("HTMLSegmentHasNothingToTranslate(%q) = %v, want %v", segment, got, want)
		}
	}
}

const htmlSplitTestPage = `<html><body><p>Hello <strong>bold</strong> world.</p><p>Second <em>line</em> here.</p><img src="a.png" alt="App Store"></body></html>`

func TestHTMLValuesForSentenceKeysRebuildsSplitSentences(t *testing.T) {
	t.Parallel()
	page := []byte(htmlSplitTestPage)
	_, sentences, err := parseHTMLDocument(page)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	// Split keys: the first sentence is html.body.p, html.body.p.strong, html.body.p.2; the
	// second html.body.p.3, html.body.p.em, html.body.p.4. The second misses its <em> piece.
	values := map[string]string{
		"html.body.p":        "Bonjour",
		"html.body.p.strong": "gras",
		"html.body.p.2":      "monde.",
		"html.body.p.3":      "Deuxième",
		"html.body.p.4":      "ici.",
		"html.body.img.alt":  "App Store",
	}
	converted, sources := HTMLValuesForSentenceKeys(page, values)

	first := converted["html.body.p"]
	if !strings.HasPrefix(first, "Bonjour ") || !strings.Contains(first, "gras") || !strings.HasSuffix(first, " monde.") {
		t.Fatalf("first sentence = %q", first)
	}
	if err := ValidateHTMLInternalPlaceholders(sentences["html.body.p"], first); err != nil {
		t.Fatalf("first sentence placeholders: %v", err)
	}
	if !slices.Equal(sources["html.body.p"], []string{"html.body.p", "html.body.p.strong", "html.body.p.2"}) {
		t.Fatalf("first sentence sources = %q", sources["html.body.p"])
	}
	// html.body.p.2 is the second sentence's key, but its split value was a piece of the first.
	if value, ok := converted["html.body.p.2"]; ok {
		t.Fatalf("second sentence is missing a piece and must be left out, got %q", value)
	}
	if converted["html.body.img.alt"] != "App Store" {
		t.Fatalf("alt = %q", converted["html.body.img.alt"])
	}
	for key := range converted {
		if key == "html.body.p.3" || key == "html.body.p.4" || key == "html.body.p.strong" {
			t.Fatalf("split-only key %q must not survive conversion", key)
		}
	}
}

func TestHTMLValuesForSentenceKeysKeepsSentenceValues(t *testing.T) {
	t.Parallel()
	page := []byte(htmlSplitTestPage)
	_, sentences, err := parseHTMLDocument(page)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	values := map[string]string{
		"html.body.p":   strings.Replace(sentences["html.body.p"], "Hello", "Bonjour", 1),
		"html.body.p.2": strings.Replace(sentences["html.body.p.2"], "Second", "Deuxième", 1),
	}
	converted, sources := HTMLValuesForSentenceKeys(page, values)
	for key, value := range values {
		if converted[key] != value || !slices.Equal(sources[key], []string{key}) {
			t.Fatalf("%s: converted %q from %q, want it unchanged", key, converted[key], sources[key])
		}
	}
}

func TestHTMLValuesForSentenceKeysMovesLegacyHashes(t *testing.T) {
	t.Parallel()
	page := []byte(htmlSplitTestPage)
	doc, sentences, err := parseHTMLDocument(page)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	occurrences := map[string]int{}
	legacy := map[string]string{}
	for _, part := range doc.parts {
		if part.key != "" {
			legacy[part.key] = htmlSegmentKey(part.hashSource(), occurrences)
		}
	}
	translated := strings.Replace(sentences["html.body.p"], "Hello", "Bonjour", 1)
	converted, sources := HTMLValuesForSentenceKeys(page, map[string]string{legacy["html.body.p"]: translated})
	if converted["html.body.p"] != translated {
		t.Fatalf("html.body.p = %q, want %q", converted["html.body.p"], translated)
	}
	if !slices.Equal(sources["html.body.p"], []string{legacy["html.body.p"]}) {
		t.Fatalf("sources = %q", sources["html.body.p"])
	}
}

// A map holding only attribute values is sentence layout: both layouts key attributes the same
// way, so they must not tip the layout check towards the split layout.
func TestHTMLLayoutForAttributeOnlyValuesIsSentences(t *testing.T) {
	t.Parallel()
	page := []byte(`<html><body><img src="a.png" alt="App Store"><p>Get the <b>app</b>.</p></body></html>`)
	if !htmlLayoutForValues(page, map[string]string{"html.body.img.alt": "App Store"}).sentences {
		t.Fatal("attribute-only values read as split layout")
	}
	converted, _ := HTMLValuesForSentenceKeys(page, map[string]string{"html.body.img.alt": "App Store\x1f"})
	if got := converted["html.body.img.alt"]; got != "App Store\x1f" {
		t.Fatalf("alt = %q, want the stored value unchanged for the caller to check", got)
	}
}

// A split piece the old layout cannot render leaves its sentence out. Rebuilding it from the
// render would give the source text back as if it were the stored translation.
func TestHTMLValuesForSentenceKeysSkipsSentencesWithUnrenderablePieces(t *testing.T) {
	t.Parallel()
	page := []byte(`<html><body><p>Hello <strong>bold</strong> world.</p><p>Second <em>line</em> here.</p></body></html>`)
	converted, sources := HTMLValuesForSentenceKeys(page, map[string]string{
		"html.body.p":        "Bonjour",
		"html.body.p.strong": "gras\x1f",
		"html.body.p.2":      "monde.",
		"html.body.p.3":      "Deuxième",
		"html.body.p.em":     "ligne",
		"html.body.p.4":      "ici.",
	})
	if value, ok := converted["html.body.p"]; ok && strings.Contains(value, "Hello") {
		t.Fatalf("first sentence rebuilt from the source: %q", value)
	}
	if _, ok := sources["html.body.p"]; ok {
		t.Fatalf("first sentence must be left out, got %q from %q", converted["html.body.p"], sources["html.body.p"])
	}
	if second := converted["html.body.p.2"]; !strings.HasPrefix(second, "Deuxième ") || !strings.HasSuffix(second, " ici.") {
		t.Fatalf("second sentence = %q", second)
	}
}

func TestHTMLAttributeWithMarkerByteFallsBack(t *testing.T) {
	t.Parallel()
	page := []byte(`<html><head><meta name="description" content="About us"></head><body><img src="a.png" alt="Logo"><a href="/" title="Home">Go</a></body></html>`)
	for _, key := range []string{"html.head.meta.description", "html.body.img.alt", "html.body.a.title"} {
		for _, bad := range []string{"FR\x1f", "\x1eFR", "FR \x1eHLHTPH_000000000000_0\x1f"} {
			out, diags := MarshalHTML(page, map[string]string{key: bad})
			if !slices.Contains(diags.SourceFallbackKeys, key) || strings.ContainsAny(string(out), "\x1e\x1f") {
				t.Errorf("%s=%q: fallback=%v out=%q", key, bad, diags.SourceFallbackKeys, out)
			}
		}
	}
}
