package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestEditorCatOfflineSize(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	read := func(query string) (files []editorCatOfflineFile) {
		t.Helper()
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/offline-size?"+query), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Files []editorCatOfflineFile `json:"files"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body.Files
	}
	fileA := mustEditorCatSourceFile(t, scope, "a.json")
	fileB := mustEditorCatSourceFile(t, scope, "b.json")
	first := mustEditorCatKey(t, scope, fileA, "k1", "Hello")
	dropped := mustEditorCatKey(t, scope, fileA, "k2", "Gone")
	mustEditorCatKey(t, scope, fileB, "k", "Bye")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden=true, hidden_by_sync_at=now() where id=$1`, dropped)
	require.NoError(t, err)

	sourceOnly := int64(2*offlineKeyOverheadBytes + len("k1Hellok2Gone"))
	require.Equal(t, []editorCatOfflineFile{{fileA, "a.json", "main", 1, sourceOnly}}, read("sourcePath=a.json&targetLocale=fr"))

	mustEditorCatTranslation(t, scope, first, "fr", "Été", "draft")
	mustEditorCatComment(t, scope, first, "fr", "comment", "", "Why?")
	french := sourceOnly + offlineTranslationOverheadBytes + int64(len("Été")) + offlineCommentOverheadBytes + int64(len("Why?"))
	all := read("sourcePath=*&targetLocale=fr")
	require.Len(t, all, 2)
	require.Equal(t, editorCatOfflineFile{fileA, "a.json", "main", 1, french}, all[0])
	require.Equal(t, "b.json", all[1].SourcePath)
	require.Equal(t, sourceOnly, read("sourcePath=a.json&targetLocale=de")[0].EstimatedBytes, "another language's rows do not count")
	require.Empty(t, read("sourcePath=*&targetLocale=fr&branch=release"))

	empty := editorCatOfflineFile{mustEditorCatSourceFile(t, scope, "c.json"), "c.json", "main", 0, 0}
	require.Equal(t, []editorCatOfflineFile{empty}, read("sourcePath=c.json&targetLocale=fr"))
	require.Contains(t, read("sourcePath=*&targetLocale=fr"), empty)

	for _, query := range []string{"sourcePath=a.json", "targetLocale=fr", "sourcePath=none.json&targetLocale=fr"} {
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/offline-size?"+query), "")
		require.Equal(t, http.StatusBadRequest, rec.Code, query)
	}
}
