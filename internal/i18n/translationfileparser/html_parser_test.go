package translationfileparser

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
)

func TestHTMLParserSegmentKeysUseTagPath(t *testing.T) {
	content := []byte(`<html><head><title>Page Title</title></head><body>
<h1>Welcome</h1>
<p>First</p>
<p>Second</p>
<img alt="A red cat">
<table><tr><th>Name</th><td>Value</td></tr></table>
</body></html>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	want := map[string]string{
		"html.head.title":       "Page Title",
		"html.body.h1":          "Welcome",
		"html.body.p":           "First",
		"html.body.p.2":         "Second",
		"html.body.img.alt":     "A red cat",
		"html.body.table.tr.th": "Name",
		"html.body.table.tr.td": "Value",
	}
	for key, text := range want {
		if got[key] != text {
			t.Fatalf("key %q: got %q, want %q (entries=%v)", key, got[key], text, got)
		}
	}
	for key := range got {
		if strings.HasPrefix(key, "html.") && len(key) == 5+16 && !strings.Contains(key[5:], ".") {
			t.Fatalf("expected tag-path keys, still hashed: %q", key)
		}
	}
}

func TestHTMLParserParseExtractsBlockTextContent(t *testing.T) {
	content := []byte(`<html><body><h1>Welcome</h1><p>Hello world.</p></body></html>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	combined := strings.Join(mapValues(got), "\n")
	if !strings.Contains(combined, "Welcome") {
		t.Fatalf("expected h1 text in entries, got %q", combined)
	}
	if !strings.Contains(combined, "Hello world.") {
		t.Fatalf("expected p text in entries, got %q", combined)
	}
}

func TestHTMLParserParseExcludesScriptAndStyleContent(t *testing.T) {
	content := []byte(`<body>
<p>Visible text</p>
<script>var x = "should not translate";</script>
<style>.foo { color: red; }</style>
</body>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	combined := strings.Join(mapValues(got), "\n")
	if strings.Contains(combined, "should not translate") {
		t.Fatalf("expected script content excluded, got %q", combined)
	}
	if strings.Contains(combined, ".foo") {
		t.Fatalf("expected style content excluded, got %q", combined)
	}
	if !strings.Contains(combined, "Visible text") {
		t.Fatalf("expected body text included, got %q", combined)
	}
}

func TestHTMLParserParseExtractsHeadTitleAndMetaDescription(t *testing.T) {
	content := []byte(`<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Page Title</title>
  <meta name="description" content="A description &amp; more">
  <meta name="keywords" content="alpha, beta">
  <meta property="og:title" content="Open Graph title">
  <style>.foo { color: red; }</style>
</head>
<body><p>Body text</p></body>
</html>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	want := map[string]string{
		"html.head.title":            "Page Title",
		"html.head.meta.description": "A description & more",
		"html.head.meta.og:title":    "Open Graph title",
		"html.body.p":                "Body text",
	}
	if len(got) != len(want) {
		t.Fatalf("got %d entries, want %d: %v", len(got), len(want), got)
	}
	for key, text := range want {
		if got[key] != text {
			t.Fatalf("key %q: got %q, want %q (entries=%v)", key, got[key], text, got)
		}
	}
}

func TestHTMLMarshalWritesHeadTitleAndMetaDescription(t *testing.T) {
	template := []byte(`<html><head><title>Page Title</title><meta name="description" content="A description"></head><body><p>Body text</p></body></html>`)

	out, diags := MarshalHTML(template, map[string]string{
		"html.head.title":            "Titre & page",
		"html.head.meta.description": `Une "description"`,
		"html.body.p":                "Texte",
	})
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("unexpected fallbacks: %v", diags.SourceFallbackKeys)
	}
	want := `<html><head><title>Titre & page</title><meta name="description" content="Une &#34;description&#34;"></head><body><p>Texte</p></body></html>`
	if string(out) != want {
		t.Fatalf("got\n%s\nwant\n%s", out, want)
	}
}

func TestHTMLMarshalRejectsMarkupInHeadTitle(t *testing.T) {
	template := []byte(`<html><head><title>Page Title</title></head><body></body></html>`)

	out, diags := MarshalHTML(template, map[string]string{"html.head.title": "</title><script>x</script>"})
	if len(diags.SourceFallbackKeys) != 1 {
		t.Fatalf("expected title to fall back, got %v", diags.SourceFallbackKeys)
	}
	if string(out) != string(template) {
		t.Fatalf("expected source kept, got %s", out)
	}
}

func TestHTMLIngestEntriesExcludedTitleStaysInHead(t *testing.T) {
	content := []byte(`<html><head><title>Page Title</title><meta name="description" content="A description"></head><body><p>Body</p></body></html>`)

	got, err := parseHTMLIngestEntries(content, HTMLImportOptions{ExcludedElements: []string{"title", "meta"}})
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if _, ok := got["html.head.title"]; ok {
		t.Fatalf("excluded title must not be extracted: %v", got)
	}
	if _, ok := got["html.head.meta.description"]; ok {
		t.Fatalf("excluded meta must not be extracted: %v", got)
	}
	if got["html.body.p"].Text != "Body" {
		t.Fatalf("expected body text, got %v", got)
	}
}

func TestHTMLIngestEntriesExcludedSelfClosingVoidElement(t *testing.T) {
	content := []byte(`<html><body><div><img src="app.png" alt="App Store" /><img src="play.png" alt="Google Play"><p>Deposit to earn</p></div></body></html>`)

	got, err := parseHTMLIngestEntries(content, HTMLImportOptions{ExcludedElements: []string{"img"}})
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("expected only body paragraph, got %v", got)
	}
	if got["html.body.div.p"].Text != "Deposit to earn" {
		t.Fatalf("expected body text, got %v", got)
	}
}

func TestHTMLIngestEntriesExcludedAttributes(t *testing.T) {
	content := []byte(`<html><body><a href="/go" title="Open app"><img src="app.png" alt="App Store" /></a><p>Deposit to earn</p></body></html>`)

	got, err := parseHTMLIngestEntries(content, HTMLImportOptions{ExcludedAttributes: []string{"alt"}})
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if _, ok := got["html.body.a.img.alt"]; ok {
		t.Fatalf("excluded alt attribute must not be extracted: %v", got)
	}
	if got["html.body.a.title"].Text != "Open app" {
		t.Fatalf("expected title attribute to remain extracted, got %v", got)
	}
	if got["html.body.p"].Text != "Deposit to earn" {
		t.Fatalf("expected body text, got %v", got)
	}
}

func TestHTMLParserFoldsInlineTagsIntoOneSentence(t *testing.T) {
	content := []byte(`<p>Follow a <b>top trader</b> and copy every trade <a>automatically</a>.</p>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("expected one sentence, got %v", got)
	}
	text := got["html.p"]
	if n := len(htmlPlaceholderToken.FindAllString(text, -1)); n != 4 {
		t.Fatalf("expected 4 placeholder tokens (two tag pairs), got %d in %q", n, text)
	}
	plain := htmlPlaceholderToken.ReplaceAllString(text, "")
	if plain != "Follow a top trader and copy every trade automatically." {
		t.Fatalf("unexpected sentence text %q", plain)
	}

	translated := strings.NewReplacer(
		"Follow a ", "Suivez un ",
		"top trader", "trader de haut niveau",
		" and copy every trade ", " et copiez chaque trade ",
		"automatically", "automatiquement",
	).Replace(text)
	out, diags := MarshalHTML(content, map[string]string{"html.p": translated})
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("unexpected fallbacks: %v", diags.SourceFallbackKeys)
	}
	want := `<p>Suivez un <b>trader de haut niveau</b> et copiez chaque trade <a>automatiquement</a>.</p>`
	if string(out) != want {
		t.Fatalf("got %s, want %s", out, want)
	}

	identity, diags := MarshalHTML(content, got)
	if len(diags.SourceFallbackKeys) != 0 || string(identity) != string(content) {
		t.Fatalf("round trip changed the file: %s (fallbacks %v)", identity, diags.SourceFallbackKeys)
	}
}

func TestHTMLMarshalTranslatorMayReorderPlaceholders(t *testing.T) {
	content := []byte(`<p>Open <b>settings</b> then <i>save</i>.</p>`)
	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	tokens := htmlPlaceholderToken.FindAllString(got["html.p"], -1)
	if len(tokens) != 4 {
		t.Fatalf("expected 4 tokens, got %q", got["html.p"])
	}
	reordered := tokens[2] + "Speichern" + tokens[3] + " nach " + tokens[0] + "Einstellungen" + tokens[1] + "."
	out, diags := MarshalHTML(content, map[string]string{"html.p": reordered})
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("unexpected fallbacks: %v", diags.SourceFallbackKeys)
	}
	if string(out) != `<p><i>Speichern</i> nach <b>Einstellungen</b>.</p>` {
		t.Fatalf("got %s", out)
	}
}

func TestHTMLMarshalFallsBackWhenPlaceholderDropped(t *testing.T) {
	content := []byte(`<p>Hello <strong>world</strong>!</p>`)
	parsed, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	first := htmlPlaceholderToken.FindString(parsed["html.p"])
	out, diags := MarshalHTML(content, map[string]string{"html.p": "Bonjour " + first + "le monde !"})
	if len(diags.SourceFallbackKeys) != 1 || string(out) != string(content) {
		t.Fatalf("expected source fallback, got %s (%v)", out, diags.SourceFallbackKeys)
	}
}

func TestHTMLParserTreatsCustomElementsAsBlocks(t *testing.T) {
	content := []byte(`<x-heading-1>Welcome</x-heading-1><x-paragraph>Read <a href="/x">more</a>.</x-paragraph>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got["html.x-heading-1"] != "Welcome" {
		t.Fatalf("expected heading component, got %v", got)
	}
	if plain := htmlPlaceholderToken.ReplaceAllString(got["html.x-paragraph"], ""); plain != "Read more." {
		t.Fatalf("expected paragraph component, got %v", got)
	}
}

func TestMarshalHTMLAcceptsSplitPathKeys(t *testing.T) {
	// Translations stored by CLI 1.13.4–1.15.x: one key per text node.
	template := []byte(`<p>This page tests <strong>tables</strong>, <strong>bullet lists</strong>, numbered lists.</p>`)
	values := map[string]string{
		"html.p":          "Cette page teste ",
		"html.p.strong":   "les tableaux",
		"html.p.strong.2": "les listes",
		"html.p.2":        ", les listes numérotées.",
	}

	out, diags := MarshalHTML(template, values)
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("unexpected fallbacks: %v", diags.SourceFallbackKeys)
	}
	want := `<p>Cette page teste <strong>les tableaux</strong>, <strong>les listes</strong>, les listes numérotées.</p>`
	if string(out) != want {
		t.Fatalf("got %s, want %s", out, want)
	}
}

func TestMarshalHTMLWithTargetFallbackAcceptsSplitPathKeys(t *testing.T) {
	template := []byte(`<p>Hello <strong>world</strong>, friend.</p>`)
	target := []byte(`<p>Hallo <strong>Welt</strong>, Freund.</p>`)
	out, diags := MarshalHTMLWithTargetFallback(template, target, map[string]string{
		"html.p":        "Bonjour ",
		"html.p.strong": "le monde",
	})
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("unexpected fallbacks: %v", diags.SourceFallbackKeys)
	}
	if string(out) != `<p>Bonjour <strong>le monde</strong>, Freund.</p>` {
		t.Fatalf("got %s", out)
	}
}

func TestMarshalHTMLPrefersSentenceKeysOnTie(t *testing.T) {
	template := []byte(`<p>Plain sentence.</p>`)
	out, diags := MarshalHTML(template, map[string]string{"html.p": "Phrase simple."})
	if len(diags.SourceFallbackKeys) != 0 || string(out) != `<p>Phrase simple.</p>` {
		t.Fatalf("got %s (%v)", out, diags.SourceFallbackKeys)
	}
}

func TestHTMLParserParseFoldsNestedInlineTags(t *testing.T) {
	content := []byte(`<p>Text with <em><strong>nested</strong></em> tags.</p>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	if len(got) != 1 {
		t.Fatalf("expected one sentence, got %v", got)
	}
	if plain := htmlPlaceholderToken.ReplaceAllString(got["html.p"], ""); plain != "Text with nested tags." {
		t.Fatalf("expected folded sentence, got %q", got["html.p"])
	}
	if n := len(htmlPlaceholderToken.FindAllString(got["html.p"], -1)); n != 4 {
		t.Fatalf("expected 4 placeholders, got %d", n)
	}
}

func TestHTMLParserParsePreservesHTMLEntitiesInEntries(t *testing.T) {
	content := []byte(`<p>Tom &amp; Jerry &lt;rivals&gt;</p>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	combined := strings.Join(mapValues(got), "\n")
	if !strings.Contains(combined, "&amp;") {
		t.Fatalf("expected &amp; preserved in entries, got %q", combined)
	}
}

func TestHTMLParserParseSkipsEntityOnlyTextNodes(t *testing.T) {
	content := []byte(`<table><tr><td>&nbsp;</td><td>Hello</td><td>&amp;</td><td>&#160;</td></tr></table>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	if len(got) != 1 {
		t.Fatalf("expected 1 entry, got %d: %v", len(got), got)
	}
	for _, text := range got {
		if text != "Hello" {
			t.Fatalf("expected Hello as the only translatable cell, got %v", got)
		}
	}
}

func TestHTMLMarshalRoundTripPreservesEntityOnlyCells(t *testing.T) {
	template := []byte(`<td>&nbsp;</td><td>Hello</td>`)
	got, err := HTMLParser{}.Parse(template)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("expected 1 entry, got %d: %v", len(got), got)
	}

	rendered, _ := MarshalHTML(template, map[string]string{"html.td.2": "Bonjour", "html.td": "Bonjour"})
	out := string(rendered)
	if !strings.Contains(out, "&nbsp;") {
		t.Fatalf("expected &nbsp; literal preserved, got %q", out)
	}
	if !strings.Contains(out, "Bonjour") {
		t.Fatalf("expected translated Hello, got %q", out)
	}
}

func TestHTMLParserParseSkipsWhitespaceOnlyTextNodes(t *testing.T) {
	content := []byte(`<ul>
  <li>Item one</li>
  <li>Item two</li>
</ul>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	// Should have 2 entries (one per <li>), not extra whitespace-only entries.
	if len(got) != 2 {
		t.Fatalf("expected 2 entries, got %d: %v", len(got), got)
	}
}

// --- Marshal tests ---

func TestHTMLMarshalRoundTripPreservesStructure(t *testing.T) {
	template := []byte(`<!DOCTYPE html>
<html>
<body>
<h1>Hello world</h1>
<p>Simple paragraph.</p>
</body>
</html>`)

	entries, err := HTMLParser{}.Parse(template)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	uppercased := make(map[string]string, len(entries))
	for k, v := range entries {
		uppercased[k] = strings.ToUpper(v)
	}

	out, diags := MarshalHTML(template, uppercased)
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("unexpected fallbacks: %v", diags.SourceFallbackKeys)
	}

	s := string(out)
	if !strings.Contains(s, "<h1>") || !strings.Contains(s, "</h1>") {
		t.Fatalf("expected h1 tags preserved, got:\n%s", s)
	}
	if !strings.Contains(s, "HELLO WORLD") {
		t.Fatalf("expected uppercased h1 text, got:\n%s", s)
	}
	if !strings.Contains(s, "SIMPLE PARAGRAPH.") {
		t.Fatalf("expected uppercased paragraph text, got:\n%s", s)
	}
	if !strings.Contains(s, "<!DOCTYPE html>") {
		t.Fatalf("expected doctype preserved, got:\n%s", s)
	}
}

func TestHTMLMarshalRestoresInlineTagPlaceholders(t *testing.T) {
	template := []byte(`<p>Hello <strong>world</strong>!</p>`)

	entries, err := HTMLParser{}.Parse(template)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	uppercased := make(map[string]string, len(entries))
	for k, v := range entries {
		uppercased[k] = strings.ToUpper(v)
	}

	out, diags := MarshalHTML(template, uppercased)
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("unexpected fallbacks: %v", diags.SourceFallbackKeys)
	}

	s := string(out)
	if !strings.Contains(s, "<strong>") || !strings.Contains(s, "</strong>") {
		t.Fatalf("expected inline tags restored, got: %s", s)
	}
	if strings.Contains(s, "\x1e") {
		t.Fatalf("expected no residual placeholder sentinels, got: %s", s)
	}
}

func TestHTMLMarshalRestoresNestedTagPlaceholders(t *testing.T) {
	template := []byte(`<p>See <em><strong>important note</strong></em> here.</p>`)

	entries, err := HTMLParser{}.Parse(template)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	uppercased := make(map[string]string, len(entries))
	for k, v := range entries {
		uppercased[k] = strings.ToUpper(v)
	}

	out, diags := MarshalHTML(template, uppercased)
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("unexpected fallbacks: %v", diags.SourceFallbackKeys)
	}

	s := string(out)
	if !strings.Contains(s, "<em>") || !strings.Contains(s, "<strong>") {
		t.Fatalf("expected nested inline tags restored, got: %s", s)
	}
	if !strings.Contains(s, "IMPORTANT NOTE") {
		t.Fatalf("expected uppercased inner text, got: %s", s)
	}
}

func TestHTMLMarshalPreservesHTMLEntitiesOnRoundTrip(t *testing.T) {
	template := []byte(`<p>Tom &amp; Jerry &lt;rivals&gt;</p>`)

	entries, err := HTMLParser{}.Parse(template)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	// Simulate translation that leaves entity-encoded text as-is.
	out, diags := MarshalHTML(template, entries)
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("unexpected fallbacks: %v", diags.SourceFallbackKeys)
	}

	s := string(out)
	if !strings.Contains(s, "&amp;") {
		t.Fatalf("expected &amp; preserved in output, got: %s", s)
	}
	if !strings.Contains(s, "&lt;rivals&gt;") {
		t.Fatalf("expected &lt; &gt; entities preserved, got: %s", s)
	}
}

func TestHTMLMarshalFallsBackToSourceForMissingKey(t *testing.T) {
	template := []byte(`<p>Untranslated text</p>`)

	out, diags := MarshalHTML(template, map[string]string{})

	if len(diags.SourceFallbackKeys) != 1 {
		t.Fatalf("expected 1 fallback key, got %d: %v", len(diags.SourceFallbackKeys), diags.SourceFallbackKeys)
	}

	s := string(out)
	if !strings.Contains(s, "Untranslated text") {
		t.Fatalf("expected source text preserved on fallback, got: %s", s)
	}
}

func TestHTMLMarshalPreservesScriptAndStyleVerbatim(t *testing.T) {
	template := []byte(`<body>
<p>Hello</p>
<script>var x = 1;</script>
<style>.a{}</style>
</body>`)

	entries, err := HTMLParser{}.Parse(template)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	out, _ := MarshalHTML(template, entries)
	s := string(out)

	if !strings.Contains(s, "var x = 1;") {
		t.Fatalf("expected script preserved verbatim, got:\n%s", s)
	}
	if !strings.Contains(s, ".a{}") {
		t.Fatalf("expected style preserved verbatim, got:\n%s", s)
	}
}

func TestHTMLParserParseFixture(t *testing.T) {
	content := readFixture(t, "tests/html/en-US.html")

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse fixture: %v", err)
	}

	if len(got) == 0 {
		t.Fatalf("expected entries from fixture")
	}

	combined := strings.Join(mapValues(got), "\n")

	// Script content must be excluded.
	if strings.Contains(combined, "should not be translated") {
		t.Fatalf("expected script content excluded, got %q", combined)
	}
	// Body text must be present.
	if !strings.Contains(combined, "Welcome") {
		t.Fatalf("expected heading text in entries, got %q", combined)
	}
}

func TestHTMLParserParseFormattingFixtureExtractsTablesAndLists(t *testing.T) {
	content := readFixture(t, "tests/html/formatting-test.html")

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse fixture: %v", err)
	}

	if len(got) < 30 {
		t.Fatalf("expected at least 30 entries from formatting fixture, got %d: %v", len(got), got)
	}

	combined := strings.Join(mapValues(got), "\n")
	for _, want := range []string{
		"HTML Formatting Test",
		"Feature",
		"Complete",
		"Nested bullet item A",
		"bold text",
		"Note:",
	} {
		if !strings.Contains(combined, want) {
			t.Fatalf("expected %q in entries, got %q", want, combined)
		}
	}
	if got["html.head.title"] != "HTML Table and List Test" {
		t.Fatalf("expected head title, got %q", got["html.head.title"])
	}
	if strings.Contains(combined, "font-family") {
		t.Fatalf("expected style content excluded, got %q", combined)
	}
	intro := htmlPlaceholderToken.ReplaceAllString(got["html.body.p"], "")
	if intro != "This page tests tables, bullet lists, numbered lists, and basic HTML styling." {
		t.Fatalf("expected html.body.p as one sentence, got %q", got["html.body.p"])
	}
	if _, ok := got["html.body.p.strong"]; ok {
		t.Fatalf("inline tags must not start segments, got %v", got)
	}
	if got["html.body.h1"] != "HTML Formatting Test" {
		t.Fatalf("expected html.body.h1 heading, got %q", got["html.body.h1"])
	}
	if _, ok := got["html.body.table.thead.tr.th"]; !ok {
		t.Fatalf("expected table header path key, got %v", got)
	}
	if _, ok := got["html.body.ul.li.ul.li"]; !ok {
		t.Fatalf("expected nested list path key, got %v", got)
	}
}

// --- MarshalHTMLWithTargetFallback tests ---

func TestHTMLMarshalWithTargetFallbackHappyPath(t *testing.T) {
	source := []byte(`<p>Hello</p><p>World</p>`)
	target := []byte(`<p>Bonjour</p><p>Monde</p>`)

	out, diags := MarshalHTMLWithTargetFallback(source, target, map[string]string{})
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("expected no source fallbacks, got %v", diags.SourceFallbackKeys)
	}
	s := string(out)
	if !strings.Contains(s, "Bonjour") || !strings.Contains(s, "Monde") {
		t.Fatalf("expected target translations used as fallback, got: %s", s)
	}
}

func TestHTMLMarshalWithTargetFallbackStagedValueTakesPriority(t *testing.T) {
	source := []byte(`<p>Hello</p>`)
	target := []byte(`<p>Bonjour</p>`)

	entries, err := HTMLParser{}.Parse(source)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	// Provide a staged value that differs from the target.
	staged := make(map[string]string)
	for k := range entries {
		staged[k] = "Hola"
	}

	out, diags := MarshalHTMLWithTargetFallback(source, target, staged)
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("unexpected fallbacks: %v", diags.SourceFallbackKeys)
	}
	s := string(out)
	if strings.Contains(s, "Bonjour") {
		t.Fatalf("expected staged value to take priority over target, got: %s", s)
	}
	if !strings.Contains(s, "Hola") {
		t.Fatalf("expected staged value in output, got: %s", s)
	}
}

func TestHTMLMarshalWithTargetFallbackLengthMismatch(t *testing.T) {
	// Source has more segments than target; extra segments fall back to source text.
	source := []byte(`<p>One</p><p>Two</p><p>Three</p>`)
	target := []byte(`<p>Un</p><p>Deux</p>`)

	out, diags := MarshalHTMLWithTargetFallback(source, target, map[string]string{})
	s := string(out)
	if !strings.Contains(s, "Un") || !strings.Contains(s, "Deux") {
		t.Fatalf("expected first two segments translated, got: %s", s)
	}
	// Third segment has no target and no staged value — must fall back to source.
	if len(diags.SourceFallbackKeys) != 1 {
		t.Fatalf("expected 1 source fallback for extra segment, got %d: %v", len(diags.SourceFallbackKeys), diags.SourceFallbackKeys)
	}
	if !strings.Contains(s, "Three") {
		t.Fatalf("expected source text for extra segment, got: %s", s)
	}
}

func TestHTMLMarshalWithTargetFallbackPositionalAlignment(t *testing.T) {
	// Source has two segments; staged covers position 0.
	// Target position 1 ("Deux") must align with source position 1 ("Two").
	source := []byte(`<p>One</p><p>Two</p>`)
	target := []byte(`<p>Un</p><p>Deux</p>`)

	entries, err := HTMLParser{}.Parse(source)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	var keyForOne string
	for k, v := range entries {
		if strings.Contains(v, "One") {
			keyForOne = k
			break
		}
	}
	staged := map[string]string{keyForOne: "Uno"}

	out, diags := MarshalHTMLWithTargetFallback(source, target, staged)
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("unexpected fallbacks: %v", diags.SourceFallbackKeys)
	}
	s := string(out)
	if !strings.Contains(s, "Deux") {
		t.Fatalf("expected target position 1 used for source position 1, got: %s", s)
	}
}

func TestHTMLParserPreExcludedFromTranslation(t *testing.T) {
	content := []byte(`<p>Here is an example:</p>
<pre>
  const x = 1;
  console.log(x);
</pre>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	combined := strings.Join(mapValues(got), "\n")
	if strings.Contains(combined, "const x") {
		t.Fatalf("expected pre content excluded from translation, got %q", combined)
	}
	if !strings.Contains(combined, "Here is an example:") {
		t.Fatalf("expected paragraph text included, got %q", combined)
	}
}

func TestHTMLMarshalPreContentPreservedVerbatim(t *testing.T) {
	template := []byte(`<p>Intro</p><pre>  code here  </pre>`)

	entries, err := HTMLParser{}.Parse(template)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	out, _ := MarshalHTML(template, entries)
	s := string(out)
	if !strings.Contains(s, "  code here  ") {
		t.Fatalf("expected pre content preserved verbatim, got: %s", s)
	}
}

func TestHTMLMarshalFixtureRoundTrip(t *testing.T) {
	template := readFixture(t, "tests/html/en-US.html")

	entries, err := HTMLParser{}.Parse(template)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	uppercased := make(map[string]string, len(entries))
	for k, v := range entries {
		uppercased[k] = strings.ToUpper(v)
	}

	out, diags := MarshalHTML(template, uppercased)
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("unexpected fallbacks: %v", diags.SourceFallbackKeys)
	}

	s := string(out)

	// All structural markup must survive.
	if !strings.Contains(s, "<body>") || !strings.Contains(s, "</body>") {
		t.Fatalf("expected body tags preserved, got:\n%s", s)
	}
	if !strings.Contains(s, "<script>") {
		t.Fatalf("expected script tag preserved, got:\n%s", s)
	}
	// Inline tags inside paragraphs must be restored.
	if !strings.Contains(s, "<strong>") {
		t.Fatalf("expected inline strong tag restored, got:\n%s", s)
	}
	// No residual placeholders.
	if strings.Contains(s, "\x1e") {
		t.Fatalf("expected no residual placeholder sentinels, got:\n%s", s)
	}
}

func TestHTMLParserExtractsImgAlt(t *testing.T) {
	content := []byte(`<body><img src="cat.png" alt="A red cat"></body>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("expected 1 entry, got %d: %v", len(got), got)
	}
	for _, v := range got {
		if v != "A red cat" {
			t.Fatalf("expected entry value %q, got %q", "A red cat", v)
		}
	}
}

func TestHTMLParserSkipsImgWithNoAlt(t *testing.T) {
	content := []byte(`<body><img src="cat.png"></body>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if len(got) != 0 {
		t.Fatalf("expected 0 entries, got %d: %v", len(got), got)
	}
}

func TestHTMLParserSkipsImgWithEmptyAlt(t *testing.T) {
	content := []byte(`<body><img src="cat.png" alt=""></body>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if len(got) != 0 {
		t.Fatalf("expected 0 entries for empty alt, got %d: %v", len(got), got)
	}
}

func TestHTMLParserDecodesImgAltEntities(t *testing.T) {
	content := []byte(`<body><img alt="Cat &amp; dog"></body>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("expected 1 entry, got %d: %v", len(got), got)
	}
	for _, v := range got {
		if v != "Cat & dog" {
			t.Fatalf("expected decoded value %q, got %q", "Cat & dog", v)
		}
	}
}

func TestHTMLMarshalImgAltRoundTrip(t *testing.T) {
	template := []byte(`<body><img src="cat.png" alt="A red cat" class="banner"></body>`)

	entries, err := HTMLParser{}.Parse(template)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	translated := make(map[string]string, len(entries))
	for k := range entries {
		translated[k] = "Un gato rojo"
	}

	out, diags := MarshalHTML(template, translated)
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("unexpected fallbacks: %v", diags.SourceFallbackKeys)
	}

	s := string(out)
	if !strings.Contains(s, `alt="Un gato rojo"`) {
		t.Fatalf("expected translated alt in output, got:\n%s", s)
	}
	// Rest of tag must be unchanged.
	if !strings.Contains(s, `src="cat.png"`) {
		t.Fatalf("expected src attribute preserved, got:\n%s", s)
	}
	if !strings.Contains(s, `class="banner"`) {
		t.Fatalf("expected class attribute preserved, got:\n%s", s)
	}
}

func TestHTMLMarshalImgAltFallsBackToSource(t *testing.T) {
	template := []byte(`<body><img alt="A red cat"></body>`)

	entries, err := HTMLParser{}.Parse(template)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	_ = entries

	out, diags := MarshalHTML(template, map[string]string{})
	if len(diags.SourceFallbackKeys) != 1 {
		t.Fatalf("expected 1 fallback key, got %v", diags.SourceFallbackKeys)
	}

	s := string(out)
	if !strings.Contains(s, `alt="A red cat"`) {
		t.Fatalf("expected source alt in fallback output, got:\n%s", s)
	}
}

func TestHTMLMarshalImgAltSingleQuoteRoundTrip(t *testing.T) {
	template := []byte(`<body><img src="cat.png" alt='A red cat'></body>`)

	entries, err := HTMLParser{}.Parse(template)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	translated := make(map[string]string, len(entries))
	for k := range entries {
		translated[k] = "Un gato rojo"
	}

	out, diags := MarshalHTML(template, translated)
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("unexpected fallbacks: %v", diags.SourceFallbackKeys)
	}
	if !strings.Contains(string(out), "Un gato rojo") {
		t.Fatalf("expected translated alt in output, got:\n%s", out)
	}
}

func TestHTMLParserImgInlineWithinParagraph(t *testing.T) {
	// <img> within a <p> splits the paragraph into separate segments.
	content := []byte(`<p>See <img alt="icon" src="icon.png"> for details.</p>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	combined := strings.Join(mapValues(got), " ")
	if !strings.Contains(combined, "icon") {
		t.Fatalf("expected img alt extracted, got entries: %v", got)
	}
	if !strings.Contains(combined, "details") {
		t.Fatalf("expected surrounding text extracted, got entries: %v", got)
	}
}

func TestHTMLParserImgAltWithSpacesAroundEquals(t *testing.T) {
	// HTML allows optional whitespace around `=`; ensure alt is still extracted.
	content := []byte(`<body><img alt = "A red cat"></body>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	if len(got) != 1 {
		t.Fatalf("expected 1 entry, got %d: %v", len(got), got)
	}
	for _, v := range got {
		if v != "A red cat" {
			t.Fatalf("expected alt value extracted, got: %q", v)
		}
	}
}

func TestHTMLParserImgDataAltDoesNotMatchAlt(t *testing.T) {
	// \balt= would match the "alt" suffix of data-alt="..."; [\s]alt= must not.
	content := []byte(`<body><img data-alt="icon" alt="A red cat"></body>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	if len(got) != 1 {
		t.Fatalf("expected 1 entry for alt only, got %d: %v", len(got), got)
	}
	for _, v := range got {
		if v != "A red cat" {
			t.Fatalf("expected alt value extracted, got: %q", v)
		}
	}
}

func TestHTMLParserImgWithoutAltDoesNotFragmentProse(t *testing.T) {
	// <img> without alt must not fragment surrounding prose into separate segments.
	content := []byte(`<p>See <img src="icon.png"> for details.</p>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	if len(got) != 1 {
		t.Fatalf("expected 1 translation unit, got %d: %v", len(got), got)
	}
	for _, v := range got {
		if !strings.Contains(v, "See") || !strings.Contains(v, "details") {
			t.Fatalf("expected prose kept in one unit, got: %q", v)
		}
	}
}

func TestMarshalHTMLRejectsUnauthorizedHTML(t *testing.T) {
	template := []byte("<div>Hello <b>world</b></div>")
	parser := HTMLParser{}
	entries, err := parser.Parse(template)
	if err != nil {
		t.Fatalf("Parse failed: %v", err)
	}

	var key string
	var source string
	for k, v := range entries {
		key = k
		source = v
		break
	}

	// Malicious translation containing an img tag with onerror
	maliciousTranslation := source + "<img src=x onerror=alert(1)>"

	translatedValues := map[string]string{
		key: maliciousTranslation,
	}

	output, diags := MarshalHTML(template, translatedValues)
	rendered := string(output)

	if len(diags.SourceFallbackKeys) == 0 {
		t.Errorf("Expected fallback for key %s, but got none", key)
	}

	if strings.Contains(rendered, "<img src=x") {
		t.Errorf("Security vulnerability: output contains raw img tag: %s", rendered)
	}
}

func TestMarshalHTMLRejectsIntroducedIncompleteHTMLTag(t *testing.T) {
	template := []byte("<p>Hello</p>")

	entries, err := HTMLParser{}.Parse(template)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if len(entries) != 1 {
		t.Fatalf("expected one entry, got %d", len(entries))
	}

	var key string
	for k := range entries {
		key = k
	}

	output, diags := MarshalHTML(template, map[string]string{
		key: "<img src=x onerror=alert(1)//",
	})
	rendered := string(output)
	if rendered != string(template) {
		t.Fatalf("expected source fallback for incomplete HTML opener, got %q", rendered)
	}
	if len(diags.SourceFallbackKeys) != 1 || diags.SourceFallbackKeys[0] != key {
		t.Fatalf("expected fallback diagnostic for key %q, got %+v", key, diags)
	}
	if strings.Contains(rendered, "<img") {
		t.Fatalf("security vulnerability: output contains raw img fragment: %s", rendered)
	}
}

func TestMarshalHTMLAllowsLiteralLessThanComparisons(t *testing.T) {
	template := []byte("<p>Math result</p>")

	entries, err := HTMLParser{}.Parse(template)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	translated := map[string]string{}
	for k := range entries {
		translated[k] = "2 < 3 and 5 > 4"
	}

	output, diags := MarshalHTML(template, translated)
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("unexpected fallbacks: %v", diags.SourceFallbackKeys)
	}
	if !strings.Contains(string(output), "2 < 3 and 5 > 4") {
		t.Fatalf("expected literal comparison text preserved, got %q", string(output))
	}
}

func TestLegacyHTMLKeyToPathKeyMapsContentHashOntoTagPath(t *testing.T) {
	content := []byte("<html><body><h1>Welcome</h1><p>Hello world.</p></body></html>")
	got := LegacyHTMLKeyToPathKey(content)
	if got["html.body.h1"] != "" {
		t.Fatalf("legacy map should be keyed by hashes, got %v", got)
	}
	foundH1 := false
	foundP := false
	for legacy, path := range got {
		if !strings.HasPrefix(legacy, "html.") || len(legacy) != 5+16 {
			t.Fatalf("expected hashed legacy key, got %q -> %q", legacy, path)
		}
		switch path {
		case "html.body.h1":
			foundH1 = true
		case "html.body.p":
			foundP = true
		}
	}
	if !foundH1 || !foundP {
		t.Fatalf("expected path keys in legacy map, got %v", got)
	}
}

func TestMarshalHTMLAcceptsLegacyHashedKeys(t *testing.T) {
	template := []byte("<html><body><p>Hello world.</p></body></html>")
	mapping := LegacyHTMLKeyToPathKey(template)
	values := map[string]string{}
	for legacy := range mapping {
		values[legacy] = "Bonjour le monde."
	}

	output, diags := MarshalHTML(template, values)
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("unexpected fallbacks: %v", diags.SourceFallbackKeys)
	}
	if !strings.Contains(string(output), "Bonjour le monde.") {
		t.Fatalf("expected legacy hashed values applied, got %q", string(output))
	}
}

func TestLegacyHTMLKeyToPathKeyHashesFoldedPlaceholderedParagraph(t *testing.T) {
	content := []byte("<p>Hello <strong>world</strong>!</p>")
	got := LegacyHTMLKeyToPathKey(content)
	if len(got) != 1 {
		t.Fatalf("expected one folded hash, got %v", got)
	}
	for legacy, path := range got {
		if !strings.HasPrefix(legacy, "html.") || len(legacy) != 5+16 {
			t.Fatalf("expected hashed legacy key, got %q -> %q", legacy, path)
		}
		if path != "html.p" {
			t.Fatalf("expected folded hash to map to html.p, got %q", path)
		}
	}
}

func TestMarshalHTMLAcceptsLegacyHashedKeysForInlineTags(t *testing.T) {
	template := []byte("<p>Hello <strong>world</strong>!</p>")
	doc, _, err := parseHTMLDocumentFoldingInline(template)
	if err != nil {
		t.Fatal(err)
	}
	occurrences := map[string]int{}
	values := map[string]string{}
	for _, part := range doc.parts {
		if part.key == "" {
			continue
		}
		values[htmlSegmentKey(part.source, occurrences)] = strings.Replace(part.source, "Hello", "Bonjour", 1)
	}

	output, diags := MarshalHTML(template, values)
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("unexpected fallbacks: %v", diags.SourceFallbackKeys)
	}
	if !strings.Contains(string(output), "Bonjour") || !strings.Contains(string(output), "<strong>world</strong>") {
		t.Fatalf("expected folded legacy values applied, got %q", string(output))
	}
}

// tests/html/sentence-keys.json is shared with the web extractor
// (apps/hyperlocalise-web/src/lib/projects/files/html-ingest-entries.test.ts),
// which must emit the same keys as the CLI that the sandbox pins.
func TestHTMLParserSentenceKeysMatchSharedGolden(t *testing.T) {
	content := readFixture(t, "tests/html/sentence-keys.html")
	var want map[string]string
	if err := json.Unmarshal(readFixture(t, "tests/html/sentence-keys.json"), &want); err != nil {
		t.Fatalf("golden: %v", err)
	}

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("keys drifted from tests/html/sentence-keys.json\ngot:  %q\nwant: %q", got, want)
	}

	identity, diags := MarshalHTML(content, got)
	// Attribute values are re-escaped with html.EscapeString, which writes &#34; for &quot;.
	normalized := strings.ReplaceAll(string(identity), "&#34;", "&quot;")
	if len(diags.SourceFallbackKeys) != 0 || normalized != string(content) {
		t.Fatalf("round trip changed the file (fallbacks %v):\n%s", diags.SourceFallbackKeys, identity)
	}
}

func TestHTMLParserExtractsEmailSubjectAndSocialMeta(t *testing.T) {
	content := []byte(`<html><head>
<meta name="email subject" content="Your weekly &amp; summary">
<meta name="Subject" content="Plain subject">
<meta property="og:description" content="Shared description">
<meta name="twitter:title" content="Tweet title">
<meta name="viewport" content="width=device-width">
<meta name="x-custom" content="Custom copy">
</head><body><p>Hi</p></body></html>`)

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	want := map[string]string{
		"html.head.meta.email-subject":  "Your weekly & summary",
		"html.head.meta.subject":        "Plain subject",
		"html.head.meta.og:description": "Shared description",
		"html.head.meta.twitter:title":  "Tweet title",
		"html.body.p":                   "Hi",
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}

	entries, err := parseHTMLIngestEntries(content, HTMLImportOptions{MetaNames: []string{"X-Custom"}})
	if err != nil {
		t.Fatalf("ingest: %v", err)
	}
	if entries["html.head.meta.x-custom"].Text != "Custom copy" {
		t.Fatalf("import setting meta name not extracted: %v", entries)
	}

	out, diags := MarshalHTML(content, map[string]string{
		"html.head.meta.email-subject": `Votre "résumé"`,
		"html.head.meta.x-custom":      "Texte",
	})
	if !strings.Contains(string(out), `<meta name="email subject" content="Votre &#34;résumé&#34;">`) {
		t.Fatalf("email subject not written back into its attribute: %s", out)
	}
	if !strings.Contains(string(out), `<meta name="x-custom" content="Texte">`) {
		t.Fatalf("custom meta not written back: %s", out)
	}
	if !strings.Contains(string(out), `<meta name="viewport" content="width=device-width">`) {
		t.Fatalf("viewport meta changed: %s", out)
	}
	for _, key := range diags.SourceFallbackKeys {
		if key == "html.head.meta.email-subject" || key == "html.head.meta.x-custom" {
			t.Fatalf("unexpected fallback for %s", key)
		}
	}
}

func TestHTMLParserKeepsLayoutWhitespaceOutOfSegments(t *testing.T) {
	content := []byte("<table><tr><td>\n    Dear trader,\n  </td></tr><tr><td>\n  <b>Bold</b> lead\n</td></tr></table>")

	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got["html.table.tr.td"] != "Dear trader," {
		t.Fatalf("segment kept layout whitespace: %q", got["html.table.tr.td"])
	}
	if strings.HasPrefix(got["html.table.tr.td.2"], "\n") || strings.HasSuffix(got["html.table.tr.td.2"], "\n") {
		t.Fatalf("segment kept layout whitespace: %q", got["html.table.tr.td.2"])
	}

	// Translations stored before segments were trimmed carry the layout whitespace too.
	out, diags := MarshalHTML(content, map[string]string{
		"html.table.tr.td": "\n    Cher trader,\n  ",
	})
	if len(diags.SourceFallbackKeys) != 1 {
		t.Fatalf("fallbacks: %v", diags.SourceFallbackKeys)
	}
	want := "<table><tr><td>\n    Cher trader,\n  </td></tr>"
	if !strings.HasPrefix(string(out), want) {
		t.Fatalf("layout not kept:\n%q\nwant prefix %q", out, want)
	}
}

func TestHTMLMarshalReadsHashedKeysOfTrimmedSegments(t *testing.T) {
	content := []byte("<p>\n  Hello world\n</p>")
	legacy := LegacyHTMLKeyToPathKey(content)
	var hashed string
	for key := range legacy {
		hashed = key
	}
	if hashed == "" {
		t.Fatal("no legacy key")
	}
	out, diags := MarshalHTML(content, map[string]string{hashed: "Bonjour"})
	if len(diags.SourceFallbackKeys) != 0 || string(out) != "<p>\n  Bonjour\n</p>" {
		t.Fatalf("hashed value not applied (fallbacks %v): %q", diags.SourceFallbackKeys, out)
	}
}

// tests/html/email-layout.json is shared with the web extractor
// (apps/hyperlocalise-web/src/lib/projects/files/html-ingest-entries.test.ts): a
// table-layout email with wrapped text, preheader padding, Outlook conditional
// comments, a bare '<' in text and <noscript>.
func TestHTMLParserEmailLayoutMatchesSharedGolden(t *testing.T) {
	content := readFixture(t, "tests/html/email-layout.html")
	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	var want map[string]string
	if err := json.Unmarshal(readFixture(t, "tests/html/email-layout.json"), &want); err != nil {
		t.Fatalf("golden: %v", err)
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("keys drifted from tests/html/email-layout.json\ngot:  %q\nwant: %q", got, want)
	}
	identity, diags := MarshalHTML(content, got)
	if len(diags.SourceFallbackKeys) != 0 || string(identity) != string(content) {
		t.Fatalf("round trip changed the file (fallbacks %v)", diags.SourceFallbackKeys)
	}
}

func TestHTMLParserTranslatesAttributesAndOutlookBlocks(t *testing.T) {
	content := []byte(`<p>Tap <img src="b.png" alt="bell"> to <a href="/x" title="Open alerts">turn on</a> alerts.</p>
<form><input type=submit value=Send><input type="text" placeholder="Your email" value="keep"></form>
<td><!--[if mso]><v:roundrect href="https://x"><center>Open Acme</center></v:roundrect><![endif]--><a href="https://x" aria-label="Open Acme">Open Acme</a></td>`)
	got, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{
		"html.p.img.alt":              "bell",
		"html.p.a.title":              "Open alerts",
		"html.form.input.value":       "Send",
		"html.form.input.placeholder": "Your email",
		"html.td.a.aria-label":        "Open Acme",
	}
	for key, value := range want {
		if got[key] != value {
			t.Fatalf("%s = %q, want %q (all %q)", key, got[key], value, got)
		}
	}
	if _, ok := got["html.form.input.value.2"]; ok {
		t.Fatalf("a text input's value is data, not copy: %q", got)
	}
	if !strings.HasPrefix(got["html.p"], "Tap \x1eHLHTPH_") || !strings.Contains(got["html.td.if"], "Open Acme") {
		t.Fatalf("sentence or Outlook block missing: %q", got)
	}
	if got["html.td"] == "" {
		t.Fatalf("the link beside the Outlook block lost its key: %q", got)
	}

	identity, diags := MarshalHTML(content, got)
	if string(identity) != string(content) || len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("round trip changed the page:\n%s\nfallbacks %v", identity, diags.SourceFallbackKeys)
	}

	values := map[string]string{}
	for key, value := range got {
		values[key] = value
	}
	values["html.p.img.alt"] = `cloche "rouge"`
	values["html.p.a.title"] = "Ouvrir les alertes"
	values["html.form.input.value"] = "Envoyer"
	values["html.td.if"] = strings.Replace(got["html.td.if"], "Open Acme", "Ouvrir Acme", 1)
	out, diags := MarshalHTML(content, values)
	for _, fragment := range []string{
		`alt="cloche &#34;rouge&#34;"`,
		`title="Ouvrir les alertes"`,
		`value="Envoyer"`,
		`<!--[if mso]><v:roundrect href="https://x"><center>Ouvrir Acme</center></v:roundrect><![endif]-->`,
		`aria-label="Open Acme"`,
	} {
		if !strings.Contains(string(out), fragment) {
			t.Fatalf("missing %q in\n%s", fragment, out)
		}
	}
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("fallbacks %v", diags.SourceFallbackKeys)
	}
}
