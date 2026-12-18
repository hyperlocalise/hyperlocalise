package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestEditorCatShowsTargetPluralFormsOnlyToLocalesThatUseThem(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	sourcePath := "res/values/strings.xml"
	fileID := mustEditorCatSourceFile(t, scope, sourcePath)
	mustEditorCatKey(t, scope, fileID, "files.one", "%d file")
	mustEditorCatKey(t, scope, fileID, "files.other", "%d files")
	few := mustEditorCatKey(t, scope, fileID, "files.few", "%d files")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set type='plural', plural_category='few', plural_target_only=true where id=$1`, few)
	require.NoError(t, err)

	require.Equal(t, []string{"files.few", "files.one", "files.other"}, editorCatSearchKeys(t, api, scope, sourcePath, "pl-PL", ""))
	require.Equal(t, []string{"files.one", "files.other"}, editorCatSearchKeys(t, api, scope, sourcePath, "de-DE", ""))
	require.Equal(t, []string{"files.few", "files.one", "files.other"}, editorCatSearchKeys(t, api, scope, sourcePath, "pl-PL", "files"))
	require.Equal(t, []string{"files.one", "files.other"}, editorCatSearchKeys(t, api, scope, sourcePath, "de-DE", "files"))

	mustEditorCatTranslation(t, scope, few, "pl-PL", "%d pliki", "approved")
	mustEditorCatTranslation(t, scope, few, "de-DE", "%d Dateien", "approved")
	values, _, err := api.loadEditorCatReadyTranslationValues(t.Context(), scope.OrganizationID, scope.ProjectID, fileID, "pl-PL")
	require.NoError(t, err)
	require.Equal(t, "%d pliki", values["files.few"])
	values, _, err = api.loadEditorCatReadyTranslationValues(t.Context(), scope.OrganizationID, scope.ProjectID, fileID, "de-DE")
	require.NoError(t, err)
	require.NotContains(t, values, "files.few")
}

func TestEditorCatQueueSendsPluralFormAndBase(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	sourcePath := "res/values/strings.xml"
	fileID := mustEditorCatSourceFile(t, scope, sourcePath)
	one := mustEditorCatKey(t, scope, fileID, "files.one", "%d file")
	other := mustEditorCatKey(t, scope, fileID, "files.other", "%d files")
	mustEditorCatKey(t, scope, fileID, "title", "Files")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set type='plural', plural_category=split_part(key, '.', 2) where id = any($1)`, []string{one, other})
	require.NoError(t, err)

	query := url.Values{"sourcePath": {sourcePath}, "targetLocale": {"pl-PL"}}
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?"+query.Encode()), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	forms := map[string][2]string{}
	for _, segment := range body.ContentEditorQueue.Segments {
		if segment.PluralCategory == nil {
			require.Nil(t, segment.PluralBase, segment.Key)
			continue
		}
		require.NotNil(t, segment.PluralBase, segment.Key)
		forms[segment.Key] = [2]string{*segment.PluralBase, *segment.PluralCategory}
	}
	require.Equal(t, map[string][2]string{"files.one": {"files", "one"}, "files.other": {"files", "other"}}, forms)
}

func TestEditorCatPluralBase(t *testing.T) {
	category := func(value string) *string { return &value }
	require.Equal(t, "files", *editorCatPluralBase("files.one", category("one")))
	require.Equal(t, "a.b.files", *editorCatPluralBase("a.b.files.few", category("few")))
	require.Nil(t, editorCatPluralBase("files.one", nil))
	require.Nil(t, editorCatPluralBase("files_one", category("one")))
	require.Nil(t, editorCatPluralBase(".one", category("one")))
}
