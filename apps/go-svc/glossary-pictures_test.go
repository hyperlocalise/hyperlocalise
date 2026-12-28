package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/glossarypicture"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func uploadGlossaryPicture(t *testing.T, api *glossaryAPI, scope *testenv.Scope, glossaryID, field, filename string, content []byte) *httptest.ResponseRecorder {
	t.Helper()
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	part, err := writer.CreateFormFile(field, filename)
	require.NoError(t, err)
	_, err = part.Write(content)
	require.NoError(t, err)
	require.NoError(t, writer.Close())
	mux := http.NewServeMux()
	api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: scope.WorkOSUserID}})
	req := httptest.NewRequest(http.MethodPost, scope.OrgPath("/glossaries/"+glossaryID+"/pictures"), &body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func mustUploadGlossaryPicture(t *testing.T, api *glossaryAPI, scope *testenv.Scope, glossaryID string) string {
	t.Helper()
	rec := uploadGlossaryPicture(t, api, scope, glossaryID, "file", "pump.png", mustVisualContextPNG(t, 1, 1))
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var body struct {
		File struct {
			ID, URL, Filename, ContentType string
		} `json:"file"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "/api/orgs/"+scope.Slug+"/files/"+body.File.ID, body.File.URL)
	require.Equal(t, "pump.png", body.File.Filename)
	require.Equal(t, "image/png", body.File.ContentType)
	return body.File.ID
}

func mustStoreGlossaryPicture(t *testing.T, editor *editorCatAPI, scope *testenv.Scope, glossaryID string) string {
	t.Helper()
	picture, err := glossarypicture.New("pump.png", mustVisualContextPNG(t, 1, 1))
	require.NoError(t, err)
	id, err := glossarypicture.Store(t.Context(), scope.Pool, editor.objects, glossarypicture.Owner{OrganizationID: scope.OrganizationID, GlossaryID: glossaryID}, picture)
	require.NoError(t, err)
	return id
}

func TestGlossaryPictureOfAConcept(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	glossaryID, otherID := scope.MustGlossary(t, "", "Parts", "en-US"), scope.MustGlossary(t, "", "Other", "en-US")
	base := scope.OrgPath("/glossaries/" + glossaryID)
	first, second := mustUploadGlossaryPicture(t, api, scope, glossaryID), mustUploadGlossaryPicture(t, api, scope, glossaryID)
	foreign := mustUploadGlossaryPicture(t, api, scope, otherID)

	concept := glossaryCall(t, api, scope, "POST", base+"/concepts", `{"primaryTerm":"Pump","figure":"`+first+`"}`, 201)["concept"].(map[string]any)
	require.Equal(t, first, concept["figure"])
	path := base + "/concepts/" + concept["id"].(string)
	patch := func(figure string, status int) map[string]any {
		return glossaryCall(t, api, scope, "PATCH", path, `{"figure":`+figure+`}`, status)
	}
	require.Equal(t, second, patch(`"`+second+`"`, 200)["concept"].(map[string]any)["figure"])
	for _, id := range []string{foreign, "file_" + uuid.NewString()} {
		require.Equal(t, "glossary_picture_not_found", patch(`"`+id+`"`, 400)["error"])
		require.Equal(t, "glossary_picture_not_found", glossaryCall(t, api, scope, "POST", base+"/concepts", `{"primaryTerm":"Valve","figure":"`+id+`"}`, 400)["error"])
	}
	require.NotContains(t, patch(`null`, 200)["concept"], "figure")
	require.Equal(t, "https://example.com/pump.png", patch(`"https://example.com/pump.png"`, 200)["concept"].(map[string]any)["figure"])

	// Taking the removal back brings the replaced picture back.
	events := glossaryRows(glossaryCall(t, api, scope, "GET", base+"/concepts/history", "", 200)["events"])
	require.Len(t, events, 5)
	restored := glossaryCall(t, api, scope, "POST", path+"/history/"+events[1]["id"].(string)+"/restore", "", 200)["concept"].(map[string]any)
	require.Equal(t, second, restored["figure"])

	rec := glossaryRequest(api, scope, "GET", base+"/export?format=tbx", "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), base64.StdEncoding.EncodeToString(mustVisualContextPNG(t, 1, 1)))
}

func TestGlossaryPictureUploadRefusals(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Parts", "en-US")
	refused := func(id, field string, content []byte, status int, code string) {
		t.Helper()
		rec := uploadGlossaryPicture(t, api, scope, id, field, "pump.png", content)
		require.Equal(t, status, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), code)
	}
	png := mustVisualContextPNG(t, 1, 1)
	refused(glossaryID, "file", png, 503, "glossary_unavailable")
	api.objects = visualContextObjectRegistry(t)
	refused(glossaryID, "other", png, 400, "file_required")
	refused(glossaryID, "file", []byte("<svg/>"), 415, "unsupported_image_type")
	refused(glossaryID, "file", append(png, make([]byte, glossarypicture.MaxBytes)...), 413, "file_upload_too_large")
	refused(glossaryID, "file", make([]byte, glossaryBodyLimit+1), 413, "file_upload_too_large")
	refused(uuid.NewString(), "file", png, 404, "glossary_not_found")
	_, err := scope.Pool.Exec(t.Context(), `update glossaries set source='external_tms' where id=$1`, glossaryID)
	require.NoError(t, err)
	refused(glossaryID, "file", png, 403, "external_tms_glossary_immutable")

	reviewer, reviewerScope := glossaryTestAPI(t, "reviewer")
	reviewer.objects = api.objects
	rec := uploadGlossaryPicture(t, reviewer, reviewerScope, reviewerScope.MustGlossary(t, "", "Parts", "en-US"), "file", "pump.png", png)
	require.Equal(t, 403, rec.Code, rec.Body.String())
}

func TestGlossaryPictureReaders(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	theirTeam := scope.MustTeam(t, "their-team", "Their team", "")
	open := mustStoreGlossaryPicture(t, api, scope, scope.MustGlossary(t, "", "Open", "en"))
	requireCommentImage(t, api, scope, open, true, "a glossary open to the workspace")

	theirs := scope.MustTeamGlossary(t, "", "Theirs", "en", theirTeam)
	picture := mustStoreGlossaryPicture(t, api, scope, theirs)
	requireCommentImage(t, api, scope, picture, false, "another team's glossary")
	mustAttachGlossary(t, scope, scope.ProjectID, theirs)
	requireCommentImage(t, api, scope, picture, true, "their project uses the glossary")

	other, otherScope := editorCatTestAPI(t, "admin")
	other.objects = api.objects
	requireCommentImage(t, other, otherScope, open, false, "another workspace")
}

func TestGlossaryPictureOfATask(t *testing.T) {
	f := newTaskFixture(t, vendorRole)
	f.editor.objects = visualContextObjectRegistry(t)
	used, unused := f.scope.MustGlossary(t, "", "Used", "en"), f.scope.MustGlossary(t, "", "Unused", "en")
	mustAttachGlossary(t, f.scope, f.scope.ProjectID, used)
	picture := mustStoreGlossaryPicture(t, f.editor, f.scope, used)
	requireCommentImage(t, f.editor, f.scope, picture, false, "no task")

	task := f.mustTask(t, taskSeed{})
	requireCommentImage(t, f.editor, f.scope, picture, true, "their task")
	requireCommentImage(t, f.editor, f.scope, mustStoreGlossaryPicture(t, f.editor, f.scope, unused), false, "a glossary their project does not use")

	_, err := f.scope.Pool.Exec(t.Context(), `update jobs set status='succeeded' where id=$1`, task)
	require.NoError(t, err)
	requireCommentImage(t, f.editor, f.scope, picture, false, "their task is finished")
}
