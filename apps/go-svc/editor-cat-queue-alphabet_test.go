package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
)

func editorCatQueueKeysInOrder(t *testing.T, api *editorCatAPI, scope *testenv.Scope, query string) []string {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=a.json&"+query), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	keys := []string{}
	for _, segment := range body.ContentEditorQueue.Segments {
		keys = append(keys, segment.Key)
	}
	return keys
}

func TestEditorCatQueueSortsByText(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	_, err := scope.Pool.Exec(t.Context(), `update projects set source_locale = 'en', target_locales = '["sv","de"]'::jsonb where id = $1`, scope.ProjectID)
	require.NoError(t, err)
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	for _, row := range []struct{ key, source, swedish, german string }{
		{"zebra", "Zebra", "Zebra", "Zebra"},
		{"none", "Banana", "", "Banane"},
		{"apple", "apple", "Äpple", "Äpfel sind gut"},
		{"blank", "Éclair", "  ", "Eclair"},
		{"duck", "Duck", "anka", "Ente"},
		{"ape", "Ape", "Apa", "Affe"},
	} {
		id := mustEditorCatKey(t, scope, fileID, row.key, row.source)
		if row.swedish != "" {
			mustEditorCatTranslation(t, scope, id, "sv", row.swedish, "draft")
		}
		mustEditorCatTranslation(t, scope, id, "de", row.german, "draft")
	}
	_, err = scope.Pool.Exec(t.Context(), `
		update project_translation_keys set position = array_position(array['zebra','none','apple','blank','duck','ape'], key)
		where project_id = $1`, scope.ProjectID)
	require.NoError(t, err)

	for _, tc := range []struct {
		name, query string
		want        []string
	}{
		{"source, capitals and accents beside their letter", "targetLocale=sv&queueSort=source_text_asc", []string{"ape", "apple", "none", "duck", "blank", "zebra"}},
		{"source, reversed", "targetLocale=sv&queueSort=source_text_desc", []string{"zebra", "blank", "duck", "none", "apple", "ape"}},
		{"Swedish has Ä after Z, and untranslated strings come last in file order", "targetLocale=sv&queueSort=target_text_asc", []string{"duck", "ape", "zebra", "apple", "none", "blank"}},
		{"untranslated strings come last in reverse too", "targetLocale=sv&queueSort=target_text_desc", []string{"apple", "zebra", "ape", "duck", "none", "blank"}},
		{"German has Ä beside A", "targetLocale=de&queueSort=target_text_asc", []string{"ape", "apple", "none", "blank", "duck", "zebra"}},
		{"shortest translation", "targetLocale=sv&queueSort=target_length_asc", []string{"ape", "duck", "zebra", "apple", "none", "blank"}},
		{"longest translation", "targetLocale=sv&queueSort=target_length_desc", []string{"zebra", "apple", "duck", "ape", "none", "blank"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.Equal(t, tc.want, editorCatQueueKeysInOrder(t, api, scope, tc.query))
			require.Equal(t, tc.want, editorCatQueueKeysInOrder(t, api, scope, tc.query+"&grouped=true"))
		})
	}
}

func TestEditorCatCollationNames(t *testing.T) {
	for locale, want := range map[string][]string{
		"sv":         {"sv-SE", "sv-Latn-SE", "sv-Latn", "sv", "und"},
		"pt_BR":      {"pt-BR", "pt-Latn-BR", "pt-Latn", "pt", "und"},
		"zh-TW":      {"zh-TW", "zh-Hant-TW", "zh-Hant", "zh", "und"},
		"sr-Latn-RS": {"sr-Latn-RS", "sr-Latn", "sr", "und"},
		"not a tag":  {"und"},
	} {
		for i := range want {
			want[i] += "-x-icu"
		}
		require.Equal(t, want, editorCatCollationNames(locale), locale)
	}
}

func TestEditorCatAlphabeticalSQLWithoutCollations(t *testing.T) {
	require.Equal(t, `lower(k.source_text)`, editorCatAlphabeticalSQL(`k.source_text`, ""))
}
