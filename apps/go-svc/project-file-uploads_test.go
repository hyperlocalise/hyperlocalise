package main

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

func TestStoreProjectFileFromBodyClaimsAnUpload(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	pool := &scriptPool{steps: []dbStep{{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 1")}}}
	service, s3, _ := newStoredFileTestService(t, pool)
	api := &projectAPI{pool: pool, storedFiles: service}
	token, uploadID := uploadTestToken(t, func(token *uploadToken) {
		token.ContentType = "application/octet-stream"
	})
	putStoredFileTestObject(t, s3, token.Key, "abcd")
	actor := projectActor{userID: "user_1", organizationID: "org_1", role: "developer"}

	body := map[string]any{"uploadId": uploadID, "sourcePath": "locales/en.json", "storedFileId": "file_forged"}
	record, err := api.storeProjectFileFromBody(t.Context(), actor, "proj_1", body, projectSourceUploadSpec)
	require.NoError(t, err)
	require.NoError(t, pool.failed)
	require.Equal(t, "file_"+token.Nonce, record.ID)
	// A declared octet-stream type falls back to the file name.
	require.Equal(t, "application/json", record.ContentType)
	require.Equal(t, map[string]any{"sourcePath": "locales/en.json", "storedFileId": record.ID, "filename": "a.json"}, body)
}

func TestStoreProjectFileFromBodyRejectsAnUploadForAnotherProject(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	service, s3, _ := newStoredFileTestService(t, &scriptPool{})
	api := &projectAPI{storedFiles: service}
	token, uploadID := uploadTestToken(t, nil)
	putStoredFileTestObject(t, s3, token.Key, "abcd")
	actor := projectActor{userID: "user_1", organizationID: "org_1", role: "developer"}

	_, err := api.storeProjectFileFromBody(t.Context(), actor, "proj_2", map[string]any{"uploadId": uploadID}, projectSourceUploadSpec)
	requireProjectFailure(t, err, http.StatusBadRequest, "invalid_upload")

	// An import cannot claim a file uploaded as a source.
	_, err = api.storeProjectFileFromBody(t.Context(), actor, "proj_1", map[string]any{"uploadId": uploadID}, translationImportUploadSpec)
	requireProjectFailure(t, err, http.StatusBadRequest, "invalid_upload")
}

func TestStoreProjectFileFromBodyStoresBase64Content(t *testing.T) {
	pool := &scriptPool{steps: []dbStep{{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 1")}}}
	service, _, _ := newStoredFileTestService(t, pool)
	api := &projectAPI{pool: pool, storedFiles: service}
	actor := projectActor{userID: "user_1", organizationID: "org_1", role: "developer"}

	body := map[string]any{
		"contentBase64": base64.StdEncoding.EncodeToString([]byte(`{"a":1}`)),
		"sourcePath":    "locales/fr.json",
		"locale":        "fr",
	}
	record, err := api.storeProjectFileFromBody(t.Context(), actor, "proj_1", body, translationImportUploadSpec)
	require.NoError(t, err)
	require.NoError(t, pool.failed)
	require.Equal(t, "fr.json", record.Filename)
	require.Equal(t, int64(7), record.ByteSize)
	require.Equal(t, "proj_1", *record.ProjectID)
	require.True(t, strings.HasPrefix(record.StorageKey, "organizations/org_1/projects/proj_1/files/"), record.StorageKey)
	require.NotContains(t, body, "contentBase64")
	require.Equal(t, record.ID, body["storedFileId"])
	require.Equal(t, `{"a":1}`, readStoredFileTestBody(t, service, *record))
}

func TestStoreProjectFileFromBodyWithoutAFile(t *testing.T) {
	api := &projectAPI{}
	actor := projectActor{userID: "user_1", organizationID: "org_1", role: "developer"}
	body := map[string]any{"sourcePath": "a.json", "storedFileId": "file_forged"}
	record, err := api.storeProjectFileFromBody(t.Context(), actor, "proj_1", body, projectSourceUploadSpec)
	require.NoError(t, err)
	require.Nil(t, record)
	require.Equal(t, map[string]any{"sourcePath": "a.json"}, body, "a caller cannot name a stored file itself")

	service, _, _ := newStoredFileTestService(t, &scriptPool{})
	api.storedFiles = service
	_, err = api.storeProjectFileFromBody(t.Context(), actor, "proj_1", map[string]any{"contentBase64": "%%%"}, projectSourceUploadSpec)
	requireProjectFailure(t, err, http.StatusBadRequest, "invalid_request_body")
}

func TestStoreProjectFileFromBodyRejectsOversizedBase64Content(t *testing.T) {
	service, _, _ := newStoredFileTestService(t, &scriptPool{})
	api := &projectAPI{storedFiles: service}
	actor := projectActor{userID: "user_1", organizationID: "org_1", role: "developer"}

	_, err := api.storeProjectFileFromBody(t.Context(), actor, "proj_1", map[string]any{
		"contentBase64": base64.StdEncoding.EncodeToString(make([]byte, projectFileUploadMaxBytes+1)),
		"sourcePath":    "big.json",
	}, projectSourceUploadSpec)
	requireProjectFailure(t, err, http.StatusBadRequest, "file_upload_too_large")
}

func TestProjectFileImportsRefuseTranslatorsAndMembers(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"sourcePath":"app.json","locale":"fr"}`))
	req.SetPathValue("projectId", "proj-1")
	api := &projectAPI{pool: existsBoolPool{exists: false}}
	actor := func(role string) projectActor {
		return projectActor{role: role, userID: "user-1", organizationID: "org-1"}
	}

	for _, fn := range []func(*http.Request, projectActor) (any, int, error){
		api.importTranslationsHandler,
		api.bilingualImportHandler,
	} {
		for _, role := range []string{"translator", "member"} {
			_, _, err := fn(req, actor(role))
			requireForbidden(t, err)
		}
		for _, role := range []string{"admin", "localization_manager", "developer", "reviewer"} {
			// Past the role check, the project access check runs.
			_, _, err := fn(req, actor(role))
			requireWorkflowFailure(t, err, http.StatusNotFound, "project_not_found")
		}
	}
}

func TestTranslationImportMetadataRecordsTheStatus(t *testing.T) {
	for _, tc := range []struct {
		name string
		body map[string]any
		want string
	}{
		{"missing", map[string]any{}, "needs_review"},
		{"null", map[string]any{"status": nil}, "needs_review"},
		{"blank", map[string]any{"status": " "}, "needs_review"},
		{"chosen", map[string]any{"status": "approve_changed"}, "approve_changed"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.Equal(t, tc.want, translationImportUploadSpec.metadata(tc.body)["importStatus"])
		})
	}
}

func TestTranslationImportHandler(t *testing.T) {
	actor := projectActor{role: "translator", userID: "user-1", organizationID: "org-1"}
	request := func() *http.Request {
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.SetPathValue("projectId", "proj-1")
		req.SetPathValue("importId", "file_1")
		return req
	}

	pool := &scriptPool{steps: []dbStep{
		{op: opQueryRow, scan: []any{true}},
		{op: opQueryRow, scan: []any{"fr.json", []byte(`{"sourcePath":"en.json","targetLocale":"fr","translationImport":{"status":"completed","imported":3}}`)}},
	}}
	result, status, err := (&projectAPI{pool: pool}).translationImportHandler(request(), actor)
	require.NoError(t, err)
	require.NoError(t, pool.failed)
	require.Equal(t, http.StatusOK, status)
	record := result.(map[string]any)["import"].(map[string]any)
	require.Equal(t, "approved", record["importStatus"], "an import from before the status was recorded")
	require.Equal(t, "fr", record["locale"])
	state, err := json.Marshal(record["state"])
	require.NoError(t, err)
	require.JSONEq(t, `{"status":"completed","imported":3}`, string(state))

	pool = &scriptPool{steps: []dbStep{
		{op: opQueryRow, scan: []any{true}},
		{op: opQueryRow, scan: []any{"fr.json", []byte(`{"sourcePath":"en.json","targetLocale":"fr","importStatus":"needs_review"}`)}},
	}}
	result, _, err = (&projectAPI{pool: pool}).translationImportHandler(request(), actor)
	require.NoError(t, err)
	record = result.(map[string]any)["import"].(map[string]any)
	require.Equal(t, map[string]any{"status": "queued"}, record["state"])
	require.Equal(t, "needs_review", record["importStatus"])

	pool = &scriptPool{steps: []dbStep{
		{op: opQueryRow, scan: []any{true}},
		{op: opQueryRow, err: pgx.ErrNoRows},
	}}
	_, _, err = (&projectAPI{pool: pool}).translationImportHandler(request(), actor)
	requireProjectFailure(t, err, http.StatusNotFound, "translation_import_not_found")

	// A stored file that is not an import reads as not found.
	pool = &scriptPool{steps: []dbStep{
		{op: opQueryRow, scan: []any{true}},
		{op: opQueryRow, scan: []any{"a.png", []byte(`{}`)}},
	}}
	_, _, err = (&projectAPI{pool: pool}).translationImportHandler(request(), actor)
	requireProjectFailure(t, err, http.StatusNotFound, "translation_import_not_found")
}

func TestProjectFileContentType(t *testing.T) {
	require.Equal(t, "text/csv", projectFileContentType("text/csv", "a.json", ""))
	require.Equal(t, "application/json", projectFileContentType("application/octet-stream", "a.json", ""))
	require.Equal(t, "application/json", projectFileContentType("", "upload", "locales/en.json"))
	require.Equal(t, "application/octet-stream", projectFileContentType("", "upload", "locales/en"))
}

func TestTranslationImportMetadataRecordsWhatItMayReplace(t *testing.T) {
	for _, tc := range []struct {
		name string
		body map[string]any
		want map[string]any
	}{
		{"nothing asked", map[string]any{}, map[string]any{"allowEqualToSource": false, "overwriteApproved": false}},
		{
			"both asked",
			map[string]any{"allowEqualToSource": true, "overwriteApproved": true},
			map[string]any{"allowEqualToSource": true, "overwriteApproved": true},
		},
		{
			"not booleans",
			map[string]any{"allowEqualToSource": "true", "overwriteApproved": 1},
			map[string]any{"allowEqualToSource": false, "overwriteApproved": false},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.Equal(t, tc.want, translationImportUploadSpec.metadata(tc.body)["importProtections"])
		})
	}
}
