package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestSeesMemoryProvenance(t *testing.T) {
	for _, test := range []struct {
		visibility      string
		manages, vendor bool
		want            bool
	}{
		{"everyone", false, true, true},
		{"workspace", false, false, true},
		{"workspace", false, true, false},
		{"workspace", true, true, false},
		{"managers", true, false, true},
		{"managers", false, false, false},
		{"managers", true, true, false},
		{"something new", false, false, false},
	} {
		require.Equal(t, test.want, seesMemoryProvenance(test.visibility, test.manages, test.vendor), "%+v", test)
	}
}

// mustNamedMemoryEntry is an entry with a person and a project behind it, in a memory that no
// project uses.
func mustNamedMemoryEntry(t *testing.T, scope *testenv.Scope) (memoryID, entryID string) {
	t.Helper()
	memoryID = scope.MustMemory(t, "", "Product")
	entryID = mustMemoryEntry(t, scope, memoryID, "en", "fr", "Save your changes", "Enregistrez vos modifications")
	_, err := scope.Pool.Exec(t.Context(), `update users set first_name='Ada', last_name='Lovelace' where id=$1`, scope.UserID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update memory_entries set created_by_user_id=$2, modified_by_user_id=$2, reviewed_by_user_id=$2,
		reviewed_at=now(), metadata=$3::jsonb where id=$1`, entryID, scope.UserID,
		`{"projectId":"`+scope.ProjectID+`","sourcePath":"launch/en.json","externalCreatedBy":"grace","externalProject":"Secret launch","segmentKey":"save"}`)
	require.NoError(t, err)
	return memoryID, entryID
}

func TestMemoryPagesHidePeopleAndProjectsFromNonManagers(t *testing.T) {
	secrets := func(scope *testenv.Scope) []string {
		return []string{"Ada", scope.UserID, scope.ProjectID, "launch/en.json", "grace", "Secret launch"}
	}
	for _, test := range []struct {
		role, visibility string
		shown            bool
	}{
		{"translator", "workspace", true},
		{"translator", "managers", false},
		{"reviewer", "managers", false},
		{"localization_manager", "managers", true},
	} {
		t.Run(test.role+" "+test.visibility, func(t *testing.T) {
			api, scope := memoryTestAPI(t, test.role)
			scope.ProjectID = scope.MustProject(t, "project_"+scope.UserID[:8], "App")
			memoryID, entryID := mustNamedMemoryEntry(t, scope)
			mustMemorySettings(t, scope, memoryID, `created_by_user_id='`+scope.UserID+`', provenance_visibility='`+test.visibility+`'`)
			base := scope.OrgPath("/translation-memories/" + memoryID + "/entries")
			var list struct {
				MemoryEntries []json.RawMessage `json:"memoryEntries"`
			}
			rec := memoryRequest(api, scope, http.MethodGet, base, "")
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &list))
			require.Len(t, list.MemoryEntries, 1)
			detail := memoryRequest(api, scope, http.MethodGet, base+"/"+entryID, "")
			require.Equal(t, http.StatusOK, detail.Code, detail.Body.String())
			for _, body := range []string{string(list.MemoryEntries[0]), detail.Body.String()} {
				require.Contains(t, body, "Enregistrez vos modifications")
				require.Contains(t, body, `"segmentKey"`)
				for _, secret := range secrets(scope)[1:] {
					if test.shown {
						require.Contains(t, body, secret)
					} else {
						require.NotContains(t, body, secret)
					}
				}
			}
			require.Equal(t, test.shown, strings.Contains(detail.Body.String(), "Ada Lovelace"))

			// A search finds what the reader may see, and a name only when they may see names.
			for search, found := range map[string]bool{
				"grace": test.shown, "Secret": test.shown, "grace vos": test.shown, "launch/en.json": test.shown,
				"modifications": true, "save changes": true,
			} {
				var page struct {
					MemoryEntries []json.RawMessage `json:"memoryEntries"`
					Total         int               `json:"total"`
				}
				rec := memoryRequest(api, scope, http.MethodGet, base+"?search="+url.QueryEscape(search), "")
				require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
				require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &page))
				require.Equal(t, found, len(page.MemoryEntries) == 1, search)
				require.Equal(t, found, page.Total == 1, search)
			}

			filtered := memoryRequest(api, scope, http.MethodGet, base+"?createdByUserId="+scope.UserID, "")
			if test.shown {
				require.Equal(t, http.StatusOK, filtered.Code, filtered.Body.String())
			} else {
				require.Equal(t, http.StatusForbidden, filtered.Code, "the filter must not tell who made an entry")
			}
		})
	}
}

func TestMemoryExportLeavesOutHiddenPeopleAndProjects(t *testing.T) {
	export := func(t *testing.T, role, query string) map[string]any {
		t.Helper()
		api, scope := memoryTestAPI(t, role)
		api.interchange = &recordingMemoryInterchangePublisher{}
		memoryID := scope.MustMemory(t, "", "Product")
		mustMemorySettings(t, scope, memoryID, `created_by_user_id='`+scope.UserID+`', provenance_visibility='managers'`)
		rec := memoryRequest(api, scope, http.MethodPost, scope.OrgPath("/translation-memories/"+memoryID+"/entries/export?"+query), "")
		require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
		var raw []byte
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select options from memory_import_attempts where memory_id=$1`, memoryID).Scan(&raw))
		var options map[string]any
		require.NoError(t, json.Unmarshal(raw, &options))
		return options
	}
	require.Equal(t, "keys", export(t, "member", "format=csv&metadata=keys,project,author")["metadata"])
	require.Equal(t, "none", export(t, "member", "format=xlsx&metadata=project,author")["metadata"])
	require.Equal(t, "keys,context,dates", export(t, "member", "format=tmx")["metadata"], "TMX names people unless told otherwise")
	require.Empty(t, export(t, "member", "format=csv")["metadata"], "the plain CSV names nobody and keeps its columns")
	require.Equal(t, "project,author", export(t, "admin", "format=csv&metadata=project,author")["metadata"])

	api, scope := memoryTestAPI(t, "member")
	memoryID := scope.MustMemory(t, "", "Product")
	entryID := mustMemoryEntry(t, scope, memoryID, "en", "fr", "Save", "Enregistrer")
	_, err := scope.Pool.Exec(t.Context(), `update memory_entries set metadata='{"externalCreatedBy":"grace"}' where id=$1`, entryID)
	require.NoError(t, err)
	path := scope.OrgPath("/translation-memories/" + memoryID + "/entries/export?format=tmx")
	require.Contains(t, memoryRequest(api, scope, http.MethodGet, path, "").Body.String(), "grace")
	mustMemorySettings(t, scope, memoryID, `provenance_visibility='managers'`)
	hidden := memoryRequest(api, scope, http.MethodGet, path, "").Body.String()
	require.Contains(t, hidden, "Enregistrer")
	require.NotContains(t, hidden, "grace")
}

func TestMemoryExportHistoryHidesTheCreatorFilter(t *testing.T) {
	api, scope := memoryTestAPI(t, "member")
	api.interchange = &recordingMemoryInterchangePublisher{}
	memoryID := scope.MustMemory(t, "", "Product")
	base := scope.OrgPath("/translation-memories/" + memoryID)
	const creator = "11111111-2222-4333-8444-555555555555"
	created := memoryRequest(api, scope, http.MethodPost, base+"/entries/export/selection?format=csv", `{"filters":{"search":"pay","createdByUserId":"`+creator+`"}}`)
	require.Equal(t, http.StatusAccepted, created.Code, created.Body.String())
	var attemptID string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select id from memory_import_attempts where memory_id=$1`, memoryID).Scan(&attemptID))

	paths := []string{base + "/import-attempts", base + "/import-attempts/" + attemptID, base + "/import-attempts/" + attemptID + "/report"}
	for _, path := range paths {
		require.Contains(t, memoryRequest(api, scope, http.MethodGet, path, "").Body.String(), creator, path)
	}
	mustMemorySettings(t, scope, memoryID, `provenance_visibility='managers'`)
	for _, path := range paths {
		rec := memoryRequest(api, scope, http.MethodGet, path, "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "pay", path)
		require.NotContains(t, rec.Body.String(), creator, path)
	}

	// The worker is told to keep the names out of the search. The person can't say otherwise.
	hidden := memoryRequest(api, scope, http.MethodPost, base+"/entries/export/selection?format=csv&hideProvenance=false", `{"filters":{"search":"grace"}}`)
	require.Equal(t, http.StatusAccepted, hidden.Code, hidden.Body.String())
	var saved bool
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select options->'hideProvenance'='true'::jsonb from memory_import_attempts where memory_id=$1 and id<>$2`, memoryID, attemptID).Scan(&saved))
	require.True(t, saved)
}

func TestMemoryExportDownloadNamingPeopleIsRefusedWhenHidden(t *testing.T) {
	require.True(t, memoryExportNamesProvenance("tmx", ""))
	require.False(t, memoryExportNamesProvenance("csv", ""))
	require.True(t, memoryExportNamesProvenance("csv", "keys, Author"))
	require.False(t, memoryExportNamesProvenance("tmx", "none"))
}

func TestEditorLookupHidesWhoChangedAnEntry(t *testing.T) {
	for role, shown := range map[string]map[string]bool{
		"translator": {"workspace": true, "managers": false},
		"admin":      {"managers": true},
	} {
		for visibility, want := range shown {
			api, scope := editorCatTestAPI(t, role)
			memoryID, _ := mustNamedMemoryEntry(t, scope)
			mustAttachMemory(t, scope, scope.ProjectID, memoryID)
			mustMemorySettings(t, scope, memoryID, `provenance_visibility='`+visibility+`'`)
			_, entries := searchEditorCatTm(t, api, scope, `{"sourceLocale":"en","targetLocale":"fr","query":"changes"}`)
			require.Len(t, entries, 1)
			require.Equal(t, want, entries[0].ModifiedByName != nil, "%s %s", role, visibility)
			require.NotEmpty(t, entries[0].UpdatedAt)
		}
	}
}
