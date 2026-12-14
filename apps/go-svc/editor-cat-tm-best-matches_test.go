package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestEditorCatTmBestMatches(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	exact := mustMemoryEntry(t, scope, memoryID, "en", "fr", "Click Save to continue", "Cliquez sur Enregistrer pour continuer")
	mustMemoryEntry(t, scope, memoryID, "en", "fr", "Click Save to continue now", "Cliquez sur Enregistrer maintenant")
	mustMemoryEntry(t, scope, memoryID, "en", "de", "Cancel", "Abbrechen")
	mustMemoryEntry(t, scope, memoryID, "en", "fr", "us", "nous")
	// The stored score is a quality hint, not how close the entry is to the segment.
	_, err := scope.Pool.Exec(t.Context(), `update memory_entries set match_score=72 where id=$1`, exact)
	require.NoError(t, err)
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/tm-best-matches"), `{
		"sourceLocale":"en","targetLocale":"fr",
		"segments":[
			{"externalStringId":"save","sourceText":"Click Save to continue"},
			{"externalStringId":"later","sourceText":"Click Save to continue later"},
			{"externalStringId":"cancel","sourceText":"Cancel"},
			{"externalStringId":"country","sourceText":"US"},
			{"externalStringId":"blank","sourceText":"  "},
			{"externalStringId":"wild","sourceText":"100%_off"}
		]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Matches []editorCatTmBestMatch `json:"matches"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	// Scores are computed between the sources as pre-translation does. Other locales, blank text,
	// unmatched strings and "us" for "US" (case is kept) are left out.
	require.Equal(t, []editorCatTmBestMatch{
		{ExternalStringID: "save", MatchPercent: 100},
		{ExternalStringID: "later", MatchPercent: 82},
	}, body.Matches)
}

func TestEditorCatTmBestMatchesInContext(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	// A homograph: one source text, a unit per context.
	for _, unit := range []struct{ segmentKey, context, target string }{
		{"dialog.close", "Button that closes the dialog", "Fermer"},
		{"distance.close", "Adjective: near", "Proche"},
	} {
		_, err := scope.Pool.Exec(t.Context(), `
            insert into memory_entries (
                memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text,
                match_score, provenance, created_by_user_id, metadata
            ) values ($1, 'en', 'fr', 'Close', 'Close', $2, 100, 'manual', $3,
                jsonb_build_object('segmentKey', $4::text, 'context', $5::text))`,
			memoryID, unit.target, scope.UserID, unit.segmentKey, unit.context)
		require.NoError(t, err)
	}
	keyID := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_translation_keys (
            id, organization_id, project_id, key, context, source_text, normalized_source_text
        ) values ($1, $2, $3, 'dialog.close', 'Button that closes the dialog', 'Close', 'close')`,
		keyID, scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)

	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/tm-best-matches"), `{
		"sourceLocale":"en","targetLocale":"fr",
		"segments":[
			{"externalStringId":"`+keyID+`","sourceText":"Close"},
			{"externalStringId":"elsewhere","sourceText":"Close"}
		]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Matches []editorCatTmBestMatch `json:"matches"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	// The string's own unit is in context (101); a string with no known context gets 100.
	require.Equal(t, []editorCatTmBestMatch{
		{ExternalStringID: keyID, MatchPercent: 101},
		{ExternalStringID: "elsewhere", MatchPercent: 100},
	}, body.Matches)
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
