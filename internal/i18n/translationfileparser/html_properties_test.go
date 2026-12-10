package translationfileparser

import (
	"html"
	"slices"
	"strings"
	"testing"
)

// htmlPropertyPages are the shared HTML fixtures plus a page built to hit the awkward cases:
// repeated and nested inline tags, attributes inside inline tags, void-element attributes,
// entities, head metadata and sibling blocks whose split keys collide with sentence keys.
func htmlPropertyPages(t *testing.T) map[string][]byte {
	t.Helper()
	pages := map[string][]byte{
		"synthetic": []byte(`<html><head><title>Welcome</title><meta name="description" content="A short description"></head><body>
<h1>Hello <em>there</em>, <strong>friend</strong>!</h1>
<p>Read the <a href="/terms" title="Terms of use">terms</a> and the <a href="/privacy">privacy <b>policy</b></a> today.</p>
<p>Tom &amp; Jerry cost <span>$9.99</span> &mdash; <i>only</i> <i>today</i>.</p>
<ul><li>First <b>item</b></li><li>Second</li></ul>
<img src="a.png" alt="App Store"><img src="b.png" alt="Google Play">
<table><tr><td>2026</td><td>Download <u>now</u></td></tr></table>
</body></html>`),
	}
	for _, name := range []string{"email-layout.html", "en-US.html", "formatting-test.html", "sentence-keys.html"} {
		pages[name] = readFixture(t, "tests/html/"+name)
	}
	return pages
}

// translateKeepingPlaceholders stands in for a model that translates the text around every
// placeholder and keeps them all.
func translateKeepingPlaceholders(source string) string {
	return "FR " + source
}

// The placeholder check and the renderer must agree for every segment of every page: a
// translation passes the check exactly when it renders without falling back to the source.
// The CLI marks a segment completed once it passes, so a disagreement is a lying lockfile.
func TestHTMLPlaceholderCheckAgreesWithRenderOnEveryFixture(t *testing.T) {
	t.Parallel()
	for name, page := range htmlPropertyPages(t) {
		sources, err := (HTMLParser{}).Parse(page)
		if err != nil {
			t.Fatalf("%s: parse: %v", name, err)
		}
		translated := make(map[string]string, len(sources))
		for key, source := range sources {
			translated[key] = translateKeepingPlaceholders(source)
		}
		checked := 0
		for key, source := range sources {
			tokens := htmlPlaceholderToken.FindAllString(source, -1)
			candidates := map[string]string{
				"identical":  source,
				"translated": translateKeepingPlaceholders(source),
				"unknown":    translateKeepingPlaceholders(source) + "\x1eHLHTPH_000000000000_99\x1f",
				"stray byte": translateKeepingPlaceholders(source) + "\x1f",
			}
			if len(tokens) > 0 {
				reordered := slices.Clone(tokens)
				slices.Reverse(reordered)
				candidates["reordered"] = "FR " + strings.Join(reordered, " mot ")
				candidates["dropped one"] = strings.Replace(translateKeepingPlaceholders(source), tokens[len(tokens)-1], "", 1)
				candidates["dropped all"] = htmlPlaceholderToken.ReplaceAllString(translateKeepingPlaceholders(source), "")
			}
			for label, candidate := range candidates {
				valid := ValidateHTMLInternalPlaceholders(source, candidate) == nil
				values := make(map[string]string, len(translated))
				for k, v := range translated {
					values[k] = v
				}
				values[key] = candidate
				_, diags := MarshalHTML(page, values)
				fellBack := slices.Contains(diags.SourceFallbackKeys, key)
				if valid == fellBack {
					t.Errorf("%s %s (%s): check says valid=%v, render fell back=%v for %q", name, key, label, valid, fellBack, candidate)
				}
				checked++
			}
		}
		if checked == 0 {
			t.Fatalf("%s: no segments checked", name)
		}
	}
}

// Rebuilding split-layout translations as sentences must render the same page the split values
// render, and every rebuilt sentence must pass the placeholder check.
func TestHTMLValuesForSentenceKeysMatchesSplitRenderOnEveryFixture(t *testing.T) {
	t.Parallel()
	for name, page := range htmlPropertyPages(t) {
		_, splitSources, err := parseHTMLDocumentSplittingInline(page)
		if err != nil {
			t.Fatalf("%s: parse split: %v", name, err)
		}
		sentences, err := (HTMLParser{}).Parse(page)
		if err != nil {
			t.Fatalf("%s: parse: %v", name, err)
		}
		splitValues := make(map[string]string, len(splitSources))
		for key, source := range splitSources {
			splitValues[key] = translateKeepingPlaceholders(source)
		}

		converted, sources := HTMLValuesForSentenceKeys(page, splitValues)
		for key, value := range converted {
			source, ok := sentences[key]
			if !ok {
				t.Errorf("%s: converted key %q is not a sentence key", name, key)
				continue
			}
			if err := ValidateHTMLInternalPlaceholders(source, value); err != nil {
				t.Errorf("%s %s: %v", name, key, err)
			}
			if len(sources[key]) == 0 {
				t.Errorf("%s %s: no source keys recorded", name, key)
			}
		}
		// Every split value is used by exactly one rebuilt sentence.
		used := map[string]string{}
		for sentence, pieces := range sources {
			for _, piece := range pieces {
				if other, dup := used[piece]; dup {
					t.Errorf("%s: piece %q used by %q and %q", name, piece, other, sentence)
				}
				used[piece] = sentence
			}
		}
		for key := range splitValues {
			if _, ok := used[key]; !ok {
				t.Errorf("%s: split value %q was not used", name, key)
			}
		}

		splitPage, _ := MarshalHTML(page, splitValues)
		sentencePage, sentenceDiags := MarshalHTML(page, converted)
		if got, want := collapseSpaceForCompare(string(sentencePage)), collapseSpaceForCompare(string(splitPage)); got != want {
			t.Errorf("%s: rebuilt sentences render a different page\nsplit:    %s\nsentence: %s", name, want, got)
		}
		for key := range converted {
			if slices.Contains(sentenceDiags.SourceFallbackKeys, key) {
				t.Errorf("%s: rebuilt %q fell back to source", name, key)
			}
		}
	}
}

// Leaving out any one split piece leaves out exactly the sentence it belongs to.
func TestHTMLValuesForSentenceKeysDropsOnlyIncompleteSentences(t *testing.T) {
	t.Parallel()
	for name, page := range htmlPropertyPages(t) {
		_, splitSources, err := parseHTMLDocumentSplittingInline(page)
		if err != nil {
			t.Fatalf("%s: parse split: %v", name, err)
		}
		full := make(map[string]string, len(splitSources))
		for key, source := range splitSources {
			full[key] = translateKeepingPlaceholders(source)
		}
		complete, sources := HTMLValuesForSentenceKeys(page, full)
		owner := map[string]string{}
		for sentence, pieces := range sources {
			for _, piece := range pieces {
				owner[piece] = sentence
			}
		}
		for missing := range splitSources {
			values := make(map[string]string, len(full))
			for k, v := range full {
				if k != missing {
					values[k] = v
				}
			}
			partial, _ := HTMLValuesForSentenceKeys(page, values)
			for key := range complete {
				_, kept := partial[key]
				if key == owner[missing] && kept {
					t.Errorf("%s: without %q, sentence %q must be left out, got %q", name, missing, key, partial[key])
				}
				if key != owner[missing] && !kept {
					t.Errorf("%s: without %q, unrelated sentence %q was dropped", name, missing, key)
				}
			}
		}
	}
}

// collapseSpaceForCompare decodes entities and collapses whitespace, so two renders compare by
// the text a browser shows.
func collapseSpaceForCompare(s string) string {
	return strings.Join(strings.Fields(html.UnescapeString(s)), " ")
}

// FuzzHTMLValuesForSentenceKeys feeds arbitrary stored values, in either key layout, to the
// conversion. It must not panic, every value it builds must pass the placeholder check, and a
// rebuilt sentence must never be its untranslated source unless its pieces were.
func FuzzHTMLValuesForSentenceKeys(f *testing.F) {
	f.Add("Bonjour", "gras", "monde.", "", false)
	f.Add("Bonjour", "gras\x1f", "monde.", "x", false)
	f.Add("", "gras", "monde.", "Deuxième", true)
	f.Add("<i>", "\x1eHLHTPH_000000000000_0\x1f", "", "ici", true)
	page := []byte(`<html><body><p>Hello <strong>bold</strong> world.</p><p>Second <em>line</em> here.</p><img src="a.png" alt="App Store"></body></html>`)
	sentences, err := (HTMLParser{}).Parse(page)
	if err != nil {
		f.Fatal(err)
	}
	f.Fuzz(func(t *testing.T, first, bold, rest, alt string, sentenceLayout bool) {
		values := map[string]string{"html.body.p": first, "html.body.p.strong": bold, "html.body.p.2": rest, "html.body.img.alt": alt}
		if sentenceLayout {
			values = map[string]string{"html.body.p": first + sentences["html.body.p"][len("Hello "):], "html.body.img.alt": alt}
		}
		converted, sources := HTMLValuesForSentenceKeys(page, values)
		for key, value := range converted {
			source, ok := sentences[key]
			if !ok {
				continue
			}
			if _, built := sources[key]; !built {
				t.Fatalf("%s has no source keys", key)
			}
			if !sentenceLayout && key == "html.body.p" && sources[key] != nil && len(sources[key]) > 1 {
				if err := ValidateHTMLInternalPlaceholders(source, value); err != nil {
					t.Fatalf("rebuilt %s = %q fails the check: %v", key, value, err)
				}
				if value == source && (first != "Hello" || bold != "bold" || rest != "world.") {
					t.Fatalf("rebuilt %s is the source %q from values %q", key, value, values)
				}
			}
		}
	})
}
