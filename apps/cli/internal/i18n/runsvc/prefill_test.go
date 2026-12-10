package runsvc

import (
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

func TestApplyPrefilledEntriesFlatRequiresTargetPath(t *testing.T) {
	t.Parallel()
	tasks := []Task{{TargetPath: "out-fr.json", TargetLocale: "fr", EntryKey: "hello", SourcePath: "in.json", SourceLocale: "en"}}
	_, _, _, err := applyPrefilledEntries(tasks, map[string]stagedOutput{}, map[string]string{"hello": "bonjour"}, nil, "")
	if err == nil || !strings.Contains(err.Error(), "prefilled-target-path is required") {
		t.Fatalf("expected flat target path error, got %v", err)
	}
}

func TestApplyPrefilledEntriesLocaleKeyedRejectsTargetPath(t *testing.T) {
	t.Parallel()
	tasks := []Task{{TargetPath: "out-fr.json", TargetLocale: "fr", EntryKey: "hello", SourcePath: "in.json", SourceLocale: "en"}}
	_, _, _, err := applyPrefilledEntries(tasks, map[string]stagedOutput{}, nil, map[string]map[string]string{
		"fr": {"hello": "bonjour"},
	}, "out-fr.json")
	if err == nil || !strings.Contains(err.Error(), "must not be set") {
		t.Fatalf("expected locale-keyed target path error, got %v", err)
	}
}

func TestApplyPrefilledEntriesLocaleKeyedAcrossLocales(t *testing.T) {
	t.Parallel()
	tasks := []Task{
		{TargetPath: "out-fr.json", TargetLocale: "fr", EntryKey: "hello", SourcePath: "in.json", SourceLocale: "en"},
		{TargetPath: "out-fr.json", TargetLocale: "fr", EntryKey: "bye", SourcePath: "in.json", SourceLocale: "en"},
		{TargetPath: "out-de.json", TargetLocale: "de", EntryKey: "hello", SourcePath: "in.json", SourceLocale: "en"},
		{TargetPath: "out-de.json", TargetLocale: "de", EntryKey: "bye", SourcePath: "in.json", SourceLocale: "en"},
	}
	staged := map[string]stagedOutput{}
	filtered, reused, warnings, err := applyPrefilledEntries(tasks, staged, nil, map[string]map[string]string{
		"fr": {"hello": "bonjour"},
		"de": {"hello": "hallo", "bye": "tschüss"},
		"es": {"hello": "hola"},
	}, "")
	if err != nil {
		t.Fatalf("applyPrefilledEntries: %v", err)
	}
	if reused != 3 {
		t.Fatalf("expected 3 reused entries, got %d", reused)
	}
	if len(filtered) != 1 || filtered[0].EntryKey != "bye" || filtered[0].TargetLocale != "fr" {
		t.Fatalf("expected only fr/bye remaining, got %+v", filtered)
	}
	fr := staged["out-fr.json"]
	if fr.entries["hello"] != "bonjour" {
		t.Fatalf("expected fr hello staged, got %+v", fr.entries)
	}
	de := staged["out-de.json"]
	if de.entries["hello"] != "hallo" || de.entries["bye"] != "tschüss" {
		t.Fatalf("expected de entries staged, got %+v", de.entries)
	}
	joined := strings.Join(warnings, "\n")
	if !strings.Contains(joined, "prefilled_entries_unknown_locale locale=es") {
		t.Fatalf("expected unknown locale warning, got %v", warnings)
	}
	if !strings.Contains(joined, "prefilled_entries_reused_by_locale count=3") {
		t.Fatalf("expected reuse warning, got %v", warnings)
	}
}

func TestApplyPrefilledEntriesLocaleKeyedErrorsWhenNoLocalesMatch(t *testing.T) {
	t.Parallel()
	tasks := []Task{{TargetPath: "out-fr.json", TargetLocale: "fr", EntryKey: "hello", SourcePath: "in.json", SourceLocale: "en"}}
	_, _, warnings, err := applyPrefilledEntries(tasks, map[string]stagedOutput{}, nil, map[string]map[string]string{
		"es": {"hello": "hola"},
	}, "")
	if err == nil || !strings.Contains(err.Error(), "matched no planned locales") {
		t.Fatalf("expected no-match error, got %v", err)
	}
	if len(warnings) == 0 || !strings.Contains(warnings[0], "unknown_locale") {
		t.Fatalf("expected unknown locale warning, got %v", warnings)
	}
}

func TestApplyPrefilledEntriesFlatStillWorks(t *testing.T) {
	t.Parallel()
	tasks := []Task{
		{TargetPath: "out-fr.json", TargetLocale: "fr", EntryKey: "hello", SourcePath: "in.json", SourceLocale: "en"},
		{TargetPath: "out-de.json", TargetLocale: "de", EntryKey: "hello", SourcePath: "in.json", SourceLocale: "en"},
	}
	staged := map[string]stagedOutput{}
	filtered, reused, warnings, err := applyPrefilledEntries(tasks, staged, map[string]string{"hello": "bonjour"}, nil, "out-fr.json")
	if err != nil {
		t.Fatalf("applyPrefilledEntries: %v", err)
	}
	if reused != 1 || len(filtered) != 1 || filtered[0].TargetLocale != "de" {
		t.Fatalf("unexpected flat result reused=%d filtered=%+v", reused, filtered)
	}
	if !strings.Contains(strings.Join(warnings, "\n"), "prefilled_entries_reused target=out-fr.json count=1") {
		t.Fatalf("expected flat reuse warning, got %v", warnings)
	}
}

func TestApplyPrefilledEntriesTranslatesBrokenMarkdownPrefillsInstead(t *testing.T) {
	t.Parallel()
	source := "Open [docs](https://example.com) now.\n\nSecond paragraph here.\n"
	parsed, err := translationfileparser.MarkdownParser{}.Parse([]byte(source))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	const linkKey, plainKey = "md.Paragraph[0]/line[0]", "md.Paragraph[1]/line[0]"
	task := func(key string) Task {
		return Task{TargetPath: "out-fr.md", TargetLocale: "fr", EntryKey: key, SourcePath: "in.md", SourceLocale: "en", SourceText: parsed[key]}
	}
	tasks := []Task{
		task(linkKey),
		task(plainKey),
		{TargetPath: "out-fr.json", TargetLocale: "fr", EntryKey: "hello", SourcePath: "in.json", SourceLocale: "en", SourceText: "Hello"},
	}
	staged := map[string]stagedOutput{}
	filtered, reused, warnings, err := applyPrefilledEntries(tasks, staged, nil, map[string]map[string]string{
		"fr": {
			// The link's placeholders are gone, as machine translation can leave them.
			linkKey:  "Ouvrir maintenant.",
			plainKey: "Deuxième paragraphe.",
			"hello":  "Bonjour",
		},
	}, "")
	if err != nil {
		t.Fatalf("applyPrefilledEntries: %v", err)
	}
	if reused != 2 {
		t.Fatalf("expected 2 reused entries, got %d", reused)
	}
	if len(filtered) != 1 || filtered[0].EntryKey != linkKey {
		t.Fatalf("expected only the broken markdown entry left to translate, got %+v", filtered)
	}
	if _, ok := staged["out-fr.md"].entries[linkKey]; ok {
		t.Fatalf("did not expect the broken prefill to be staged, got %+v", staged["out-fr.md"].entries)
	}
	if staged["out-fr.md"].entries[plainKey] != "Deuxième paragraphe." || staged["out-fr.json"].entries["hello"] != "Bonjour" {
		t.Fatalf("expected the valid prefills staged, got %+v", staged)
	}
	if !strings.Contains(strings.Join(warnings, "\n"), "prefilled_entries_rejected_by_locale count=1") {
		t.Fatalf("expected rejected warning, got %v", warnings)
	}
}

func TestApplyPrefilledEntriesTranslatesHTMLPrefillsMissingPlaceholders(t *testing.T) {
	t.Parallel()
	parsed, err := translationfileparser.HTMLParser{}.Parse([]byte(`<p>Get the <b>app</b> today.</p><img src="a.png" alt="App Store">`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	const tagKey, altKey = "html.p", "html.img.alt"
	task := func(key string) Task {
		return Task{TargetPath: "out-fr.html", TargetLocale: "fr", EntryKey: key, SourcePath: "in.html", SourceLocale: "en", SourceText: parsed[key]}
	}
	staged := map[string]stagedOutput{}
	filtered, reused, _, err := applyPrefilledEntries([]Task{task(tagKey), task(altKey)}, staged, nil, map[string]map[string]string{
		"fr": {
			// The <b> placeholders are gone: the renderer would write the source.
			tagKey: "Téléchargez l'application aujourd'hui.",
			// Brand names stay as they are.
			altKey: "App Store",
		},
	}, "")
	if err != nil {
		t.Fatalf("applyPrefilledEntries: %v", err)
	}
	if reused != 1 || len(filtered) != 1 || filtered[0].EntryKey != tagKey {
		t.Fatalf("expected only the broken html entry left to translate, reused=%d filtered=%+v", reused, filtered)
	}
	if staged["out-fr.html"].entries[altKey] != "App Store" {
		t.Fatalf("expected the identical alt text staged, got %+v", staged["out-fr.html"].entries)
	}
}
