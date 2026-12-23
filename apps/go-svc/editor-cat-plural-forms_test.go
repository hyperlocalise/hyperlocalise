package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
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

func TestEditorCatQueueNamesEachStringsSyncScope(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	files := map[string]string{}
	for _, path := range []string{"a.json", "b.json"} {
		files[path] = mustEditorCatSourceFile(t, scope, path)
		mustEditorCatKey(t, scope, files[path], "title", "Title")
	}
	for _, sourcePath := range []string{"a.json", "*"} {
		query := url.Values{"sourcePath": {sourcePath}, "targetLocale": {"fr"}}
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?"+query.Encode()), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.NotEmpty(t, body.ContentEditorQueue.Segments)
		for _, segment := range body.ContentEditorQueue.Segments {
			path := sourcePath
			if segment.SourcePath != nil {
				path = *segment.SourcePath
			}
			require.NotNil(t, segment.SourceFileID)
			require.Equal(t, files[path], *segment.SourceFileID)
		}
	}
}

func TestEditorCatQueueNamesAWholeFilesSyncScope(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	for _, path := range []string{"hero.png", "deck.pptx", "guide.adoc"} {
		fileID := mustEditorCatSourceFile(t, scope, path)
		query := url.Values{"sourcePath": {path}, "targetLocale": {"fr"}}
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?"+query.Encode()), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Len(t, body.ContentEditorQueue.Segments, 1, path)
		require.NotNil(t, body.ContentEditorQueue.Segments[0].SourceFileID, path)
		require.Equal(t, fileID, *body.ContentEditorQueue.Segments[0].SourceFileID)
	}
}

func TestEditorCatQueueListsPluralFormsOfOtherLocalesOnOther(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	sourcePath := "res/values/strings.xml"
	fileID := mustEditorCatSourceFile(t, scope, sourcePath)
	one := mustEditorCatKey(t, scope, fileID, "files.one", "%d file")
	other := mustEditorCatKey(t, scope, fileID, "files.other", "%d files")
	few := mustEditorCatKey(t, scope, fileID, "files.few", "%d files")
	many := mustEditorCatKey(t, scope, fileID, "files.many", "%d files")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set type='plural', plural_category=split_part(key, '.', 2) where id = any($1)`, []string{one, other, few, many})
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update project_translation_keys set plural_target_only=true where id = any($1)`, []string{few, many})
	require.NoError(t, err)

	formsOnOther := func(locale string) []editorCatPluralFormRef {
		query := url.Values{"sourcePath": {sourcePath}, "targetLocale": {locale}}
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?"+query.Encode()), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		var forms []editorCatPluralFormRef
		for _, segment := range body.ContentEditorQueue.Segments {
			if segment.Key != "files.other" {
				require.Empty(t, segment.OtherLocalePluralForms, segment.Key)
				continue
			}
			forms = segment.OtherLocalePluralForms
		}
		return forms
	}
	// German leaves Polish few and many out of its queue, so its `other` form names them.
	require.Equal(t, []editorCatPluralFormRef{
		{ExternalStringID: few, Key: "files.few", PluralCategory: "few"},
		{ExternalStringID: many, Key: "files.many", PluralCategory: "many"},
	}, formsOnOther("de-DE"))
	// Polish has them in its queue already.
	require.Empty(t, formsOnOther("pl-PL"))
}

func TestEditorCatPluralBase(t *testing.T) {
	category := func(value string) *string { return &value }
	require.Equal(t, "files", *editorCatPluralBase("files.one", category("one")))
	require.Equal(t, "a.b.files", *editorCatPluralBase("a.b.files.few", category("few")))
	require.Nil(t, editorCatPluralBase("files.one", nil))
	require.Nil(t, editorCatPluralBase("files_one", category("one")))
	require.Nil(t, editorCatPluralBase(".one", category("one")))
}

func TestEditorCatRefusesToApprovePluralMissingForms(t *testing.T) {
	api, scope := editorCatTestAPI(t, "reviewer")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "items", "{count, plural, one {# item} other {# items}}")
	path := editorCatPathFor(scope, "/files/detail/cat/translations")
	save := func(text string, approve bool) *httptest.ResponseRecorder {
		body, err := json.Marshal(map[string]any{
			"sourcePath": "a.json", "targetLocale": "pl-PL", "externalStringId": keyID, "text": text, "approve": approve,
		})
		require.NoError(t, err)
		return editorCatRequestScope(api, scope, http.MethodPost, path, string(body))
	}
	// `few` was left empty in the form fields, so the saved ICU has no `few`.
	partial := "{count, plural, one {# element} many {# elementów} other {# elementu}}"

	rec := save(partial, true)
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "cat_plural_form_missing")
	require.Contains(t, rec.Body.String(), `\"few\"`)

	// A draft may still lack forms.
	rec = save(partial, false)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	// Approving the saved draft by status is refused the same way.
	rec = editorCatRequestScope(api, scope, http.MethodPatch, editorCatPathFor(scope, "/files/detail/cat/translations/status"),
		`{"sourcePath":"a.json","targetLocale":"pl-PL","externalStringId":"`+keyID+`","status":"approved"}`)
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "cat_plural_form_missing")

	rec = save("{count, plural, one {# element} few {# elementy} many {# elementów} other {# elementu}}", true)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}

func TestEditorCatApprovesEnglishPluralWithExactOne(t *testing.T) {
	api, scope := editorCatTestAPI(t, "reviewer")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "items", "{count, plural, one {# item} other {# items}}")
	body, err := json.Marshal(map[string]any{
		"sourcePath": "a.json", "targetLocale": "en-GB", "externalStringId": keyID,
		"text": "{count, plural, =1 {one item} other {# items}}", "approve": true,
	})
	require.NoError(t, err)
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), string(body))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}

func TestEditorCatRefusesToApprovePluralWithBlankForm(t *testing.T) {
	api, scope := editorCatTestAPI(t, "reviewer")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "items", "{count, plural, one {# item} other {# items}}")
	path := editorCatPathFor(scope, "/files/detail/cat/translations")
	save := func(text string, approve bool) *httptest.ResponseRecorder {
		body, err := json.Marshal(map[string]any{
			"sourcePath": "a.json", "targetLocale": "de-DE", "externalStringId": keyID, "text": text, "approve": approve,
		})
		require.NoError(t, err)
		return editorCatRequestScope(api, scope, http.MethodPost, path, string(body))
	}
	// `other` left blank in the form fields: every category is there, but `other` shows nothing.
	blank := "{count, plural, one {Ein Element} other {}}"

	rec := save(blank, true)
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "cat_plural_form_missing")
	require.Contains(t, rec.Body.String(), `\"other\"`)

	rec = save(blank, false)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	rec = editorCatRequestScope(api, scope, http.MethodPatch, editorCatPathFor(scope, "/files/detail/cat/translations/status"),
		`{"sourcePath":"a.json","targetLocale":"de-DE","externalStringId":"`+keyID+`","status":"approved"}`)
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "cat_plural_form_missing")

	rec = save("{count, plural, one {Ein Element} other {# Elemente}}", true)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}
