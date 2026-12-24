package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

func projectFileHiddenRequest(api *projectAPI, scope *testenv.Scope, body string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: scope.WorkOSUserID}})
	req := httptest.NewRequest(
		http.MethodPut,
		scope.OrgPath("/projects/"+scope.ProjectID+"/files/hidden"),
		strings.NewReader(body),
	)
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

// mustListedProjectFile makes a native file the file list shows: a path with one stored version.
func mustListedProjectFile(t *testing.T, scope *testenv.Scope, sourcePath string) string {
	t.Helper()
	storedFileID := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into stored_files (
            id, organization_id, project_id, role, source_kind,
            storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256
        ) values ($1, $2, $3, 'source', 'repository_file', 'test', $1, $1, $4, 'application/json', 2, 'deadbeef')`,
		storedFileID, scope.OrganizationID, scope.ProjectID, sourcePath)
	require.NoError(t, err)
	fileID := mustEditorCatSourceFile(t, scope, sourcePath)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into repository_source_file_versions (repository_source_file_id, organization_id, project_id, source_path, stored_file_id)
        values ($1, $2, $3, $4, $5)`,
		fileID, scope.OrganizationID, scope.ProjectID, sourcePath, storedFileID)
	require.NoError(t, err)
	return fileID
}

type listedFileHidden struct {
	IsHidden     bool `json:"isHidden"`
	IsFileHidden bool `json:"isFileHidden"`
}

func listedFilesHidden(t *testing.T, api *projectAPI, scope *testenv.Scope) map[string]listedFileHidden {
	t.Helper()
	rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/files"))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Files []struct {
			SourcePath string `json:"sourcePath"`
			listedFileHidden
		} `json:"files"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	byPath := map[string]listedFileHidden{}
	for _, file := range body.Files {
		byPath[file.SourcePath] = file.listedFileHidden
	}
	return byPath
}

func TestSetFileHidden(t *testing.T) {
	t.Run("a manager hides a file for everyone and brings it back", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		fileID := mustListedProjectFile(t, scope, "docs/guide.json")
		key := mustEditorCatKey(t, scope, fileID, "title", "Title")
		mustListedProjectFile(t, scope, "home.json")

		rec := projectFileHiddenRequest(api, scope, `{"sourcePath":"./docs//guide.json","isHidden":true}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"file":{"sourcePath":"docs/guide.json","branch":"main","isFileHidden":true}}`, rec.Body.String())
		require.Equal(t, map[string]listedFileHidden{
			"docs/guide.json": {IsHidden: true, IsFileHidden: true},
			"home.json":       {},
		}, listedFilesHidden(t, api, scope))

		// The file's strings keep their own state.
		var keyHidden bool
		require.NoError(t, scope.Pool.QueryRow(t.Context(),
			`select is_hidden from project_translation_keys where id=$1`, key).Scan(&keyHidden))
		require.False(t, keyHidden)

		rec = projectFileHiddenRequest(api, scope, `{"sourcePath":"docs/guide.json","isHidden":false}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Equal(t, listedFileHidden{}, listedFilesHidden(t, api, scope)["docs/guide.json"])
	})

	t.Run("a file whose strings are all hidden stays hidden when the flag clears", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		fileID := mustListedProjectFile(t, scope, "legal.json")
		key := mustEditorCatKey(t, scope, fileID, "terms", "Terms")
		_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden=true where id=$1`, key)
		require.NoError(t, err)

		rec := projectFileHiddenRequest(api, scope, `{"sourcePath":"legal.json","isHidden":false}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Equal(t, listedFileHidden{IsHidden: true}, listedFilesHidden(t, api, scope)["legal.json"])
	})

	t.Run("only touches the branch named", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		mustListedProjectFile(t, scope, "home.json")
		mustEditorCatSourceFileOnBranch(t, scope, "home.json", "release")

		rec := projectFileHiddenRequest(api, scope, `{"sourcePath":"home.json","branch":"release","isHidden":true}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Equal(t, listedFileHidden{}, listedFilesHidden(t, api, scope)["home.json"])
	})

	t.Run("rejects a bad body and an unknown file", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		mustListedProjectFile(t, scope, "home.json")
		for _, body := range []string{
			`{"sourcePath":"home.json"}`,
			`{"sourcePath":"  ","isHidden":true}`,
			`{"sourcePath":"home.json","isHidden":"yes"}`,
		} {
			rec := projectFileHiddenRequest(api, scope, body)
			require.Equal(t, http.StatusBadRequest, rec.Code, body)
		}
		rec := projectFileHiddenRequest(api, scope, `{"sourcePath":"missing.json","isHidden":true}`)
		require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"file_not_found"`)
	})

	t.Run("is for managers and above", func(t *testing.T) {
		for _, tc := range []struct {
			role    string
			allowed bool
		}{
			{"admin", true},
			{"localization_manager", true},
			{"developer", false},
			{"reviewer", false},
			{"translator", false},
			{"member", false},
		} {
			t.Run(tc.role, func(t *testing.T) {
				scope := testenv.Seed(t, testenv.Options{Role: tc.role, WithProject: true})
				api := &projectAPI{pool: scope.Pool, membership: scope.Membership(tc.role)}
				mustListedProjectFile(t, scope, "home.json")
				rec := projectFileHiddenRequest(api, scope, `{"sourcePath":"home.json","isHidden":true}`)
				if tc.allowed {
					require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
					return
				}
				require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
				var hidden bool
				require.NoError(t, scope.Pool.QueryRow(t.Context(), `
                    select is_hidden from repository_source_files
                    where project_id=$1 and source_path='home.json'`, scope.ProjectID).Scan(&hidden))
				require.False(t, hidden)
			})
		}
	})
}

func mustHideFile(t *testing.T, scope *testenv.Scope, fileID string) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `update repository_source_files set is_hidden=true where id=$1`, fileID)
	require.NoError(t, err)
}

// Every part of the editor that works on all files leaves the same files out, or one of them would
// change strings the list does not show.
func TestAllFilesLeaveOutHiddenFiles(t *testing.T) {
	setup := func(t *testing.T) (*editorCatAPI, *testenv.Scope, map[string]string) {
		t.Helper()
		api, scope := editorCatTestAPI(t, "localization_manager")
		ids := map[string]string{}
		// The hidden file sorts first, so it also moves the position of what comes after it.
		for _, name := range []string{"a-hidden", "b", "c"} {
			fileID := mustEditorCatSourceFile(t, scope, name+".json")
			ids[name] = mustEditorCatKey(t, scope, fileID, "save", "Save")
			if name == "a-hidden" {
				mustHideFile(t, scope, fileID)
			}
		}
		return api, scope, ids
	}
	listed := func(t *testing.T, api *editorCatAPI, scope *testenv.Scope, query string) []string {
		t.Helper()
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?targetLocale=fr&"+query), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		ids := make([]string, 0, len(body.ContentEditorQueue.Segments))
		for _, segment := range body.ContentEditorQueue.Segments {
			ids = append(ids, segment.ExternalStringID)
		}
		if pagination := body.ContentEditorQueue.Pagination; pagination != nil {
			require.Equal(t, len(ids), pagination.TotalCount)
		}
		return ids
	}

	t.Run("the list, its total, search and filters", func(t *testing.T) {
		api, scope, ids := setup(t)
		want := []string{ids["b"], ids["c"]}
		for _, query := range []string{"", "&search=save", "&queueFilter=untranslated", "&queueFilter=not_hidden", "&queueSort=key_asc"} {
			require.ElementsMatch(t, want, listed(t, api, scope, "sourcePath=*"+query), query)
		}
	})

	t.Run("a hidden file that is opened, named or in a task still shows", func(t *testing.T) {
		api, scope, ids := setup(t)
		hidden := []string{ids["a-hidden"]}
		require.Equal(t, hidden, listed(t, api, scope, "sourcePath=a-hidden.json"))
		require.Equal(t, hidden, listed(t, api, scope, "sourcePath=*&sourcePaths=a-hidden.json"))
		job := editorCatGiveTask(t, scope, "fr")
		require.Equal(t, []string{ids["a-hidden"], ids["b"], ids["c"]},
			listed(t, api, scope, "sourcePath=*&queueAdvanced="+url.QueryEscape(`{"jobId":"`+job+`"}`)))
	})

	t.Run("a string hidden by hand in a hidden file shows when hidden strings are asked for", func(t *testing.T) {
		api, scope, ids := setup(t)
		_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden=true where id=$1`, ids["a-hidden"])
		require.NoError(t, err)
		require.Equal(t, []string{ids["a-hidden"]}, listed(t, api, scope, "sourcePath=*&queueFilter=hidden"))
	})

	t.Run("next untranslated", func(t *testing.T) {
		api, scope, ids := setup(t)
		require.Equal(t, &editorCatNextUntranslated{ids["b"], 0}, readNextUntranslated(t, api, scope, "sourcePath=*"))
	})

	t.Run("merged rows count and save the same copies", func(t *testing.T) {
		api, scope, ids := setup(t)
		queue := readGroupedCatQueue(t, api, scope, "sourcePath=*")
		require.Len(t, queue.Segments, 1)
		require.Equal(t, 2, *queue.Segments[0].OccurrenceCount)

		save := func(name, group string) []string {
			rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"),
				`{"sourcePath":"`+name+`.json","targetLocale":"fr","externalStringId":"`+ids[name]+`","text":"Enregistrer","group":{`+group+`}}`)
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			rows, err := scope.Pool.Query(t.Context(), `
				select f.source_path from project_translations t
				join project_translation_keys k on k.id = t.translation_key_id
				join repository_source_files f on f.id = k.repository_source_file_id
				where t.project_id=$1 order by f.source_path`, scope.ProjectID)
			require.NoError(t, err)
			paths, err := pgx.CollectRows(rows, pgx.RowTo[string])
			require.NoError(t, err)
			_, err = scope.Pool.Exec(t.Context(), `delete from project_translations where project_id=$1`, scope.ProjectID)
			require.NoError(t, err)
			return paths
		}
		require.Equal(t, []string{"b.json", "c.json"}, save("b", `"sourcePath":"*"`))
		require.Equal(t, []string{"a-hidden.json", "b.json"},
			save("b", `"sourcePath":"*","sourcePaths":["a-hidden.json","b.json"]`), "files that are named")
		require.Equal(t, []string{"a-hidden.json", "b.json", "c.json"},
			save("a-hidden", `"sourcePath":"*"`), "a task's string in the hidden file")
	})

	t.Run("find and replace", func(t *testing.T) {
		api, scope, ids := setup(t)
		for _, id := range ids {
			mustEditorCatTranslation(t, scope, id, "fr", "Garder", "draft")
		}
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/replace"),
			`{"sourcePath":"*","targetLocale":"fr","find":"Garder","replace":"Enregistrer","externalStringIds":["`+
				ids["a-hidden"]+`","`+ids["b"]+`","`+ids["c"]+`"]}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var text string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select text from project_translations where translation_key_id=$1`, ids["a-hidden"]).Scan(&text))
		require.Equal(t, "Garder", text)
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select text from project_translations where translation_key_id=$1`, ids["b"]).Scan(&text))
		require.Equal(t, "Enregistrer", text)
	})
}
