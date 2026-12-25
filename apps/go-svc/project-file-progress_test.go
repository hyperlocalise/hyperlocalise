package main

import (
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestFileProgressHandler(t *testing.T) {
	t.Run("computes per-file progress for one locale", func(t *testing.T) {
		api, scope := projectTestAPI(t)

		homeID := mustEditorCatSourceFile(t, scope, "home.json")
		buy := mustEditorCatKey(t, scope, homeID, "cta.buy", "Buy now")
		cancel := mustEditorCatKey(t, scope, homeID, "cta.cancel", "Cancel")
		hidden := mustEditorCatKey(t, scope, homeID, "cta.hidden", "Secret words here")
		mustEditorCatKey(t, scope, homeID, "fence", ":::")
		_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden=true where id=$1`, hidden)
		require.NoError(t, err)
		mustEditorCatTranslation(t, scope, buy, "fr-FR", "Acheter maintenant", "approved")
		mustEditorCatTranslation(t, scope, cancel, "fr-FR", "Annuler", "needs_review")
		mustEditorCatTranslation(t, scope, cancel, "de-DE", "Abbrechen", "approved")

		numbersID := mustEditorCatSourceFile(t, scope, "numbers.json")
		mustEditorCatKey(t, scope, numbersID, "count", "{count}")

		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/file-progress?locale=fr-FR"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{
			"files": [
				{
					"sourcePath": "home.json",
					"translationProgress": 100,
					"approvalProgress": 66.67,
					"words": {"total": 3, "translated": 3, "approved": 2},
					"phrases": {"total": 2, "translated": 2, "approved": 1}
				},
				{
					"sourcePath": "numbers.json",
					"translationProgress": 0,
					"approvalProgress": 0,
					"words": {"total": 0, "translated": 0, "approved": 0},
					"phrases": {"total": 1, "translated": 0, "approved": 0}
				}
			]
		}`, rec.Body.String())
	})

	t.Run("counts one branch and leaves rejected translations untranslated", func(t *testing.T) {
		api, scope := projectTestAPI(t)

		mainFile := mustEditorCatSourceFile(t, scope, "home.json")
		mainBuy := mustEditorCatKey(t, scope, mainFile, "cta.buy", "Buy")
		mainCancel := mustEditorCatKey(t, scope, mainFile, "cta.cancel", "Cancel")
		mustEditorCatTranslation(t, scope, mainBuy, "fr-FR", "Acheter", "approved")
		mustEditorCatTranslation(t, scope, mainCancel, "fr-FR", "Annuler", "rejected")

		branchFile := mustEditorCatSourceFileOnBranch(t, scope, "home.json", "feature")
		branchBuy := mustEditorCatBranchKey(t, scope, branchFile, "feature", "cta.buy", "Buy")
		branchCancel := mustEditorCatBranchKey(t, scope, branchFile, "feature", "cta.cancel", "Cancel")
		mustEditorCatTranslation(t, scope, branchBuy, "fr-FR", "Acheter", "approved")
		mustEditorCatTranslation(t, scope, branchCancel, "fr-FR", "Annuler", "approved")

		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/file-progress?locale=fr-FR"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{
			"files": [
				{
					"sourcePath": "home.json",
					"translationProgress": 50,
					"approvalProgress": 50,
					"words": {"total": 2, "translated": 1, "approved": 1},
					"phrases": {"total": 2, "translated": 1, "approved": 1}
				}
			]
		}`, rec.Body.String())

		rec = projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/file-progress?locale=fr-FR&branch=feature"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{
			"files": [
				{
					"sourcePath": "home.json",
					"translationProgress": 100,
					"approvalProgress": 100,
					"words": {"total": 2, "translated": 2, "approved": 2},
					"phrases": {"total": 2, "translated": 2, "approved": 2}
				}
			]
		}`, rec.Body.String())
	})

	t.Run("adds up every target locale without a locale", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		setLocales := func(locales string) {
			_, err := scope.Pool.Exec(t.Context(), `update projects set target_locales=$2::jsonb where id=$1`, scope.ProjectID, locales)
			require.NoError(t, err)
		}
		setLocales(`["fr-FR","pl-PL","fr-FR"]`)

		homeID := mustEditorCatSourceFile(t, scope, "home.json")
		buy := mustEditorCatKey(t, scope, homeID, "cta.buy", "Buy now")
		cancel := mustEditorCatKey(t, scope, homeID, "cta.cancel", "Cancel")
		few := mustEditorCatKey(t, scope, homeID, "files.few", "Three more words")
		_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set plural_category='few', plural_target_only=true where id=$1`, few)
		require.NoError(t, err)
		mustEditorCatTranslation(t, scope, buy, "fr-FR", "Acheter maintenant", "approved")
		mustEditorCatTranslation(t, scope, buy, "pl-PL", "Kup teraz", "needs_review")
		mustEditorCatTranslation(t, scope, cancel, "fr-FR", "Annuler", "rejected")
		mustEditorCatTranslation(t, scope, few, "pl-PL", "Trzy kolejne słowa", "approved")
		// French has no such form, and the project no longer targets German.
		mustEditorCatTranslation(t, scope, few, "fr-FR", "Trois mots de plus", "approved")
		mustEditorCatTranslation(t, scope, cancel, "de-DE", "Abbrechen", "approved")

		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/file-progress"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{
			"files": [
				{
					"sourcePath": "home.json",
					"translationProgress": 77.78,
					"approvalProgress": 55.56,
					"words": {"total": 9, "translated": 7, "approved": 5},
					"phrases": {"total": 5, "translated": 3, "approved": 2},
					"source": {"words": 3, "phrases": 2}
				}
			]
		}`, rec.Body.String())

		setLocales(`[]`)
		rec = projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/file-progress"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"files": []}`, rec.Body.String())
	})

	t.Run("rejects a blank or long locale", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		for _, locale := range []string{"", strings.Repeat("a", maxFileProgressLocaleLength+1)} {
			rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/file-progress?locale="+locale))
			require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
		}
	})
}
