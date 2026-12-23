package spellcheck

import (
	"errors"
	"slices"
	"testing"

	"github.com/stretchr/testify/require"
)

// wordLists is a Lookup over one word list for each locale.
func wordLists(lists map[string][]string) Lookup {
	return func(locale, word string) (bool, error) {
		return slices.Contains(lists[locale], word), nil
	}
}

func misspelled(t *testing.T, locale, target, source string, accepted AcceptedWords, lists map[string][]string) []string {
	t.Helper()
	var siblings []string
	for other := range lists {
		if other != locale && other[:2] == locale[:2] {
			siblings = append(siblings, other)
		}
	}
	var out []string
	for _, word := range WordsToCheck(target, source, accepted) {
		correct, err := IsCorrect(locale, siblings, word, wordLists(lists))
		require.NoError(t, err)
		if !correct {
			out = append(out, word.Text)
		}
	}
	return out
}

func TestIsCorrect(t *testing.T) {
	tests := []struct {
		name           string
		locale         string
		target, source string
		accepted       AcceptedWords
		lists          map[string][]string
		want           []string
	}{
		{name: "word from the source", locale: "fr-FR", target: "Ouvrir Crowdin", source: "Open Crowdin", lists: map[string][]string{"fr-FR": {"Ouvrir"}}},
		{name: "word missing from the source", locale: "fr-FR", target: "Ouvrir Crowdin", source: "Open", lists: map[string][]string{"fr-FR": {"Ouvrir"}}, want: []string{"Crowdin"}},
		{name: "source word with a new first letter", locale: "de-DE", target: "Workflow webhook", source: "workflow Webhook"},
		{name: "source word in capitals", locale: "de-DE", target: "WORKFLOW", source: "Workflow"},
		{name: "name with the wrong capitals", locale: "de-DE", target: "github", source: "GitHub", want: []string{"github"}},
		{name: "capitals a dictionary requires", locale: "de-DE", target: "Iphone IPhone iPhone", source: "iPhone", accepted: NewAcceptedWordsWithCase(nil, []string{"iPhone"}), want: []string{"Iphone", "IPhone"}},
		{name: "capitals a dictionary phrase requires", locale: "de-DE", target: "zorblax quuxware Zorblax Quuxware zorblax", source: "Zorblax Quuxware", accepted: NewAcceptedWordsWithCase(nil, []string{"Zorblax Quuxware"}), want: []string{"zorblax", "quuxware"}},
		{name: "placeholder names are not source words", locale: "de-DE", target: "nmae", source: "{nmae}", want: []string{"nmae"}},
		{name: "spelling of a regional variant", locale: "en-GB", target: "color Crowdin", source: "color Crowdin", lists: map[string][]string{"en-GB": {"colour"}, "en-US": {"color"}}, want: []string{"color"}},
		{name: "Portuguese variant spelling", locale: "pt-PT", target: "registro API", source: "registro API", lists: map[string][]string{"pt-PT": {"registo"}, "pt-BR": {"registro", "API"}, "en-US": {"API"}}, want: []string{"registro"}},
		{name: "typographic apostrophe", locale: "it-IT", target: "dell’area dell’arae", lists: map[string][]string{"it-IT": {"dell'area"}}, want: []string{"dell’arae"}},
		{name: "article before a source word", locale: "it-IT", target: "l’app Dell'app dell’appp del'app", source: "App", want: []string{"dell’appp", "del'app"}},
		{name: "apostrophe without a source word", locale: "en-US", target: "wouldn'd", lists: map[string][]string{"en-US": {"wouldn", "d"}}, want: []string{"wouldn'd"}},
		{name: "hyphenated words", locale: "de-DE", target: "API-Zugriff API-Zugrif Glossar-Import", source: "API", lists: map[string][]string{"de-DE": {"Zugriff", "Glossar", "Import"}}, want: []string{"API-Zugrif"}},
		{name: "Vietnamese tone styles", locale: "vi-VN", target: "hóa Khóa HỦY hoá", lists: map[string][]string{"vi-VN": {"hoá", "Khoá", "HUỶ"}}},
		{name: "Vietnamese tone after qu", locale: "vi-VN", target: "qúy", lists: map[string][]string{"vi-VN": {"quý"}}, want: []string{"qúy"}},
		{name: "Vietnamese decomposed letters", locale: "vi-VN", target: "ho\u0301a", lists: map[string][]string{"vi-VN": {"hoá"}}},
		{name: "tone styles only in Vietnamese", locale: "es-ES", target: "hóa", lists: map[string][]string{"es-ES": {"hoá"}}, want: []string{"hóa"}},
		{name: "Indonesian commands", locale: "id-ID", target: "Masukkan Masukan", lists: map[string][]string{"id-ID": {"dimasukkan"}}, want: []string{"Masukan"}},
		{name: "Turkish suffix on a source name", locale: "tr-TR", target: "Docker'daki Docker'dakilerden docker'da", source: "Docker", want: []string{"Docker'dakilerden", "docker'da"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			require.Equal(t, tt.want, misspelled(t, tt.locale, tt.target, tt.source, tt.accepted, tt.lists))
		})
	}
}

// qavalidate collects the lookups first and answers them in one Hunspell run.
func TestIsCorrectLooksUpTheSameWordsForEveryAnswer(t *testing.T) {
	type query struct{ locale, word string }
	record := func(locale string, word Word, answer func(query) bool) map[query]bool {
		asked := map[query]bool{}
		_, err := IsCorrect(locale, []string{"xx-1", "xx-2"}, word, func(locale, text string) (bool, error) {
			q := query{locale, text}
			asked[q] = true
			return text != word.Text && answer(q), nil
		})
		require.NoError(t, err)
		return asked
	}
	for _, tt := range []struct{ locale, text, source string }{
		{"it-IT", "dell’add-on", "Add-on"},
		{"vi-VN", "tự-hóa", ""},
		{"id-ID", "Masukkan-API", "API"},
		{"tr-TR", "Docker'daki", "Docker"},
	} {
		word := WordsToCheck(tt.text, tt.source, AcceptedWords{})[0]
		all := record(tt.locale, word, func(query) bool { return false })
		require.Equal(t, all, record(tt.locale, word, func(query) bool { return true }), tt.text)
	}
}

func TestIsCorrectReturnsLookupErrors(t *testing.T) {
	boom := errors.New("boom")
	calls := 0
	_, err := IsCorrect("de-DE", nil, Word{Text: "API-Zugriff"}, func(string, string) (bool, error) {
		calls++
		if calls > 1 {
			return false, boom
		}
		return false, nil
	})
	require.ErrorIs(t, err, boom)
}

func TestRegistrySiblings(t *testing.T) {
	registry := LoadRegistry()
	require.Equal(t, []string{"en-AU", "en-US"}, registry.Siblings("en-GB"))
	require.Equal(t, []string{"pt-BR"}, registry.Siblings("pt-PT"))
	require.Empty(t, registry.Siblings("fr-FR"))
}
