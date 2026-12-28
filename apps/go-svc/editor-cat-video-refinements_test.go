package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

const germanVideoRefinements = `{"preserveSpeech":false,"voice":"Warm","background":"","elements":[
	{"id":"title","timestamp":2,"text":"Welcome","bounds":{"x":0.1,"y":0.1,"width":0.2,"height":0.1},"replacement":"Willkommen","keepOriginal":false,
	 "madeWith":{"text":"Welcome","replacement":"Hallo","keepOriginal":false}}]}`

func videoRefinementsPath(scope *testenv.Scope, fileID, locale string) string {
	return editorCatPathFor(scope, "/assets/"+url.PathEscape(fileID)+"/refinements?locale="+url.QueryEscape(locale))
}

func videoRefinementsBody(revision, refinements string) string {
	return `{"revision":` + revision + `,"refinements":` + refinements + `}`
}

func readVideoRefinementsReply(t *testing.T, rec *httptest.ResponseRecorder) (revision, refinements string) {
	t.Helper()
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var reply struct {
		Revision    json.RawMessage `json:"revision"`
		Refinements json.RawMessage `json:"refinements"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &reply))
	return string(reply.Revision), string(reply.Refinements)
}

func TestEditorCatVideoRefinements(t *testing.T) {
	setup := func(t *testing.T, role string) (*editorCatAPI, *testenv.Scope, string) {
		t.Helper()
		api, scope := editorCatTestAPI(t, role)
		return api, scope, mustEditorCatProjectAsset(t, api, scope, scope.ProjectID, "clip.mp4", "video/mp4", []byte("mp4"))
	}

	t.Run("starts empty and gives back what was saved", func(t *testing.T) {
		api, scope, fileID := setup(t, "translator")
		path := videoRefinementsPath(scope, fileID, "de")

		revision, refinements := readVideoRefinementsReply(t, editorCatRequestScope(api, scope, http.MethodGet, path, ""))
		require.Equal(t, "null", revision)
		require.JSONEq(t, `{"preserveSpeech":false,"voice":"","background":"","elements":[]}`, refinements)

		saved := editorCatRequestScope(api, scope, http.MethodPut, path, videoRefinementsBody("null", germanVideoRefinements))
		revision, refinements = readVideoRefinementsReply(t, saved)
		require.NotEqual(t, "null", revision)
		require.JSONEq(t, germanVideoRefinements, refinements)
		loaded := editorCatRequestScope(api, scope, http.MethodGet, path, "")
		require.JSONEq(t, saved.Body.String(), loaded.Body.String())

		// With the revision they got, people can save again.
		readVideoRefinementsReply(t, editorCatRequestScope(api, scope, http.MethodPut, path, videoRefinementsBody(revision, germanVideoRefinements)))
	})

	t.Run("gives another language the texts that were found, without their wording", func(t *testing.T) {
		api, scope, fileID := setup(t, "translator")
		german := videoRefinementsPath(scope, fileID, "de")
		french := videoRefinementsPath(scope, fileID, "fr")
		readVideoRefinementsReply(t, editorCatRequestScope(api, scope, http.MethodPut, german, videoRefinementsBody("null", germanVideoRefinements)))

		revision, refinements := readVideoRefinementsReply(t, editorCatRequestScope(api, scope, http.MethodGet, french, ""))
		require.Equal(t, "null", revision)
		require.JSONEq(t, `{"preserveSpeech":false,"voice":"","background":"","elements":[
			{"id":"title","timestamp":2,"text":"Welcome","bounds":{"x":0.1,"y":0.1,"width":0.2,"height":0.1},"replacement":"","keepOriginal":false}]}`, refinements)

		readVideoRefinementsReply(t, editorCatRequestScope(api, scope, http.MethodPut, french, videoRefinementsBody("null", refinements)))
		_, refinements = readVideoRefinementsReply(t, editorCatRequestScope(api, scope, http.MethodGet, german, ""))
		require.JSONEq(t, germanVideoRefinements, refinements)
	})

	t.Run("forgets what was saved for an earlier version of the video", func(t *testing.T) {
		api, scope, fileID := setup(t, "translator")
		path := videoRefinementsPath(scope, fileID, "de")
		readVideoRefinementsReply(t, editorCatRequestScope(api, scope, http.MethodPut, path, videoRefinementsBody("null", germanVideoRefinements)))
		_, err := scope.Pool.Exec(t.Context(), `update stored_files set sha256 = 'new-video' where id = $1`, fileID)
		require.NoError(t, err)

		revision, refinements := readVideoRefinementsReply(t, editorCatRequestScope(api, scope, http.MethodGet, path, ""))
		require.Equal(t, "null", revision)
		require.JSONEq(t, `{"preserveSpeech":false,"voice":"","background":"","elements":[]}`, refinements)
		readVideoRefinementsReply(t, editorCatRequestScope(api, scope, http.MethodPut, path, videoRefinementsBody("null", germanVideoRefinements)))
	})

	t.Run("refuses to save over someone else's changes", func(t *testing.T) {
		api, scope, fileID := setup(t, "translator")
		path := videoRefinementsPath(scope, fileID, "de")
		readVideoRefinementsReply(t, editorCatRequestScope(api, scope, http.MethodPut, path, videoRefinementsBody("null", germanVideoRefinements)))

		rec := editorCatRequestScope(api, scope, http.MethodPut, path, videoRefinementsBody("null", germanVideoRefinements))
		requireEditorCatError(t, rec, http.StatusConflict, "video_refinements_conflict")
	})

	t.Run("refuses people who may only view", func(t *testing.T) {
		api, scope, fileID := setup(t, "member")
		path := videoRefinementsPath(scope, fileID, "de")
		readVideoRefinementsReply(t, editorCatRequestScope(api, scope, http.MethodGet, path, ""))

		rec := editorCatRequestScope(api, scope, http.MethodPut, path, videoRefinementsBody("null", germanVideoRefinements))
		requireEditorCatError(t, rec, http.StatusForbidden, "forbidden")
	})

	t.Run("refuses other files and broken input", func(t *testing.T) {
		api, scope, fileID := setup(t, "translator")
		imageID := mustEditorCatProjectAsset(t, api, scope, scope.ProjectID, "hero.png", "image/png", []byte("png"))
		rec := editorCatRequestScope(api, scope, http.MethodGet, videoRefinementsPath(scope, imageID, "de"), "")
		requireEditorCatError(t, rec, http.StatusBadRequest, "unsupported_video_type")
		rec = editorCatRequestScope(api, scope, http.MethodGet, videoRefinementsPath(scope, fileID, ""), "")
		requireEditorCatError(t, rec, http.StatusBadRequest, "invalid_locale")

		text := `{"id":"title","timestamp":2,"text":"","replacement":"","keepOriginal":false}`
		for _, refinements := range []string{
			`null`,
			`{"preserveSpeech":false,"voice":"","background":""}`,
			`{"preserveSpeech":false,"voice":"","background":"","elements":[` + text + `,` + text + `]}`,
			`{"preserveSpeech":false,"voice":"","background":"","elements":[{"id":"a","timestamp":-1,"text":"","replacement":"","keepOriginal":false}]}`,
		} {
			rec = editorCatRequestScope(api, scope, http.MethodPut, videoRefinementsPath(scope, fileID, "de"), videoRefinementsBody("null", refinements))
			requireEditorCatError(t, rec, http.StatusBadRequest, "invalid_video_refinements")
		}
	})
}

func TestEditorCatVideoRefinementsGrantLocales(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatProjectAsset(t, api, scope, scope.ProjectID, "clip.mp4", "video/mp4", []byte("mp4"))
	// The project belongs to a team the translator is not in; a grant shares French only.
	theirs := scope.MustTeam(t, "theirs", "Theirs", "")
	_, err := scope.Pool.Exec(t.Context(), `update projects set team_id=$2 where id=$1`, scope.ProjectID, theirs)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into project_access_grants (organization_id, project_id, user_id, role, locales)
        values ($1, $2, $3, 'translator', '{fr}')`, scope.OrganizationID, scope.ProjectID, scope.UserID)
	require.NoError(t, err)

	body := videoRefinementsBody("null", germanVideoRefinements)
	readVideoRefinementsReply(t, editorCatRequestScope(api, scope, http.MethodPut, videoRefinementsPath(scope, fileID, "fr"), body))
	for _, method := range []string{http.MethodGet, http.MethodPut} {
		rec := editorCatRequestScope(api, scope, method, videoRefinementsPath(scope, fileID, "de"), body)
		requireEditorCatError(t, rec, http.StatusForbidden, "forbidden")
	}
}
