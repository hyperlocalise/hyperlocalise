package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestProjectFileSettings(t *testing.T) {
	setup := func(t *testing.T) (taskFixture, func(kind string) map[string]any, func(kind string, settings any) (int, map[string]any)) {
		f := newTaskFixture(t, "admin")
		path := f.scope.OrgPath("/projects/" + f.scope.ProjectID + "/files/settings")
		get := func(kind string) map[string]any {
			t.Helper()
			rec := projectRequest(f.jobs, f.scope, path+"?sourcePath="+url.QueryEscape(f.path)+"&kind="+kind)
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			var body struct {
				Settings map[string]any `json:"settings"`
			}
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			return body.Settings
		}
		save := func(kind string, settings any) (int, map[string]any) {
			t.Helper()
			rec := projectMutationRequest(f.jobs, f.scope, http.MethodPost, path,
				map[string]any{"sourcePath": f.path, "kind": kind, "settings": settings})
			var body map[string]any
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			return rec.Code, body
		}
		return f, get, save
	}
	noImport := map[string]any{
		"html": map[string]any{"excludedElements": []any{}, "excludedAttributes": []any{}, "metaNames": []any{}, "icuSubfilter": false},
		"json": map[string]any{
			"keyPaths": []any{}, "excludeKeyPaths": []any{}, "contextFields": []any{}, "characterLimitFields": []any{},
			"htmlSubfilter": false, "icuSubfilter": false,
		},
		"excel": map[string]any{"columns": map[string]any{}},
	}

	t.Run("saves import settings and reads the file again with them", func(t *testing.T) {
		calls := captureJobActions(t, nil)
		f, get, save := setup(t)
		require.Equal(t, noImport, get("import"), "a new file has none")

		status, saved := save("import", map[string]any{
			"html":   map[string]any{"excludedElements": []string{" footer "}},
			"json":   map[string]any{"keyPaths": []string{"*.content"}, "contextFields": []string{"note"}},
			"excel":  map[string]any{"firstLineContainsHeader": false, "columns": map[string]any{"source": 0, "targets": map[string]int{"fr": 3}}, "headersFooters": true, "skippedSheets": []string{"Notes ", "Old"}},
			"office": map[string]any{"altText": true},
		})
		require.Equal(t, http.StatusOK, status, saved)
		stored := get("import")
		require.Equal(t, saved["settings"], stored)
		require.Equal(t, []any{"footer"}, stored["html"].(map[string]any)["excludedElements"])
		require.Equal(t, []any{"*.content"}, stored["json"].(map[string]any)["keyPaths"])
		require.Equal(t, map[string]any{"firstLineContainsHeader": false, "columns": map[string]any{"source": 0.0, "targets": map[string]any{"fr": 3.0}}, "headersFooters": true, "skippedSheets": []any{"Notes ", "Old"}}, stored["excel"])
		require.Equal(t, map[string]any{"altText": true}, stored["office"])

		var state string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select ingest_state::text from repository_source_file_versions where id = $1`, f.versions[f.storedFileID]).Scan(&state))
		require.Equal(t, "pending", state)
		require.Len(t, calls.all(), 1)
		require.Equal(t, f.versions[f.storedFileID], jobActionPayload(t, calls.all()[0])["sourceFileVersionId"])
	})

	t.Run("refuses settings that do not fit, and keeps the saved ones", func(t *testing.T) {
		calls := captureJobActions(t, nil)
		_, get, save := setup(t)
		for _, settings := range []any{
			nil,
			[]string{},
			map[string]any{"html": map[string]any{"excludedElements": []string{"p > a"}}},
			map[string]any{"json": map[string]any{"keyPaths": []string{" "}}},
			map[string]any{"json": map[string]any{"contextFields": make([]string, 11)}},
			map[string]any{"excel": map[string]any{"columns": map[string]any{"source": 256}}},
			map[string]any{"excel": map[string]any{"columns": map[string]any{"targets": map[string]int{"not a locale": 1}}}},
			map[string]any{"excel": map[string]any{"skippedSheets": []string{""}}},
			map[string]any{"excel": map[string]any{"skippedSheets": make([]string, 1001)}},
		} {
			status, body := save("import", settings)
			require.Equal(t, http.StatusBadRequest, status, settings)
			require.Equal(t, "invalid_request_body", body["error"])
		}
		require.Equal(t, noImport, get("import"))
		require.Empty(t, calls.all())
	})

	t.Run("reads settings of an older shape as none", func(t *testing.T) {
		f, get, _ := setup(t)
		_, err := f.scope.Pool.Exec(t.Context(), `update repository_source_files set import_settings = '{"html":{"excludedElements":"footer"}}' where project_id = $1`, f.scope.ProjectID)
		require.NoError(t, err)
		require.Equal(t, noImport, get("import"))
	})

	t.Run("shows a file's own placeholder patterns before the project's", func(t *testing.T) {
		f, get, save := setup(t)
		_, err := f.scope.Pool.Exec(t.Context(), `update projects set placeholder_patterns = '["%\\w+%", " ", 7, "%\\w+%"]' where id = $1`, f.scope.ProjectID)
		require.NoError(t, err)
		require.Equal(t, map[string]any{
			"messageFormat": "auto", "placeholderPatterns": []any{`%\w+%`},
			"filePlaceholderPatterns": nil, "projectPlaceholderPatterns": []any{`%\w+%`},
		}, get("placeholder"))

		_, err = f.scope.Pool.Exec(t.Context(), `update repository_source_files set placeholder_patterns = '["<\\d+>"]' where project_id = $1 and source_path = $2`, f.scope.ProjectID, f.path)
		require.NoError(t, err)
		status, saved := save("placeholder", map[string]any{"messageFormat": "icu"})
		require.Equal(t, http.StatusOK, status, saved)
		require.Equal(t, map[string]any{
			"messageFormat": "icu", "placeholderPatterns": []any{`<\d+>`},
			"filePlaceholderPatterns": []any{`<\d+>`}, "projectPlaceholderPatterns": []any{`%\w+%`},
		}, get("placeholder"))
		status, _ = save("placeholder", map[string]any{"messageFormat": "printf"})
		require.Equal(t, http.StatusBadRequest, status)
	})

	t.Run("answers for a missing file and an unknown kind", func(t *testing.T) {
		f, _, _ := setup(t)
		base := f.scope.OrgPath("/projects/" + f.scope.ProjectID + "/files/settings")
		for _, kind := range []string{"import", "segmentation"} {
			requireJobError(t, projectRequest(f.jobs, f.scope, base+"?sourcePath=missing.json&kind="+kind), http.StatusNotFound, "source_file_not_found")
		}
		requireJobError(t, projectRequest(f.jobs, f.scope, base+"?sourcePath=missing.json&kind=other"), http.StatusBadRequest, "invalid_request_body")
	})
}

func TestFileSettingsReadTheirOwnBranch(t *testing.T) {
	api, scope := projectTestAPI(t)
	for branch, format := range map[string]string{"main": "icu", "feature": "i18next"} {
		_, err := scope.Pool.Exec(t.Context(), `
            insert into repository_source_files (organization_id, project_id, source_path, branch_name, message_format, import_settings)
            values ($1, $2, 'locales/en.json', $3, $4, jsonb_build_object('json', jsonb_build_object('keyPaths', jsonb_build_array($3::text))))`,
			scope.OrganizationID, scope.ProjectID, branch, format)
		require.NoError(t, err)
	}
	read := func(query string) string {
		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/files/settings?sourcePath=locales/en.json&"+query))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		return rec.Body.String()
	}
	require.Contains(t, read("kind=placeholder"), `"messageFormat":"icu"`)
	require.Contains(t, read("kind=placeholder&branch=feature"), `"messageFormat":"i18next"`)
	require.Contains(t, read("kind=import"), `"keyPaths":["main"]`)
	require.Contains(t, read("kind=import&branch=feature"), `"keyPaths":["feature"]`)
}
