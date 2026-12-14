package entrysplit

import (
	"testing"
)

func TestParserModeForSource(t *testing.T) {
	cases := map[string]struct {
		path    string
		content string
		want    string
	}{
		"arb":      {"lib/l10n/app_en.arb", `{}`, "arb"},
		"php":      {"lang/en/messages.php", `<?php return [];`, "php_array"},
		"formatjs": {"lang/en.json", `{"a":{"defaultMessage":"Hi"}}`, "formatjs"},
		"json":     {"lang/en.json", `{"a":"Hi"}`, "json"},
		"html":     {"index.html", `<p>Hi</p>`, "other"},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			if got := ParserModeForSource(tc.path, []byte(tc.content)); got != tc.want {
				t.Fatalf("ParserModeForSource(%q) = %q, want %q", tc.path, got, tc.want)
			}
		})
	}
}

func TestExtractEntriesReadsJSONAndSplitsWithSRX(t *testing.T) {
	content := []byte(`{"home":{"title":"Welcome"},"intro":"Hello there. Welcome back."}`)

	plain, err := ExtractEntries("en.json", content, ExtractOptions{Locale: "en"})
	if err != nil {
		t.Fatal(err)
	}
	if plain["home.title"] != "Welcome" || plain["intro"] != "Hello there. Welcome back." {
		t.Fatalf("unexpected entries: %#v", plain)
	}

	split, err := ExtractEntries("en.json", content, ExtractOptions{Locale: "en", SRX: "default"})
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := split["intro#srx.1"]; !ok {
		t.Fatalf("expected SRX span keys, got %#v", split)
	}
	if _, ok := split["intro"]; ok {
		t.Fatalf("expected the split key to replace the whole string, got %#v", split)
	}
}

func TestExtractEntriesReadsHTML(t *testing.T) {
	entries, err := ExtractEntries("page.html", []byte(`<html><body><h1>Title</h1><p>Body text</p></body></html>`), ExtractOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) == 0 {
		t.Fatal("expected HTML entries")
	}
}

func TestExtractEntriesKeepsFileOrderThroughSRX(t *testing.T) {
	content := []byte(`{"zeta":"Last one. Really.","alpha":"First"}`)
	split, err := ExtractEntries("en.json", content, ExtractOptions{Locale: "en", SRX: "default"})
	if err != nil {
		t.Fatal(err)
	}
	order, ok := split["__hl_order"].([]string)
	if !ok {
		t.Fatalf("expected the file order, got %#v", split)
	}
	want := []string{"zeta#srx.0", "zeta#srx.1", "alpha"}
	if len(order) != len(want) {
		t.Fatalf("order = %v, want %v", order, want)
	}
	for index := range want {
		if order[index] != want[index] {
			t.Fatalf("order = %v, want %v", order, want)
		}
	}
}
