package main

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestFileListLocaleReadiness(t *testing.T) {
	readinessByFile := func(t *testing.T, body []byte) map[string]map[string]string {
		t.Helper()
		var list struct {
			Files []struct {
				SourcePath      string            `json:"sourcePath"`
				ProjectName     string            `json:"projectName"`
				LocaleReadiness map[string]string `json:"localeReadiness"`
			} `json:"files"`
		}
		require.NoError(t, json.Unmarshal(body, &list))
		readiness := map[string]map[string]string{}
		for _, file := range list.Files {
			readiness[file.ProjectName+"/"+file.SourcePath] = file.LocaleReadiness
		}
		return readiness
	}

	t.Run("leaves out strings and translations that do not count", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		// A language listed twice counts once.
		_, err := scope.Pool.Exec(t.Context(), `
            update projects set target_locales = '["fr-FR", "de-DE", "fr-FR"]' where id = $1`, scope.ProjectID)
		require.NoError(t, err)
		fileID := mustRepositoryFileID(t, api, scope.OrganizationID, scope.ProjectID, "home.json")
		title := mustEditorCatKey(t, scope, fileID, "title", "Title")
		intro := mustEditorCatKey(t, scope, fileID, "intro", "Intro")
		hidden := mustEditorCatKey(t, scope, fileID, "hidden", "Hidden")
		_, err = scope.Pool.Exec(t.Context(), `
            update project_translation_keys set is_hidden = true where id = $1`, hidden)
		require.NoError(t, err)
		fence := mustEditorCatKey(t, scope, fileID, "fence", ":::callout")

		mustEditorCatTranslation(t, scope, title, "fr-FR", "Titre", "approved")
		mustEditorCatTranslation(t, scope, intro, "fr-FR", "Introduction", "approved")
		// Were the hidden string or the fence counted, German would have as many translations as strings.
		mustEditorCatTranslation(t, scope, title, "de-DE", "Titel", "approved")
		mustEditorCatTranslation(t, scope, intro, "de-DE", " \u00a0\n", "draft")
		mustEditorCatTranslation(t, scope, hidden, "de-DE", "Versteckt", "approved")
		mustEditorCatTranslation(t, scope, fence, "de-DE", ":::callout", "approved")

		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/files"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Equal(t, map[string]map[string]string{
			"/home.json": {"fr-FR": "ready", "de-DE": "in_progress"},
		}, readinessByFile(t, rec.Body.Bytes()))
	})

	t.Run("is left out on request and nothing else changes", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		_, err := scope.Pool.Exec(t.Context(), `
            update projects set target_locales = '["fr-FR"]' where id = $1`, scope.ProjectID)
		require.NoError(t, err)
		fileID := mustRepositoryFileID(t, api, scope.OrganizationID, scope.ProjectID, "home.json")
		title := mustEditorCatKey(t, scope, fileID, "title", "Title")
		mustEditorCatTranslation(t, scope, title, "fr-FR", "Titre", "approved")

		list := func(query string) map[string]any {
			t.Helper()
			rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/files"+query))
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			var body struct {
				Files []map[string]any `json:"files"`
			}
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			require.Len(t, body.Files, 1)
			return body.Files[0]
		}
		full, light := list(""), list("?readiness=false")
		require.Equal(t, map[string]any{"fr-FR": "ready"}, full["localeReadiness"])
		require.NotContains(t, light, "localeReadiness")
		delete(full, "localeReadiness")
		require.Equal(t, full, light)
	})

	t.Run("adds up plain strings and plural forms", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		_, err := scope.Pool.Exec(t.Context(), `
            update projects set target_locales = '["pl-PL", "ru-RU"]' where id = $1`, scope.ProjectID)
		require.NoError(t, err)
		fileID := mustRepositoryFileID(t, api, scope.OrganizationID, scope.ProjectID, "home.json")
		title := mustEditorCatKey(t, scope, fileID, "title", "Title")
		few := mustEditorCatKey(t, scope, fileID, "items_few", "Items")
		many := mustEditorCatKey(t, scope, fileID, "items_many", "Items")
		_, err = scope.Pool.Exec(t.Context(), `
            update project_translation_keys
            set plural_target_only = true, plural_category = case when id = $1 then 'few' else 'many' end
            where id in ($1, $2)`, few, many)
		require.NoError(t, err)
		for _, key := range []string{title, few, many} {
			mustEditorCatTranslation(t, scope, key, "pl-PL", "Tekst", "approved")
		}
		mustEditorCatTranslation(t, scope, title, "ru-RU", "Текст", "approved")
		mustEditorCatTranslation(t, scope, few, "ru-RU", "Текст", "approved")
		mustEditorCatTranslation(t, scope, many, "ru-RU", "Текст", "draft")

		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/files"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Equal(t, map[string]map[string]string{
			"/home.json": {"pl-PL": "ready", "ru-RU": "needs_review"},
		}, readinessByFile(t, rec.Body.Bytes()))
	})

	t.Run("counts each project's file in that project's languages", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		for _, project := range []struct{ name, locales, translated string }{
			{"Alpha", `["fr-FR", "de-DE"]`, "fr-FR"},
			{"Beta", `["de-DE", "ja-JP"]`, "de-DE"},
		} {
			projectID := scope.MustProject(t, uniqueProjectID(project.name), project.name)
			_, err := scope.Pool.Exec(t.Context(), `
                update projects set target_locales = $2 where id = $1`, projectID, project.locales)
			require.NoError(t, err)
			fileID := mustRepositoryFileID(t, api, scope.OrganizationID, projectID, "home.json")
			key := mustEditorCatKey(t, scope, fileID, "title", "Title")
			mustEditorCatTranslation(t, scope, key, project.translated, "Title", "approved")
			// Neither project translates into Italian.
			mustEditorCatTranslation(t, scope, key, "it-IT", "Titolo", "approved")
		}

		rec := projectRequest(api, scope, scope.OrgPath("/workspace-files"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Equal(t, map[string]map[string]string{
			"Alpha/home.json": {"fr-FR": "ready", "de-DE": "missing"},
			"Beta/home.json":  {"de-DE": "ready", "ja-JP": "missing"},
		}, readinessByFile(t, rec.Body.Bytes()))
	})
}

// mustRepositoryFileID adds a source file with one uploaded version and returns the file's id.
func mustRepositoryFileID(t *testing.T, api *projectAPI, organizationID, projectID, sourcePath string) string {
	t.Helper()
	versionID := mustRepositoryFileVersion(t, api, organizationID, projectID, sourcePath, sourcePath, time.Now())
	var fileID string
	require.NoError(t, api.pool.QueryRow(t.Context(), `
        select repository_source_file_id from repository_source_file_versions where id = $1`, versionID).Scan(&fileID))
	return fileID
}
