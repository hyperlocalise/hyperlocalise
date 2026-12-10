package translationfileparser

import (
	"strings"
	"testing"
)

// htmlTestSegment returns the parsed segment value for key, placeholders included.
func htmlTestSegment(t *testing.T, page, key string) string {
	t.Helper()
	entries, err := (HTMLParser{}).Parse([]byte(page))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	value, ok := entries[key]
	if !ok {
		t.Fatalf("no entry %q in %v", key, entries)
	}
	return value
}

func TestValidateHTMLInternalPlaceholders(t *testing.T) {
	t.Parallel()
	page := `<p>Get the <b>app</b> today.</p><img src="a.png" alt="App Store">`
	source := htmlTestSegment(t, page, "html.p")
	tokens := htmlPlaceholderToken.FindAllString(source, -1)
	if len(tokens) != 2 {
		t.Fatalf("want 2 placeholders in %q", source)
	}
	open, closing := tokens[0], tokens[1]

	accepted := map[string]string{
		"identical to source": source,
		"translated":          "Téléchargez l'" + open + "application" + closing + " aujourd'hui.",
		"tags moved":          open + "Application" + closing + " : téléchargez-la.",
	}
	for name, translated := range accepted {
		if err := ValidateHTMLInternalPlaceholders(source, translated); err != nil {
			t.Errorf("%s: unexpected error: %v", name, err)
		}
	}
	if err := ValidateHTMLInternalPlaceholders("App Store", "App Store"); err != nil {
		t.Errorf("plain text identical to source: unexpected error: %v", err)
	}

	rejected := map[string]string{
		"drops every tag":     "Téléchargez l'application aujourd'hui.",
		"drops the close tag": "Téléchargez l'" + open + "application aujourd'hui.",
		"unknown placeholder": "Téléchargez " + open + "l'app" + closing + " \x1eHLHTPH_000000000000_9\x1f",
		"stray sentinel byte": "Téléchargez " + open + "l'app" + closing + "\x1e",
	}
	for name, translated := range rejected {
		if err := ValidateHTMLInternalPlaceholders(source, translated); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
	if err := ValidateHTMLInternalPlaceholders("App Store", "App "+open+"Store"); err == nil {
		t.Error("plain text that gains a placeholder: want an error")
	}
}

// A translation that passes ValidateHTMLInternalPlaceholders must render, and one
// that fails it must fall back: the CLI marks a segment done once it passes.
func TestValidateHTMLInternalPlaceholdersAgreesWithRender(t *testing.T) {
	t.Parallel()
	page := `<p>Get the <b>app</b> today.</p>`
	source := htmlTestSegment(t, page, "html.p")
	tokens := htmlPlaceholderToken.FindAllString(source, -1)
	candidates := []string{
		source,
		"Téléchargez l'" + tokens[0] + "application" + tokens[1] + ".",
		tokens[0] + "Application" + tokens[1] + " : téléchargez-la.",
		"Téléchargez l'application.",
		"Téléchargez l'" + tokens[0] + "application.",
		"Téléchargez " + tokens[0] + "l'app" + tokens[1] + " \x1eHLHTPH_000000000000_9\x1f",
	}
	for _, translated := range candidates {
		valid := ValidateHTMLInternalPlaceholders(source, translated) == nil
		out, diags := MarshalHTML([]byte(page), map[string]string{"html.p": translated})
		fellBack := len(diags.SourceFallbackKeys) > 0
		if valid == fellBack {
			t.Errorf("translation %q: valid=%v but render fell back=%v (%s)", translated, valid, fellBack, out)
		}
		if valid && translated != source && strings.Contains(string(out), "Get the") {
			t.Errorf("translation %q rendered source: %s", translated, out)
		}
	}
}
