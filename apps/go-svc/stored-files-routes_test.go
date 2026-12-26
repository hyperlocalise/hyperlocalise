package main

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

func storedFileRow(projectID, createdBy any, provider, key string) dbStep {
	return dbStep{op: opQueryRow, scan: []any{projectID, createdBy, nil, provider, key, "object://" + provider + "/" + key, nil, "a.json", "application/json", int64(4), "abcd"}}
}

func newStoredFileRouteTest(t *testing.T, steps ...dbStep) (*http.ServeMux, *scriptPool, *storedFileService) {
	t.Helper()
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	pool := &scriptPool{steps: steps}
	service, _, _ := newStoredFileTestService(t, pool)
	h := newHandler()
	h.storedFiles = service
	mux := http.NewServeMux()
	registerStoredFileRoutes(mux, h)
	return mux, pool, service
}

func callStoredFileRoute(mux *http.ServeMux, path, body, contentType string, withToken bool) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
	if contentType == "" {
		contentType = "application/json"
	}
	req.Header.Set("Content-Type", contentType)
	if withToken {
		req.Header.Set(serverCallTokenHeader, serverCallToken())
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func TestStoredFileRoutesRequireTheServiceToken(t *testing.T) {
	mux, pool, _ := newStoredFileRouteTest(t)
	for _, path := range []string{"/internal/stored-files/read", "/internal/stored-files/delete", "/internal/stored-files/download-url", "/internal/stored-files", "/internal/uploads", "/internal/uploads/claim"} {
		rec := callStoredFileRoute(mux, path, `{}`, "", false)
		require.Equal(t, http.StatusUnauthorized, rec.Code, path)
	}
	require.Zero(t, pool.n)
}

func TestStoredFileReadRouteStreamsBytesFromTheRowsProvider(t *testing.T) {
	mux, pool, service := newStoredFileRouteTest(t,
		storedFileRow("proj_1", nil, storedFileProviderVercelBlob, "blob-key"),
		storedFileRow("proj_1", nil, "primary", "s3-key"),
		dbStep{op: opQueryRow, err: pgx.ErrNoRows},
	)
	blobs, err := service.objects.Resolve(storedFileProviderVercelBlob)
	require.NoError(t, err)
	putStoredFileTestObject(t, blobs, "blob-key", "blob")
	s3, err := service.objects.Resolve("primary")
	require.NoError(t, err)
	putStoredFileTestObject(t, s3, "s3-key", "s3!")

	rec := callStoredFileRoute(mux, "/internal/stored-files/read", `{"organizationId":"org_1","storedFileId":"file_1"}`, "", true)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "blob", rec.Body.String())
	require.Equal(t, "no-store", rec.Header().Get("Cache-Control"))

	rec = callStoredFileRoute(mux, "/internal/stored-files/read", `{"organizationId":"org_1","storedFileId":"file_2"}`, "", true)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "s3!", rec.Body.String())

	rec = callStoredFileRoute(mux, "/internal/stored-files/read", `{"organizationId":"org_1","storedFileId":"file_missing"}`, "", true)
	require.Equal(t, http.StatusNotFound, rec.Code)
	require.JSONEq(t, `{"error":"stored_file_not_found"}`, rec.Body.String())

	rec = callStoredFileRoute(mux, "/internal/stored-files/read", `{"organizationId":"org_1","storedFileId":"x","extra":1}`, "", true)
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.NoError(t, pool.failed)
}

func TestStoredFileReadRouteReportsAMissingObject(t *testing.T) {
	mux, _, _ := newStoredFileRouteTest(t, storedFileRow(nil, nil, "primary", "gone"))
	rec := callStoredFileRoute(mux, "/internal/stored-files/read", `{"organizationId":"org_1","storedFileId":"file_1"}`, "", true)
	require.Equal(t, http.StatusNotFound, rec.Code)
	require.JSONEq(t, `{"error":"object_not_found"}`, rec.Body.String())
}

func TestStoredFileDeleteAndDownloadURLRoutes(t *testing.T) {
	mux, pool, service := newStoredFileRouteTest(t,
		storedFileRow(nil, nil, "primary", "k"),
		storedFileRow(nil, nil, "primary", "k"),
	)
	s3, err := service.objects.Resolve("primary")
	require.NoError(t, err)
	const key = "organizations/org_1/workspace/files/file_1/a.json"
	putStoredFileTestObject(t, s3, key, "data")

	// Delete names the object, so it works after the caller removed the row.
	rec := callStoredFileRoute(mux, "/internal/stored-files/delete", `{"organizationId":"org_2","storageProvider":"primary","storageKey":"`+key+`"}`, "", true)
	require.Equal(t, http.StatusBadRequest, rec.Code)
	rec = callStoredFileRoute(mux, "/internal/stored-files/delete", `{"organizationId":"org_1","storageProvider":"primary","storageKey":"organizations/org_1/../org_2/x"}`, "", true)
	require.Equal(t, http.StatusBadRequest, rec.Code)
	rec = callStoredFileRoute(mux, "/internal/stored-files/delete", `{"organizationId":"org_1","storageProvider":"primary","storageKey":"`+key+`"}`, "", true)
	require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())
	_, err = s3.Stat(t.Context(), key)
	require.Error(t, err)
	rec = callStoredFileRoute(mux, "/internal/stored-files/delete", `{"organizationId":"org_1","storageProvider":"primary","storageKey":"`+key+`"}`, "", true)
	require.Equal(t, http.StatusNoContent, rec.Code, "a second delete is fine")

	rec = callStoredFileRoute(mux, "/internal/stored-files/download-url", `{"organizationId":"org_1","storedFileId":"file_1","expiresInSeconds":60}`, "", true)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var link storedFileDownload
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &link))
	require.Equal(t, "https://s3.example/get/k", link.URL)
	require.NotNil(t, link.ExpiresAt)

	rec = callStoredFileRoute(mux, "/internal/stored-files/download-url", `{"organizationId":"org_1","storedFileId":"file_1","expiresInSeconds":7200}`, "", true)
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.NoError(t, pool.failed)
}

func storedFileCreateBody(t *testing.T, metadata string, file string) (string, string) {
	t.Helper()
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	require.NoError(t, writer.WriteField("metadata", metadata))
	part, err := writer.CreateFormFile("file", "a.json")
	require.NoError(t, err)
	_, err = part.Write([]byte(file))
	require.NoError(t, err)
	require.NoError(t, writer.Close())
	return body.String(), writer.FormDataContentType()
}

func TestStoredFileCreateRouteWritesToObjectStorage(t *testing.T) {
	mux, pool, service := newStoredFileRouteTest(t, dbStep{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 1")})
	body, contentType := storedFileCreateBody(t,
		`{"organizationId":"org_1","projectId":"proj_1","role":"output","sourceKind":"job_output","filename":"out.json","contentType":"application/json","byteSize":7,"metadata":{"a":1}}`,
		`{"a":1}`)

	rec := callStoredFileRoute(mux, "/internal/stored-files", body, contentType, true)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.NoError(t, pool.failed)
	var result struct {
		File struct {
			ID              string `json:"id"`
			StorageProvider string `json:"storageProvider"`
			StorageKey      string `json:"storageKey"`
			ByteSize        int64  `json:"byteSize"`
		} `json:"file"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &result))
	require.Equal(t, "primary", result.File.StorageProvider)
	require.Equal(t, int64(7), result.File.ByteSize)
	require.True(t, strings.HasPrefix(result.File.ID, "file_"))
	s3, err := service.objects.Resolve("primary")
	require.NoError(t, err)
	_, err = s3.Stat(t.Context(), result.File.StorageKey)
	require.NoError(t, err)
}

func TestStoredFileCreateRouteRejectsBadRequests(t *testing.T) {
	mux, pool, _ := newStoredFileRouteTest(t)

	rec := callStoredFileRoute(mux, "/internal/stored-files", `{}`, "", true)
	require.Equal(t, http.StatusBadRequest, rec.Code)

	body, contentType := storedFileCreateBody(t, `{"organizationId":"org_1","byteSize":-1}`, "x")
	rec = callStoredFileRoute(mux, "/internal/stored-files", body, contentType, true)
	require.Equal(t, http.StatusRequestEntityTooLarge, rec.Code)

	body, contentType = storedFileCreateBody(t, `{"organizationId":"org_1","filename":"a","byteSize":1,"unknown":true}`, "x")
	rec = callStoredFileRoute(mux, "/internal/stored-files", body, contentType, true)
	require.Equal(t, http.StatusBadRequest, rec.Code)

	// A body shorter than byteSize must not be recorded.
	body, contentType = storedFileCreateBody(t, `{"organizationId":"org_1","role":"output","sourceKind":"job_output","filename":"a","byteSize":10}`, "short")
	rec = callStoredFileRoute(mux, "/internal/stored-files", body, contentType, true)
	require.GreaterOrEqual(t, rec.Code, 400)
	require.Zero(t, pool.n)
}

func TestStoredFileDownloadURLHandlerChecksAccess(t *testing.T) {
	member := projectActor{userID: "user_1", organizationID: "org_1", role: "member"}
	admin := projectActor{userID: "user_admin", organizationID: "org_1", role: "admin"}
	request := func(fileID string) *http.Request {
		r := httptest.NewRequest(http.MethodGet, "/v1/orgs/acme/files/"+fileID+"/download-url", nil)
		r.SetPathValue("fileId", fileID)
		return r
	}

	t.Run("a workspace file is open to its uploader and to org-wide roles only", func(t *testing.T) {
		pool := &scriptPool{steps: []dbStep{
			storedFileRow(nil, "user_1", "primary", "k"),
			storedFileRow(nil, "user_2", "primary", "k"),
			storedFileRow(nil, "user_2", "primary", "k"),
			storedFileRow(nil, nil, "primary", "k"),
		}}
		service, _, _ := newStoredFileTestService(t, pool)
		api := &projectAPI{pool: pool, storedFiles: service}

		result, status, err := api.storedFileDownloadURLHandler(request("file_1"), member)
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, status)
		require.Equal(t, "https://s3.example/get/k", result.(storedFileDownload).URL)

		_, _, err = api.storedFileDownloadURLHandler(request("file_2"), member)
		requireProjectFailure(t, err, http.StatusNotFound, "file_not_found")

		_, status, err = api.storedFileDownloadURLHandler(request("file_2"), admin)
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, status)

		_, status, err = api.storedFileDownloadURLHandler(request("file_3"), member)
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, status)
		require.NoError(t, pool.failed)
	})

	t.Run("a project file needs access to its project", func(t *testing.T) {
		pool := &scriptPool{steps: []dbStep{
			storedFileRow("proj_1", nil, "primary", "k"),
			{op: opQueryRow, scan: []any{false}},
			storedFileRow("proj_1", nil, "primary", "k"),
			{op: opQueryRow, scan: []any{true}},
		}}
		service, _, _ := newStoredFileTestService(t, pool)
		api := &projectAPI{pool: pool, storedFiles: service}

		_, _, err := api.storedFileDownloadURLHandler(request("file_1"), member)
		requireProjectFailure(t, err, http.StatusNotFound, "file_not_found")

		_, status, err := api.storedFileDownloadURLHandler(request("file_1"), member)
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, status)
		require.NoError(t, pool.failed)
	})

	t.Run("missing files and bad expiries", func(t *testing.T) {
		pool := &scriptPool{steps: []dbStep{{op: opQueryRow, err: pgx.ErrNoRows}}}
		service, _, _ := newStoredFileTestService(t, pool)
		api := &projectAPI{pool: pool, storedFiles: service}

		_, _, err := api.storedFileDownloadURLHandler(request("file_missing"), member)
		requireProjectFailure(t, err, http.StatusNotFound, "file_not_found")

		bad := request("file_1")
		bad.URL.RawQuery = "expiresInSeconds=0"
		_, _, err = api.storedFileDownloadURLHandler(bad, member)
		requireProjectFailure(t, err, http.StatusBadRequest, "invalid_expiry")

		_, _, err = (&projectAPI{}).storedFileDownloadURLHandler(request("file_1"), member)
		requireProjectFailure(t, err, http.StatusServiceUnavailable, "object_storage_unavailable")
	})
}

func requireProjectFailure(t *testing.T, err error, status int, code string) {
	t.Helper()
	var failure *projectError
	require.ErrorAs(t, err, &failure)
	require.Equal(t, status, failure.status)
	require.Equal(t, code, failure.code)
}

func TestStoredFileTransferTimeout(t *testing.T) {
	require.Equal(t, storedFileTransferBaseTimeout, storedFileTransferTimeout(0))
	require.Equal(t, storedFileTransferBaseTimeout, storedFileTransferTimeout(1024))
	// 25 MB at the slowest allowed rate needs well over the server-wide 75s.
	require.Greater(t, storedFileTransferTimeout(25<<20), 5*time.Minute)
	require.Equal(t, storedFileTransferMaxTimeout, storedFileTransferTimeout(maxStoredFileCreateBytes))
}
