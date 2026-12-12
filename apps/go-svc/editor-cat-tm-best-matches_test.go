package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestEditorCatTmBestMatches(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	low := mustMemoryEntry(t, scope, memoryID, "en", "fr", "Click Save to continue", "Cliquez sur Enregistrer pour continuer")
	high := mustMemoryEntry(t, scope, memoryID, "en", "fr", "Click Save to continue now", "Cliquez sur Enregistrer maintenant")
	other := mustMemoryEntry(t, scope, memoryID, "en", "de", "Cancel", "Abbrechen")
	for id, score := range map[string]int{low: 72, high: 96, other: 100} {
		_, err := scope.Pool.Exec(t.Context(), `update memory_entries set match_score=$2 where id=$1`, id, score)
		require.NoError(t, err)
	}
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/tm-best-matches"), `{
		"sourceLocale":"en","targetLocale":"fr",
		"segments":[
			{"externalStringId":"save","sourceText":"Click Save to continue"},
			{"externalStringId":"cancel","sourceText":"Cancel"},
			{"externalStringId":"blank","sourceText":"  "},
			{"externalStringId":"wild","sourceText":"100%_off"}
		]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Matches []editorCatTmBestMatch `json:"matches"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	// The best scored entry wins; other locales, blank text and unmatched strings are left out.
	require.Equal(t, []editorCatTmBestMatch{{ExternalStringID: "save", MatchPercent: 96}}, body.Matches)
}

func TestEditorCatTmBestMatchesInvalid(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	path := editorCatPathFor(scope, "/files/detail/cat/tm-best-matches")
	tooMany := make([]string, editorCatTmBestMatchMaxSegments+1)
	for i := range tooMany {
		tooMany[i] = `{"externalStringId":"s` + strings.Repeat("x", i+1) + `","sourceText":"a"}`
	}
	for name, payload := range map[string]string{
		"no segments":       `{"sourceLocale":"en","targetLocale":"fr","segments":[]}`,
		"no target locale":  `{"sourceLocale":"en","targetLocale":"","segments":[{"externalStringId":"a","sourceText":"a"}]}`,
		"duplicate segment": `{"sourceLocale":"en","targetLocale":"fr","segments":[{"externalStringId":"a","sourceText":"a"},{"externalStringId":"a","sourceText":"b"}]}`,
		"too many segments": `{"sourceLocale":"en","targetLocale":"fr","segments":[` + strings.Join(tooMany, ",") + `]}`,
	} {
		rec := editorCatRequestScope(api, scope, http.MethodPost, path, payload)
		require.Equal(t, http.StatusBadRequest, rec.Code, name)
	}
}
