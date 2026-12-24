package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func editorCatAlternativesPath(scope *testenv.Scope, keyID, suffix string) string {
	return editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/alternatives"+suffix+"?sourcePath=a.json&targetLocale=fr")
}

func editorCatAddAlternative(api *editorCatAPI, scope *testenv.Scope, keyID, text string) (int, editorCatAlternativeView, string) {
	body, _ := json.Marshal(map[string]string{"sourcePath": "a.json", "targetLocale": "fr", "text": text})
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatAlternativesPath(scope, keyID, ""), string(body))
	var response struct {
		Alternative editorCatAlternativeView `json:"alternative"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &response)
	return rec.Code, response.Alternative, rec.Body.String()
}

func editorCatAlternatives(t *testing.T, api *editorCatAPI, scope *testenv.Scope, keyID string) []editorCatAlternativeView {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatAlternativesPath(scope, keyID, ""), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var response struct {
		Alternatives []editorCatAlternativeView `json:"alternatives"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &response))
	return response.Alternatives
}

func TestEditorCatAlternativesAreKeptBesideTheTranslation(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	translationID := mustEditorCatTranslation(t, scope, keyID, "fr", "Salut", "draft")
	editorCatGiveTask(t, scope, "fr")

	require.Empty(t, editorCatAlternatives(t, api, scope, keyID))
	status, first, body := editorCatAddAlternative(api, scope, keyID, "Bonjour")
	require.Equal(t, http.StatusOK, status, body)
	require.Equal(t, "Bonjour", first.Text)
	require.Equal(t, "Ada Lovelace", first.Author.DisplayName)
	require.True(t, first.CanDelete)

	status, again, body := editorCatAddAlternative(api, scope, keyID, "Bonjour")
	require.Equal(t, http.StatusOK, status, body)
	require.Equal(t, first.ID, again.ID, "the same text is kept once")
	status, _, body = editorCatAddAlternative(api, scope, keyID, "Coucou ")
	require.Equal(t, http.StatusOK, status, body)

	kept := editorCatAlternatives(t, api, scope, keyID)
	require.Len(t, kept, 2)
	require.Equal(t, "Bonjour", kept[0].Text)
	require.Equal(t, "Coucou ", kept[1].Text, "the text is kept as typed")

	var text string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select text from project_translations where id=$1`, translationID).Scan(&text))
	require.Equal(t, "Salut", text, "the translation itself is untouched")

	rec := editorCatRequestScope(api, scope, http.MethodDelete, editorCatAlternativesPath(scope, keyID, "/"+first.ID), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Len(t, editorCatAlternatives(t, api, scope, keyID), 1)
	rec = editorCatRequestScope(api, scope, http.MethodDelete, editorCatAlternativesPath(scope, keyID, "/"+first.ID), "")
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
}

func TestEditorCatAlternativesRefusals(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")

	status, _, body := editorCatAddAlternative(api, scope, keyID, "Bonjour")
	require.Equal(t, http.StatusForbidden, status, body, "a translator writes only in their open tasks")
	editorCatGiveTask(t, scope, "fr")
	status, _, body = editorCatAddAlternative(api, scope, keyID, "  ")
	require.Equal(t, http.StatusBadRequest, status, body)

	for i := range editorCatMaxAlternatives {
		status, _, body = editorCatAddAlternative(api, scope, keyID, fmt.Sprintf("Bonjour %d", i))
		require.Equal(t, http.StatusOK, status, body)
	}
	status, _, body = editorCatAddAlternative(api, scope, keyID, "Un de trop")
	require.Equal(t, http.StatusConflict, status, body)
	require.Contains(t, body, "too_many_alternatives")
	status, _, body = editorCatAddAlternative(api, scope, keyID, "Bonjour 3")
	require.Equal(t, http.StatusOK, status, body, "one already kept is not one too many")

	// Someone else's: a translator may not delete it, a reviewer may.
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_alternatives set created_by_user_id=null where translation_key_id=$1`, keyID)
	require.NoError(t, err)
	kept := editorCatAlternatives(t, api, scope, keyID)
	require.False(t, kept[0].CanDelete)
	rec := editorCatRequestScope(api, scope, http.MethodDelete, editorCatAlternativesPath(scope, keyID, "/"+kept[0].ID), "")
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
	_, err = scope.Pool.Exec(t.Context(), `update organization_memberships set role='reviewer' where organization_id=$1 and user_id=$2`, scope.OrganizationID, scope.UserID)
	require.NoError(t, err)
	reviewer := &editorCatAPI{editorCatCore: api.editorCatCore, membership: scope.Membership("reviewer")}
	require.True(t, editorCatAlternatives(t, reviewer, scope, keyID)[0].CanDelete)
	rec = editorCatRequestScope(reviewer, scope, http.MethodDelete, editorCatAlternativesPath(scope, keyID, "/"+kept[0].ID), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	_, err = scope.Pool.Exec(t.Context(), `insert into project_cat_segment_locks(organization_id,project_id,target_locale,external_string_id,locked_by_user_id) values($1,$2,'fr',$3,$4)`, scope.OrganizationID, scope.ProjectID, keyID, scope.UserID)
	require.NoError(t, err)
	status, _, body = editorCatAddAlternative(api, scope, keyID, "Allô")
	require.Equal(t, http.StatusConflict, status, body)
	require.Contains(t, body, "cat_segment_locked")
}
