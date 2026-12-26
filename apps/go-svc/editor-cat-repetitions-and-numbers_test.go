package main

import (
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestEditorCatQueueFiltersByRepetitions(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileA := mustEditorCatSourceFile(t, scope, "a.json")
	fileB := mustEditorCatSourceFile(t, scope, "b.json")
	hiddenFile := mustEditorCatSourceFile(t, scope, "hidden.json")
	save := mustEditorCatKey(t, scope, fileA, "save", "Save")
	mustEditorCatKey(t, scope, fileA, "save again", "Save")
	mustEditorCatKey(t, scope, fileA, "lower", "save")
	mustEditorCatKey(t, scope, fileA, "cancel", "Cancel")
	mustEditorCatKey(t, scope, fileB, "cancel elsewhere", "Cancel")
	mustEditorCatKey(t, scope, fileA, "title", "Title")
	mustEditorCatKey(t, scope, hiddenFile, "title in hidden file", "Title")
	removed := mustEditorCatKey(t, scope, fileA, "removed", "Title")
	other := mustEditorCatKey(t, scope, fileA, "days.other", "{n} days")
	few := mustEditorCatKey(t, scope, fileA, "days.few", "{n} days")
	mustEditorCatTranslation(t, scope, save, "fr", "Enregistrer", "approved")
	for _, change := range []struct{ sql, id string }{
		{`update repository_source_files set is_hidden = true where id = $1`, hiddenFile},
		{`update project_translation_keys set hidden_by_sync_at = now() where id = $1`, removed},
		{`update project_translation_keys set plural_category = 'other' where id = $1`, other},
		{`update project_translation_keys set plural_category = 'few', plural_target_only = true where id = $1`, few},
	} {
		_, err := scope.Pool.Exec(t.Context(), change.sql, change.id)
		require.NoError(t, err)
	}

	for name, tc := range map[string]struct {
		sourcePath, queueFilter, search, locale string
		grouped                                 bool
		filter                                  map[string]any
		want                                    []string
	}{
		"every copy, the first one too":        {sourcePath: "a.json", filter: map[string]any{"repetitions": "repeated"}, want: []string{"save", "save again"}},
		"copies in other files on show":        {sourcePath: "*", filter: map[string]any{"repetitions": "repeated"}, want: []string{"save", "save again", "cancel", "cancel elsewhere"}},
		"once in the file":                     {sourcePath: "a.json", filter: map[string]any{"repetitions": "not_repeated"}, want: []string{"lower", "cancel", "title", "days.other"}},
		"once in the files on show":            {sourcePath: "*", filter: map[string]any{"repetitions": "not_repeated"}, want: []string{"lower", "title", "days.other"}},
		"a plural form the language uses":      {sourcePath: "a.json", locale: "pl", filter: map[string]any{"repetitions": "repeated"}, want: []string{"save", "save again", "days.other", "days.few"}},
		"nothing repeats":                      {sourcePath: "b.json", filter: map[string]any{"repetitions": "repeated"}, want: []string{}},
		"nothing repeats, so all are listed":   {sourcePath: "b.json", filter: map[string]any{"repetitions": "not_repeated"}, want: []string{"cancel elsewhere"}},
		"a copy the other filters leave out":   {sourcePath: "a.json", queueFilter: "untranslated", filter: map[string]any{"repetitions": "repeated"}, want: []string{"save again"}},
		"a copy the search leaves out":         {sourcePath: "a.json", search: "save again", filter: map[string]any{"repetitions": "repeated"}, want: []string{"save again"}},
		"any filter":                           {sourcePath: "a.json", queueFilter: "reviewed", filter: map[string]any{"match": "any", "repetitions": "not_repeated"}, want: []string{"save", "lower", "cancel", "title", "days.other"}},
		"merged":                               {sourcePath: "*", grouped: true, filter: map[string]any{"repetitions": "repeated"}, want: []string{"save again", "cancel"}},
		"a value from a newer version is left": {sourcePath: "b.json", filter: map[string]any{"repetitions": "first"}, want: []string{"cancel elsewhere"}},
	} {
		t.Run(name, func(t *testing.T) {
			query := editorCatFilterQuery(tc.sourcePath, tc.queueFilter, tc.filter)
			if tc.search != "" {
				query.Set("search", tc.search)
			}
			if tc.locale != "" {
				query.Set("targetLocale", tc.locale)
			}
			if tc.grouped {
				query.Set("grouped", "true")
			}
			keys, total := editorCatSearchQueue(t, api, scope, query.Encode())
			if tc.grouped {
				require.Len(t, keys, len(tc.want))
			} else {
				require.ElementsMatch(t, tc.want, keys)
			}
			require.Equal(t, len(tc.want), total)
		})
	}
}

// The count beside a string agrees with the filter: a plural form that only other languages use is no copy.
func TestEditorCatQueueCountsCopiesOfItsOwnLanguage(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	mustEditorCatKey(t, scope, fileID, "days.other", "{n} days")
	few := mustEditorCatKey(t, scope, fileID, "days.few", "{n} days")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set plural_category = 'few', plural_target_only = true where id = $1`, few)
	require.NoError(t, err)
	for locale, counted := range map[string]bool{"fr": false, "pl": true} {
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=a.json&targetLocale="+locale), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Equal(t, counted, strings.Contains(rec.Body.String(), `"repetitionCount":2`), locale)
	}
}

func TestEditorCatQueueFiltersByNumbers(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	numbers := []string{
		"7", " 42 ", "1,200.50", "1 200,50 €", "$1,200", "-5%", "25%", "12:30", "2026-12-26", "(3)", "#1", "+61 (0)2 5550 1234", "1\u00a0200",
		"½ 1", "1×2", "１２３", "٣٤", "१२", "1–2", "10²", "№ 5", "5 ★", "1\n2",
		"<b>100</b>", `<span class="price">9.99</span>`, "\x1eHLOXPH_6F30_0\x1f1,200\x1eHLOXPH_6330_1\x1f",
	}
	others := []string{
		"", " ", "—", "%", "½", "10 kg", "1st", "v2", "1e5", "第5章", "5 км", "2ª", "{0}", "{0} / {1}", "{count}", "%1$s", "5 {{n}}",
		"\x1eHLLQPH_6F30_0\x1f 5", "<b></b>", "Page 5", "٣ كتب", "https://example.com/1",
	}
	for _, source := range append(append([]string{}, numbers...), others...) {
		mustEditorCatKey(t, scope, fileID, "key "+source, source)
	}
	find := func(value string) []string {
		t.Helper()
		query := editorCatFilterQuery("a.json", "", map[string]any{"numbers": value})
		query.Set("limit", "100")
		keys, total := editorCatSearchQueue(t, api, scope, query.Encode())
		require.Len(t, keys, total)
		for i := range keys {
			keys[i] = keys[i][len("key "):]
		}
		return keys
	}
	require.ElementsMatch(t, numbers, find("only"))
	require.ElementsMatch(t, others, find("not_only"))
}
