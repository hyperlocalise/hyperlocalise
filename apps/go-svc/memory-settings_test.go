package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/projectmemory"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func memorySettingsCall(t *testing.T, api *memoryAPI, scope *testenv.Scope, method, memoryID, body string, status int) (memorySettings, string) {
	t.Helper()
	rec := memoryRequest(api, scope, method, scope.OrgPath("/translation-memories/"+memoryID+"/settings"), body)
	require.Equal(t, status, rec.Code, rec.Body.String())
	var out struct {
		Settings memorySettings `json:"settings"`
		Error    string         `json:"error"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &out))
	return out.Settings, out.Error
}

func TestMemorySettingsStartAsBeforeAndKeepWhatIsLeftOut(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	memoryID := scope.MustMemory(t, "", "Product")
	entryID := mustMemoryEntry(t, scope, memoryID, "en", "fr", "Save", "Enregistrer")
	want := memorySettings{SuggestionMinScore: 50, AutoAddFromProjects: true, ProvenanceVisibility: "workspace", LocaleFallbacks: []memoryLocaleFallback{}}
	got, _ := memorySettingsCall(t, api, scope, "GET", memoryID, "", 200)
	require.Equal(t, want, got)

	got, _ = memorySettingsCall(t, api, scope, "PATCH", memoryID, `{"suggestionMinScore":75,"localeFallbacks":[{"locales":["fr_ca"],"fallbackLocale":"fr-FR","enabled":true}]}`, 200)
	want.SuggestionMinScore = 75
	want.LocaleFallbacks = []memoryLocaleFallback{{Locales: []string{"fr-CA"}, FallbackLocale: "fr-FR", Enabled: true}}
	require.Equal(t, want, got)
	memorySettingsCall(t, api, scope, "PATCH", memoryID, `{"draftPenalty":5,"autoAddFromProjects":false,"provenanceVisibility":"managers"}`, 200)
	want.DraftPenalty, want.AutoAddFromProjects, want.ProvenanceVisibility = 5, false, "managers"
	got, _ = memorySettingsCall(t, api, scope, "GET", memoryID, "", 200)
	require.Equal(t, want, got)

	var version int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select version from memory_entries where id=$1`, entryID).Scan(&version))
	require.Equal(t, 1, version, "no entry is touched")
}

func TestMemorySettingsRefuseBadValues(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	memoryID := scope.MustMemory(t, "", "Product")
	rule := func(locales, fallback string) string {
		return `{"locales":[` + locales + `],"fallbackLocale":"` + fallback + `","enabled":true}`
	}
	for body, code := range map[string]string{
		`{}`:                                "invalid_memory_payload",
		`{"suggestionMinScore":49}`:         "invalid_suggestion_min_score",
		`{"suggestionMinScore":101}`:        "invalid_suggestion_min_score",
		`{"draftPenalty":51}`:               "invalid_draft_penalty",
		`{"draftPenalty":-1}`:               "invalid_draft_penalty",
		`{"provenanceVisibility":"nobody"}`: "invalid_provenance_visibility",
		`{"localeFallbacks":[` + rule(`"fr-CA"`, "nope nope") + `]}`:                              "invalid_locale_fallback",
		`{"localeFallbacks":[` + rule(``, "fr-FR") + `]}`:                                         "invalid_locale_fallback",
		`{"localeFallbacks":[` + rule(`"fr-FR"`, "fr_fr") + `]}`:                                  "invalid_locale_fallback",
		`{"localeFallbacks":[` + rule(`"fr-CA"`, "fr-FR") + `,` + rule(`"fr-CA"`, "fr-BE") + `]}`: "duplicate_locale_fallback",
	} {
		_, got := memorySettingsCall(t, api, scope, "PATCH", memoryID, body, 400)
		require.Equal(t, code, got, body)
	}

	for _, role := range []string{"reviewer", "translator"} {
		api, scope := memoryTestAPI(t, role)
		memoryID := scope.MustMemory(t, "", "Product")
		_, code := memorySettingsCall(t, api, scope, "PATCH", memoryID, `{"draftPenalty":5}`, 403)
		require.Equal(t, "forbidden", code)
	}
}

func TestMemoryAutoAddOffStopsWhatProjectsAddByThemselves(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	projectID := scope.MustProject(t, "project_"+uuid.NewString()[:8], "App")
	working, master := scope.MustMemory(t, "", "Working"), scope.MustMemory(t, "", "Master")
	_, err := scope.Pool.Exec(t.Context(), `insert into project_memories (organization_id, project_id, memory_id, writable, master_promotion) values ($1,$2,$3,true,'none'), ($1,$2,$4,false,'auto')`,
		scope.OrganizationID, projectID, working, master)
	require.NoError(t, err)
	written := func() (ids []string) {
		workingIDs, err := projectmemory.WritableMemoryIDs(t.Context(), scope.Pool, scope.OrganizationID, projectID)
		require.NoError(t, err)
		masterIDs, err := projectmemory.MasterMemoryIDs(t.Context(), scope.Pool, scope.OrganizationID, projectID, true)
		require.NoError(t, err)
		return append(workingIDs, masterIDs...)
	}
	require.Equal(t, []string{working, master}, written())
	memorySettingsCall(t, api, scope, "PATCH", working, `{"autoAddFromProjects":false}`, 200)
	memorySettingsCall(t, api, scope, "PATCH", master, `{"autoAddFromProjects":false}`, 200)
	require.Empty(t, written())
	byHand, err := projectmemory.MasterMemoryIDs(t.Context(), scope.Pool, scope.OrganizationID, projectID, false)
	require.NoError(t, err)
	require.Equal(t, []string{master}, byHand, "a person can still promote")
}

// editorSuggestions are a string's match list and its best match in the grid.
func editorSuggestions(t *testing.T, api *editorCatAPI, scope *testenv.Scope, locale, text string) (list []editorCatMemoryMatch, best []editorCatTmBestMatch) {
	t.Helper()
	encode := func(field string, value any) string {
		payload, err := json.Marshal(map[string]any{"sourceLocale": "en", "targetLocale": locale, field: value})
		require.NoError(t, err)
		return string(payload)
	}
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/concordance"), encode("sourceText", text))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Concordance struct {
			Matches []editorCatMemoryMatch `json:"translationMemoryMatches"`
		} `json:"concordance"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/tm-best-matches"),
		encode("segments", []map[string]string{{"externalStringId": "one", "sourceText": text}}))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var grid struct {
		Matches []editorCatTmBestMatch `json:"matches"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &grid))
	return body.Concordance.Matches, grid.Matches
}

func mustMemorySettings(t *testing.T, scope *testenv.Scope, memoryID, set string) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `update memories set `+set+` where id=$1`, memoryID)
	require.NoError(t, err)
}

func mustPendingMemoryEntry(t *testing.T, scope *testenv.Scope, memoryID, target, text, translation string) {
	t.Helper()
	id := mustMemoryEntry(t, scope, memoryID, "en", target, text, translation)
	_, err := scope.Pool.Exec(t.Context(), `update memory_entries set review_status='pending' where id=$1`, id)
	require.NoError(t, err)
}

func TestEditorCatAppliesMemoryMinimumAndDraftPenalty(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Product")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	mustMemoryEntry(t, scope, memoryID, "en", "fr", "Delete this file", "Supprimer ce fichier")
	mustPendingMemoryEntry(t, scope, memoryID, "fr", "Delete this files", "Supprimer ces fichiers")

	list, best := editorSuggestions(t, api, scope, "fr", "Delete this files")
	require.Len(t, list, 2)
	require.Equal(t, 100, list[0].MatchPercent, "without a penalty the draft's own score leads")
	require.Equal(t, 94, best[0].MatchPercent)

	mustMemorySettings(t, scope, memoryID, `draft_penalty=10`)
	list, _ = editorSuggestions(t, api, scope, "fr", "Delete this files")
	require.Equal(t, []int{94, 90}, []int{list[0].MatchPercent, list[1].MatchPercent})
	require.Equal(t, []int{0, 10}, []int{list[0].MatchPenalty, list[1].MatchPenalty})

	mustMemorySettings(t, scope, memoryID, `suggestion_min_score=94`)
	list, best = editorSuggestions(t, api, scope, "fr", "Delete this files")
	require.Len(t, list, 1)
	require.Len(t, best, 1)
	mustMemorySettings(t, scope, memoryID, `suggestion_min_score=95`)
	list, best = editorSuggestions(t, api, scope, "fr", "Delete this files")
	require.Empty(t, list)
	require.Empty(t, best)
}
