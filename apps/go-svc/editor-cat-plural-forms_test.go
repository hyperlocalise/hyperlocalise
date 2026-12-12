package main

import (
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
