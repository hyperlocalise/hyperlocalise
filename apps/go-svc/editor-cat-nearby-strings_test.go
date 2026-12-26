package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type nearbyStringsResponse struct {
	Nearby  []editorCatNearbyString     `json:"nearby"`
	Strings []editorCatStringNeighbours `json:"strings"`
}

func loadNearbyStrings(t *testing.T, api *editorCatAPI, scope *testenv.Scope, sourcePath, locale string, ids ...string) nearbyStringsResponse {
	t.Helper()
	payload, err := json.Marshal(editorCatNearbyStringsBody{SourcePath: sourcePath, TargetLocale: locale, ExternalStringIDs: ids})
	require.NoError(t, err)
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/queue/nearby"), string(payload))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body nearbyStringsResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body
}

// around says which strings are before and after key, by key.
func (body nearbyStringsResponse) around(t *testing.T, id string) (before, after []string) {
	t.Helper()
	keys := map[string]string{}
	for _, nearby := range body.Nearby {
		keys[nearby.ExternalStringID] = nearby.Key
	}
	for _, neighbours := range body.Strings {
		if neighbours.ExternalStringID != id {
			continue
		}
		for _, neighbour := range neighbours.Before {
			before = append(before, keys[neighbour])
		}
		for _, neighbour := range neighbours.After {
			after = append(after, keys[neighbour])
		}
	}
	return before, after
}

// mustNearbyFile adds a file whose strings are in the order given, which is not the order of keys.
func mustNearbyFile(t *testing.T, scope *testenv.Scope, path string, keys ...string) map[string]string {
	t.Helper()
	file := mustEditorCatSourceFile(t, scope, path)
	ids := map[string]string{}
	for position, key := range keys {
		ids[key] = mustEditorCatKey(t, scope, file, key, "Text of "+key)
		_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set position=$2 where id=$1`, ids[key], position)
		require.NoError(t, err)
	}
	return ids
}

func TestEditorCatNearbyStringsFollowTheFile(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	ids := mustNearbyFile(t, scope, "locales/en.json", "f", "a", "e", "b", "d", "c")
	other := mustNearbyFile(t, scope, "locales/admin.json", "admin.one", "admin.two")
	mustEditorCatTranslation(t, scope, ids["a"], "fr-FR", "Texte de a", "approved")
	mustEditorCatTranslation(t, scope, ids["b"], "fr-FR", "Texte de b", "draft")
	mustEditorCatTranslation(t, scope, ids["d"], "de-DE", "Text von d", "approved")

	body := loadNearbyStrings(t, api, scope, "locales/en.json", "fr-FR", ids["e"], ids["f"], ids["c"], other["admin.one"], "not-a-string", uuid.NewString())
	before, after := body.around(t, ids["e"])
	require.Equal(t, []string{"f", "a"}, before)
	require.Equal(t, []string{"b", "d"}, after)
	before, after = body.around(t, ids["f"])
	require.Empty(t, before)
	require.Equal(t, []string{"a", "e"}, after)
	before, after = body.around(t, ids["c"])
	require.Equal(t, []string{"b", "d"}, before)
	require.Empty(t, after)
	require.Len(t, body.Strings, 3, "a string of another file is left out")

	// Each string is sent once, with its translation in the language asked for.
	byKey := map[string]editorCatNearbyString{}
	for _, nearby := range body.Nearby {
		require.NotContains(t, byKey, nearby.Key)
		byKey[nearby.Key] = nearby
	}
	require.Equal(t, editorCatNearbyString{ExternalStringID: ids["a"], Key: "a", SourceText: "Text of a", TargetText: "Texte de a", TargetStatus: "approved"}, byKey["a"])
	require.Equal(t, "translated", byKey["b"].TargetStatus)
	require.Equal(t, editorCatNearbyString{ExternalStringID: ids["d"], Key: "d", SourceText: "Text of d", TargetStatus: "untranslated"}, byKey["d"])

	// All files: the strings around a string are still those of its own file.
	body = loadNearbyStrings(t, api, scope, "*", "fr-FR", ids["c"], other["admin.one"])
	before, after = body.around(t, other["admin.one"])
	require.Empty(t, before)
	require.Equal(t, []string{"admin.two"}, after)
}

func TestEditorCatNearbyStringsWithoutAPosition(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	ids := mustNearbyFile(t, scope, "locales/en.json", "z", "y")
	var file string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select repository_source_file_id from project_translation_keys where id=$1`, ids["z"]).Scan(&file))
	// Strings of a format that reports no position come last, by key.
	for _, key := range []string{"c", "a", "b"} {
		ids[key] = mustEditorCatKey(t, scope, file, key, "Text of "+key)
	}
	body := loadNearbyStrings(t, api, scope, "locales/en.json", "fr-FR", ids["y"], ids["a"], ids["b"])
	for key, want := range map[string][2][]string{
		"y": {{"z"}, {"a", "b"}},
		"a": {{"z", "y"}, {"b", "c"}},
		"b": {{"y", "a"}, {"c"}},
	} {
		before, after := body.around(t, ids[key])
		require.Equal(t, want, [2][]string{before, after}, key)
	}
}

func TestEditorCatNearbyStringsLeaveOutWhatTheQueueDoes(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	ids := mustNearbyFile(t, scope, "locales/en.json", "far", "removed", "fence", "few", "hidden", "here")
	for _, sql := range []string{
		`update project_translation_keys set is_hidden=true, hidden_by_sync_at=now() where key='removed' and project_id=$1`,
		`update project_translation_keys set source_text=':::' where key='fence' and project_id=$1`,
		`update project_translation_keys set plural_target_only=true, plural_category='few' where key='few' and project_id=$1`,
		`update project_translation_keys set is_hidden=true where key='hidden' and project_id=$1`,
	} {
		_, err := scope.Pool.Exec(t.Context(), sql, scope.ProjectID)
		require.NoError(t, err)
	}
	// French has no "few". Polish does.
	body := loadNearbyStrings(t, api, scope, "locales/en.json", "fr-FR", ids["here"])
	before, _ := body.around(t, ids["here"])
	require.Equal(t, []string{"far", "hidden"}, before)
	for _, nearby := range body.Nearby {
		require.Equal(t, nearby.Key == "hidden", nearby.IsHidden, nearby.Key)
	}
	before, _ = loadNearbyStrings(t, api, scope, "locales/en.json", "pl-PL", ids["here"]).around(t, ids["here"])
	require.Equal(t, []string{"few", "hidden"}, before)
}

func TestEditorCatNearbyStringsRefusesABadRequest(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	ids := mustNearbyFile(t, scope, "locales/en.json", "only")
	path := editorCatPathFor(scope, "/files/detail/cat/queue/nearby")
	tooMany := `"` + strings.Repeat(ids["only"]+`","`, editorCatNearbyStringsMax) + ids["only"] + `"`
	for name, payload := range map[string]string{
		"no strings":       `{"sourcePath":"locales/en.json","targetLocale":"fr-FR","externalStringIds":[]}`,
		"no file":          `{"targetLocale":"fr-FR","externalStringIds":["` + ids["only"] + `"]}`,
		"no language":      `{"sourcePath":"locales/en.json","externalStringIds":["` + ids["only"] + `"]}`,
		"too many strings": `{"sourcePath":"locales/en.json","targetLocale":"fr-FR","externalStringIds":[` + tooMany + `]}`,
	} {
		rec := editorCatRequestScope(api, scope, http.MethodPost, path, payload)
		require.Equal(t, http.StatusBadRequest, rec.Code, name)
	}
	// The only string of a file has nothing around it: empty lists, not null.
	body := loadNearbyStrings(t, api, scope, "locales/en.json", "fr-FR", ids["only"])
	require.NotNil(t, body.Nearby)
	require.NotNil(t, body.Strings)
}

// Right after a large import the table has no statistics, and a plan that reads the whole file for
// each string would be slow. Each string must reach its neighbours through the index.
func TestEditorCatNearbyStringsReadFewRowsOfALargeFile(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	const size = 5_000
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_translation_keys (organization_id, project_id, repository_source_file_id, branch_name, key, source_text, normalized_source_text, position)
        select $1, $2, $3, 'main', 'key.' || n, 'Text ' || n, 'text ' || n, n from generate_series(1, $4::int) n`,
		scope.OrganizationID, scope.ProjectID, file, size)
	require.NoError(t, err)
	tx, err := api.beginQueueRead(t.Context())
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(t.Context()) }()
	_, err = tx.Exec(t.Context(), editorCatNearbyStringsPlanSQL)
	require.NoError(t, err)
	var ids []string
	require.NoError(t, tx.QueryRow(t.Context(), `
        select array_agg(id::text) from project_translation_keys where repository_source_file_id=$1 and position % 100 = 50`, file).Scan(&ids))
	require.Len(t, ids, size/100)
	var plan []struct {
		Plan nearbyPlanNode
	}
	require.NoError(t, tx.QueryRow(t.Context(), `explain (analyze, format json) `+editorCatNearbyStringsSQL,
		scope.OrganizationID, scope.ProjectID, ids, "fr-FR", "locales/en.json", "").Scan(&plan))
	// Finding the requested strings themselves may take one pass over the table.
	require.Less(t, plan[0].Plan.keyRowsRead(), float64(2*size), fmt.Sprintf("%+v", plan))
}

type nearbyPlanNode struct {
	Relation string           `json:"Relation Name"`
	Rows     float64          `json:"Actual Rows"`
	Removed  float64          `json:"Rows Removed by Filter"`
	Loops    float64          `json:"Actual Loops"`
	Plans    []nearbyPlanNode `json:"Plans"`
}

func (node nearbyPlanNode) keyRowsRead() float64 {
	read := 0.0
	if node.Relation == "project_translation_keys" {
		read = (node.Rows + node.Removed) * node.Loops
	}
	for _, child := range node.Plans {
		read += child.keyRowsRead()
	}
	return read
}
