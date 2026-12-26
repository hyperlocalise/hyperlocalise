package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func uploadCommentImage(t *testing.T, api *editorCatAPI, scope *testenv.Scope, sourcePath, locale string) *httptest.ResponseRecorder {
	t.Helper()
	query := url.Values{"sourcePath": {sourcePath}, "targetLocale": {locale}}
	return editorCatMultipartScope(t, api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/comments/images?"+query.Encode()),
		nil, map[string][]byte{"file": mustVisualContextPNG(t, 1, 1)}, map[string]string{"file": "checkout.png"})
}

func mustUploadCommentImage(t *testing.T, api *editorCatAPI, scope *testenv.Scope, sourcePath, locale string) string {
	t.Helper()
	rec := uploadCommentImage(t, api, scope, sourcePath, locale)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var body struct {
		File struct {
			ID  string `json:"id"`
			URL string `json:"url"`
		} `json:"file"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "/api/orgs/"+scope.Slug+"/files/"+body.File.ID, body.File.URL)
	return body.File.ID
}

// mustStoreCommentImage stores a picture that someone else added to the comments of a file.
func mustStoreCommentImage(t *testing.T, api *editorCatAPI, scope *testenv.Scope, userID, sourcePath, locale string) string {
	t.Helper()
	fileID, _, err := api.insertOrgEditorStoredFile(t.Context(), editorCatActor{OrganizationID: scope.OrganizationID, UserID: userID},
		&scope.ProjectID, "checkout.png", mustVisualContextPNG(t, 1, 1), "image/png",
		map[string]any{"uploadSurface": commentImageSurface, "sourcePath": sourcePath, "targetLocale": locale})
	require.NoError(t, err)
	return fileID
}

func requireCommentImage(t *testing.T, api *editorCatAPI, scope *testenv.Scope, fileID string, readable bool, who string) {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodGet, orgEditorFilesPath(scope, fileID), "")
	if readable {
		require.Equal(t, http.StatusOK, rec.Code, who+": "+rec.Body.String())
		require.Equal(t, "image/png", rec.Header().Get("Content-Type"), who)
		return
	}
	require.Equal(t, http.StatusNotFound, rec.Code, who+": "+rec.Body.String())
}

func TestCommentImageOfATeamMember(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	mustEditorCatSourceFile(t, scope, "a.json")
	requireCommentImage(t, api, scope, mustUploadCommentImage(t, api, scope, "a.json", "fr"), true, "team")

	requireEditorCatError(t, uploadCommentImage(t, api, scope, "missing.json", "fr"), http.StatusBadRequest, "source_file_not_found")
	requireEditorCatError(t, uploadCommentImage(t, api, scope, "a.json", ""), http.StatusBadRequest, "invalid_project_payload")
	empty := editorCatMultipartScope(t, api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/comments/images?sourcePath=a.json&targetLocale=fr"), nil, nil, nil)
	requireEditorCatError(t, empty, http.StatusBadRequest, "file_required")
	gif := editorCatImageUploadWithType(t, api, scope, editorCatPathFor(scope, "/files/detail/cat/comments/images?sourcePath=a.json&targetLocale=fr"),
		"a.gif", "image/gif", []byte("GIF89a"))
	requireEditorCatError(t, gif, http.StatusUnsupportedMediaType, "unsupported_image_type")
}

func TestCommentImageNeedsTheRightToComment(t *testing.T) {
	api, scope := editorCatTestAPI(t, "member")
	api.objects = visualContextObjectRegistry(t)
	mustEditorCatSourceFile(t, scope, "a.json")
	requireEditorCatError(t, uploadCommentImage(t, api, scope, "a.json", "fr"), http.StatusForbidden, "forbidden")
	// They read the comments, so they see the picture.
	requireCommentImage(t, api, scope, mustStoreCommentImage(t, api, scope, scope.UserID, "a.json", "fr"), true, "member")
}

func TestCommentImageOfASharedProject(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	mustEditorCatSourceFile(t, scope, "a.json")
	french := mustStoreCommentImage(t, api, scope, scope.UserID, "a.json", "fr")
	german := mustStoreCommentImage(t, api, scope, scope.UserID, "a.json", "de")
	theirs := scope.MustTeam(t, "theirs", "Theirs", "")
	_, err := scope.Pool.Exec(t.Context(), `update projects set team_id=$2 where id=$1`, scope.ProjectID, theirs)
	require.NoError(t, err)
	// Outside the project, whoever added it.
	requireCommentImage(t, api, scope, french, false, "outside the project")
	requireEditorCatError(t, uploadCommentImage(t, api, scope, "a.json", "fr"), http.StatusNotFound, "project_not_found")

	_, err = scope.Pool.Exec(t.Context(), `
        insert into project_access_grants (organization_id, project_id, user_id, role, locales)
        values ($1, $2, $3, 'translator', '{fr}')`, scope.OrganizationID, scope.ProjectID, scope.UserID)
	require.NoError(t, err)
	requireCommentImage(t, api, scope, french, true, "French is shared")
	requireCommentImage(t, api, scope, german, false, "German is not shared")
	requireCommentImage(t, api, scope, mustUploadCommentImage(t, api, scope, "a.json", "fr"), true, "their own")
	requireEditorCatError(t, uploadCommentImage(t, api, scope, "a.json", "de"), http.StatusForbidden, "forbidden")
}

func TestCommentImageOfATask(t *testing.T) {
	for name, role := range map[string]string{"vendor": vendorRole, "member outside the team": "translator"} {
		t.Run(name, func(t *testing.T) {
			f := newTaskFixture(t, role)
			f.editor.objects = visualContextObjectRegistry(t)
			other := f.mustOtherMember(t)
			french := mustStoreCommentImage(t, f.editor, f.scope, other, f.path, "fr")
			requireCommentImage(t, f.editor, f.scope, french, false, "no task")

			task := f.mustTask(t, taskSeed{})
			requireCommentImage(t, f.editor, f.scope, french, true, "their task")
			requireCommentImage(t, f.editor, f.scope, mustUploadCommentImage(t, f.editor, f.scope, f.path, "fr"), true, "their own")
			requireCommentImage(t, f.editor, f.scope, mustStoreCommentImage(t, f.editor, f.scope, other, f.path, "de"), false, "another language")
			requireCommentImage(t, f.editor, f.scope, mustStoreCommentImage(t, f.editor, f.scope, other, f.otherPath, "fr"), false, "another file")
			requireEditorCatError(t, uploadCommentImage(t, f.editor, f.scope, f.path, "de"), http.StatusForbidden, "forbidden")
			requireEditorCatError(t, uploadCommentImage(t, f.editor, f.scope, f.otherPath, "fr"), http.StatusForbidden, "forbidden")

			_, err := f.scope.Pool.Exec(t.Context(), `update jobs set status='succeeded' where id=$1`, task)
			require.NoError(t, err)
			requireCommentImage(t, f.editor, f.scope, french, false, "their task is finished")
		})
	}
}

func TestCommentImageStaysInItsWorkspace(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	fileID := mustStoreCommentImage(t, api, scope, scope.UserID, "a.json", "fr")
	other, otherScope := editorCatTestAPI(t, "admin")
	other.objects = api.objects
	requireCommentImage(t, other, otherScope, fileID, false, "another workspace")
	requireCommentImage(t, api, scope, "file_"+uuid.NewString(), false, "missing")
}
