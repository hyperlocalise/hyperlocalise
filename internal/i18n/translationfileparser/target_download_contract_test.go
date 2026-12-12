package translationfileparser

import (
	"strings"
	"testing"
)

// These tests pin down what a translation download is expected to be, the way translation
// management tools return one: the file comes back in the source file's own format, never
// as flat key/value JSON, with the same keys in the same structure and order, translated
// strings replaced and untranslated strings left as the source text.

// TestTargetDownloadIsTheSourceFormatWithEveryKey reads each written file back with the
// parser for its own format: it must parse, hold exactly the source's keys, carry the
// translation for translated strings and the source text for the rest.
func TestTargetDownloadIsTheSourceFormatWithEveryKey(t *testing.T) {
	for _, tc := range targetFromSourceCases {
		t.Run(tc.name, func(t *testing.T) {
			// Translate only the first string so both translated and untranslated keys are checked.
			translate := firstTranslation(tc.translate)
			values := translatedValuesForSource(t, tc.path, tc.source, translate)

			written, err := MarshalTargetFromSource(tc.path, []byte(tc.source), values, "en", "de")
			if err != nil {
				t.Fatalf("write target: %v", err)
			}

			source := parsedTexts(t, tc.path, tc.source)
			target := parsedTexts(t, tc.path, string(written))
			if len(target) != len(source) {
				t.Fatalf("target has %d keys, source has %d:\nsource %#v\ntarget %#v\n%s", len(target), len(source), source, target, written)
			}
			if keysAreHashesOfText(tc.path) {
				// The key changes with the text, so compare the strings themselves.
				targetTexts := map[string]bool{}
				for _, text := range target {
					targetTexts[text] = true
				}
				for _, sourceText := range source {
					want := sourceText
					if translation, ok := translate[sourceText]; ok {
						want = translation
					}
					if !targetTexts[want] {
						t.Errorf("target lacks %q:\n%s", want, written)
					}
				}
				return
			}
			for key, sourceText := range source {
				targetText, ok := target[key]
				if !ok {
					t.Errorf("target lost key %q:\n%s", key, written)
					continue
				}
				want := sourceText
				if translation, ok := values[key]; ok {
					want = translation
				} else if translation, ok := translate[sourceText]; ok {
					want = translation
				}
				if targetText != want && !keepsSourceBesideTranslation(tc.path) {
					t.Errorf("key %q = %q, want %q", key, targetText, want)
				}
			}
		})
	}
}

// TestTargetDownloadKeepsTheSourceKeyOrder checks that keys come back in the source's order,
// nested ones under their parents, not sorted or flattened.
func TestTargetDownloadKeepsTheSourceKeyOrder(t *testing.T) {
	for _, tc := range []struct {
		name, path, source string
		values             map[string]string
		// order lists text that must appear in the target in this order.
		order []string
		// absent lists text a flattened or sorted file would hold.
		absent []string
	}{
		{
			name:   "flat json",
			path:   "locales/en.json",
			source: "{\n  \"zeta\": \"Last\",\n  \"alpha\": \"First\",\n  \"mid\": \"Middle\"\n}\n",
			values: map[string]string{"alpha": "Premier"},
			order:  []string{`"zeta": "Last"`, `"alpha": "Premier"`, `"mid": "Middle"`},
		},
		{
			name:   "nested json",
			path:   "locales/en.json",
			source: "{\n  \"order\": {\n    \"title\": \"Orders\"\n  },\n  \"advertise\": {\n    \"about\": \"About\"\n  }\n}\n",
			values: map[string]string{"advertise.about": "À propos"},
			order:  []string{`"order": {`, `"title": "Orders"`, `"advertise": {`, `"about": "À propos"`},
			absent: []string{`"advertise.about"`, `"order.title"`},
		},
		{
			name:   "yaml",
			path:   "locales/en.yml",
			source: "zeta: Last\nhome:\n  title: Hello\nalpha: First\n",
			values: map[string]string{"home.title": "Bonjour"},
			order:  []string{"zeta: Last", "home:", "title: Bonjour", "alpha: First"},
			absent: []string{"home.title"},
		},
		{
			name:   "arb",
			path:   "lib/l10n/app_en.arb",
			source: "{\n  \"@@locale\": \"en\",\n  \"zeta\": \"Last\",\n  \"@zeta\": {\n    \"description\": \"Shown last\"\n  },\n  \"alpha\": \"First\"\n}\n",
			values: map[string]string{"alpha": "Premier"},
			order:  []string{`"@@locale": "fr"`, `"zeta": "Last"`, `"@zeta"`, `"description": "Shown last"`, `"alpha": "Premier"`},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			written, err := MarshalTargetFromSource(tc.path, []byte(tc.source), tc.values, "en", "fr")
			if err != nil {
				t.Fatalf("write target: %v", err)
			}
			content := string(written)
			last := -1
			for _, text := range tc.order {
				at := strings.Index(content, text)
				if at < 0 {
					t.Fatalf("target lacks %q:\n%s", text, content)
				}
				if at < last {
					t.Fatalf("%q is out of the source's order:\n%s", text, content)
				}
				last = at
			}
			for _, text := range tc.absent {
				if strings.Contains(content, text) {
					t.Fatalf("target holds %q, as a flattened file would:\n%s", text, content)
				}
			}
		})
	}
}

func firstTranslation(translate map[string]string) map[string]string {
	first := ""
	for source := range translate {
		if first == "" || source < first {
			first = source
		}
	}
	return map[string]string{first: translate[first]}
}

func parsedTexts(t *testing.T, path, content string) map[string]string {
	t.Helper()
	ingested, err := NewDefaultStrategy().ParseIngestEntriesWithSourceLocale(path, []byte(content), "en", "en")
	if err != nil {
		t.Fatalf("parse %s: %v\n%s", path, err, content)
	}
	texts := make(map[string]string, len(ingested))
	for key, entry := range ingested {
		texts[strings.TrimSpace(key)] = entry.Text
	}
	return texts
}

// keepsSourceBesideTranslation reports formats whose parser reads the source column or
// element back, so the translation sits beside it rather than in place of it.
func keepsSourceBesideTranslation(path string) bool {
	switch strings.ToLower(path[strings.LastIndex(path, "."):]) {
	case ".xlf", ".xliff", ".xlif", ".xcstrings", ".ts", ".po", ".pot", ".csv", ".tsv":
		return true
	default:
		return false
	}
}

// keysAreHashesOfText reports formats whose keys are derived from the string's text.
func keysAreHashesOfText(path string) bool {
	return strings.EqualFold(path[strings.LastIndex(path, "."):], ".liquid")
}
