package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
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
