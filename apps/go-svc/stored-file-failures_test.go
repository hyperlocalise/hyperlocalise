package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

var errStorageDown = errors.New("storage down")

// brokenStore fails every call, as a provider outage does.
type brokenStore struct{ objectstore.Store }

func (brokenStore) Put(context.Context, objectstore.PutInput) (objectstore.Info, error) {
	return objectstore.Info{}, errStorageDown
}

func (brokenStore) Get(context.Context, string) (io.ReadCloser, objectstore.Info, error) {
	return nil, objectstore.Info{}, errStorageDown
}

func (brokenStore) Stat(context.Context, string) (objectstore.Info, error) {
	return objectstore.Info{}, errStorageDown
}

func (brokenStore) Delete(context.Context, string) error { return errStorageDown }

func (brokenStore) PresignUpload(context.Context, objectstore.Upload, time.Duration) (objectstore.SignedRequest, error) {
	return objectstore.SignedRequest{}, errStorageDown
}

func (brokenStore) PresignDownload(context.Context, string, time.Duration) (objectstore.SignedRequest, error) {
	return objectstore.SignedRequest{}, errStorageDown
}

// linkedStore reports a download URL for what it stores, as Vercel Blob does, and reads only
// part of the body when short is set.
type linkedStore struct {
	objectstore.Store
	short bool
}

func (s linkedStore) Put(ctx context.Context, input objectstore.PutInput) (objectstore.Info, error) {
	if s.short {
		input.Body, input.Size = io.LimitReader(input.Body, 1), 1
	}
	info, err := s.Store.Put(ctx, input)
	info.URL, info.DownloadURL = "https://blob.example/"+input.Key, "https://blob.example/"+input.Key+"?download=1"
	return info, err
}

func storedFileServiceOn(t *testing.T, pool dictionaryDB, store objectstore.Store) *storedFileService {
	t.Helper()
	registry, err := objectstore.NewRegistry("primary", map[string]objectstore.Store{"primary": store})
	require.NoError(t, err)
	return &storedFileService{pool: pool, objects: registry}
}

func TestStoredFileServiceReportsStorageFailures(t *testing.T) {
	pool := &scriptPool{}
	service := storedFileServiceOn(t, pool, brokenStore{memory.New()})
	record := storedFileRecord{StorageProvider: "primary", StorageKey: "k"}

	_, _, err := service.Open(t.Context(), record)
	require.ErrorIs(t, err, errStorageDown)
	require.ErrorIs(t, service.Delete(t.Context(), record), errStorageDown)
	_, err = service.DownloadURL(t.Context(), record, 0)
	require.ErrorIs(t, err, errStorageDown)
	_, err = service.Create(t.Context(), storedFileCreateInput{
		OrganizationID: "org_1", Role: "output", SourceKind: "job_output", Filename: "a", Body: strings.NewReader("a"), Size: 1,
	})
	require.ErrorIs(t, err, errStorageDown)
	require.Zero(t, pool.n, "no row is written for a file that was not stored")

	gone := storedFileRecord{StorageProvider: "gone", StorageKey: "k"}
	_, _, err = service.Open(t.Context(), gone)
	require.ErrorIs(t, err, errStoredFileStorageUnavailable)
	require.ErrorIs(t, service.Delete(t.Context(), gone), errStoredFileStorageUnavailable)
	_, err = service.DownloadURL(t.Context(), gone, 0)
	require.ErrorIs(t, err, errStoredFileStorageUnavailable)
	_, err = service.DownloadURL(t.Context(), storedFileRecord{StorageProvider: storedFileProviderVercelBlob}, 0)
	require.ErrorIs(t, err, errStoredFileStorageUnavailable, "a Blob row with no stored URL")
	require.ErrorIs(t, service.deleteObject(objectstore.Ref{LocationID: "gone", Key: "k"}), objectstore.ErrUnknownLocation)
}

func TestStoredFileServiceCreateKeepsTheProviderURLs(t *testing.T) {
	pool := &scriptPool{steps: []dbStep{{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 1")}}}
	service := storedFileServiceOn(t, pool, linkedStore{Store: memory.New()})
	record, err := service.Create(t.Context(), storedFileCreateInput{
		OrganizationID: "org_1", Role: "output", SourceKind: "job_output", Filename: "a", Body: strings.NewReader("ab"), Size: 2,
	})
	require.NoError(t, err)
	require.Equal(t, "https://blob.example/"+record.StorageKey, record.StorageURL)
	require.Equal(t, record.StorageURL+"?download=1", *record.DownloadURL)
}

func TestStoredFileServiceCreateRefusesBadContent(t *testing.T) {
	pool := &scriptPool{}
	objects := memory.New()
	service := storedFileServiceOn(t, pool, linkedStore{Store: objects, short: true})
	input := storedFileCreateInput{
		OrganizationID: "org_1", Role: "output", SourceKind: "job_output", Filename: "a", Body: strings.NewReader("abc"), Size: 3,
	}
	_, err := service.Create(t.Context(), input)
	require.ErrorIs(t, err, errStoredFileInvalidInput)
	keys, err := objects.List(t.Context(), "organizations/")
	require.NoError(t, err)
	require.Empty(t, keys, "a short upload is removed")

	input.Metadata = map[string]any{"bad": make(chan int)}
	_, err = service.Create(t.Context(), input)
	require.ErrorIs(t, err, errStoredFileInvalidInput)
	require.Zero(t, pool.n)
}

func TestStoredFileServiceRemove(t *testing.T) {
	pool := &scriptPool{steps: []dbStep{
		{op: opExec, tag: pgconn.NewCommandTag("DELETE 1")},
		{op: opExec, err: errors.New("database down")},
	}}
	service, s3, _ := newStoredFileTestService(t, pool)
	record := storedFileRecord{ID: "file_1", OrganizationID: "org_1", StorageProvider: "primary", StorageKey: "k"}
	putStoredFileTestObject(t, s3, "k", "data")
	require.NoError(t, service.Remove(t.Context(), record))
	_, err := s3.Stat(t.Context(), "k")
	require.ErrorIs(t, err, objectstore.ErrNotFound)

	// The bytes stay while a row may still point at them.
	putStoredFileTestObject(t, s3, "k", "data")
	require.ErrorContains(t, service.Remove(t.Context(), record), "database down")
	_, err = s3.Stat(t.Context(), "k")
	require.NoError(t, err)
	require.NoError(t, pool.failed)

	require.ErrorIs(t, (&storedFileService{}).Remove(t.Context(), record), errStoredFileStorageUnavailable)
}

func TestStoredFileServiceLoadReportsDatabaseErrors(t *testing.T) {
	service, _, _ := newStoredFileTestService(t, &scriptPool{steps: []dbStep{{op: opQueryRow, err: errors.New("database down")}}})
	_, err := service.Load(t.Context(), "org_1", "file_1")
	require.ErrorContains(t, err, "database down")
}

func TestStoredFileDownloadTTL(t *testing.T) {
	require.Equal(t, storedFileDownloadDefaultTTL, storedFileDownloadTTL(0))
	require.Equal(t, time.Second, storedFileDownloadTTL(time.Millisecond))
	require.Equal(t, time.Minute, storedFileDownloadTTL(time.Minute))
	require.Equal(t, storedFileDownloadMaxTTL, storedFileDownloadTTL(24*time.Hour))
}

func TestUploadTokenRefusesWhatItDidNotSign(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	_, old := uploadTestToken(t, func(token *uploadToken) { token.Version = uploadTokenVersion + 1 })
	_, err := verifyUploadToken(old, time.Now())
	require.ErrorIs(t, err, errUploadInvalid)

	t.Setenv("WORKOS_COOKIE_PASSWORD", "")
	_, err = signUploadToken(uploadToken{})
	require.ErrorIs(t, err, errStoredFileStorageUnavailable)
	_, err = verifyUploadToken(old, time.Now())
	require.ErrorIs(t, err, errStoredFileStorageUnavailable)
}

func TestStartUploadHandlerWithoutWorkingStorage(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	actor := projectActor{userID: "user_1", organizationID: "org_1", role: "developer"}
	const body = `{"purpose":"conversation_attachment","filename":"a.txt","byteSize":1}`

	_, _, err := (&projectAPI{}).startUploadHandler(startUploadRequest(t, body), actor)
	requireProjectFailure(t, err, http.StatusServiceUnavailable, "object_storage_unavailable")

	plain := &projectAPI{storedFiles: storedFileServiceOn(t, nil, memory.New())}
	_, _, err = plain.startUploadHandler(startUploadRequest(t, body), actor)
	requireProjectFailure(t, err, http.StatusServiceUnavailable, "object_storage_signing_unavailable")
	_, _, err = plain.startUploadHandler(startUploadRequest(t, `{`), actor)
	requireProjectFailure(t, err, http.StatusBadRequest, "invalid_project_payload")

	broken := &projectAPI{storedFiles: storedFileServiceOn(t, nil, brokenStore{memory.New()})}
	_, _, err = broken.startUploadHandler(startUploadRequest(t, body), actor)
	require.ErrorIs(t, err, errStorageDown)

	service, _, _ := newStoredFileTestService(t, nil)
	t.Setenv("WORKOS_COOKIE_PASSWORD", "")
	_, _, err = (&projectAPI{storedFiles: service}).startUploadHandler(startUploadRequest(t, body), actor)
	require.ErrorIs(t, err, errStoredFileStorageUnavailable)
}

func TestUploadPurposesOpenToMembersAreClosedToVendors(t *testing.T) {
	for _, purpose := range []string{uploadPurposeConversation, uploadPurposeEditorImage, uploadPurposeAutomationFile} {
		rule := uploadPurposeRules[purpose]
		require.True(t, rule.allow(projectActor{role: "member"}), purpose)
		require.False(t, rule.allow(projectActor{role: "member", vendor: true}), purpose)
	}
}

func TestClaimUploadReportsStorageFailures(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	expect := uploadExpectation{OrganizationID: "org_1", UserID: "user_1", Purpose: uploadPurposeProjectSource, ProjectID: "proj_1"}
	token, uploadID := uploadTestToken(t, nil)

	_, err := (&storedFileService{}).claimUpload(t.Context(), uploadID, expect)
	require.ErrorIs(t, err, errStoredFileStorageUnavailable)
	_, gone := uploadTestToken(t, func(token *uploadToken) { token.LocationID = "gone" })
	service, _, _ := newStoredFileTestService(t, nil)
	_, err = service.claimUpload(t.Context(), gone, expect)
	require.ErrorIs(t, err, errStoredFileStorageUnavailable)
	broken := storedFileServiceOn(t, nil, brokenStore{memory.New()})
	_, err = broken.claimUpload(t.Context(), uploadID, expect)
	require.ErrorIs(t, err, errStorageDown)

	input := storedFileCreateInput{Role: "source", SourceKind: "repository_file"}
	_, err = broken.storeClaimedUpload(t.Context(), claimedUpload{token: token}, input)
	require.ErrorIs(t, err, errStorageDown)
	// Another claim can take the staged object between the check and the copy.
	_, err = service.storeClaimedUpload(t.Context(), claimedUpload{token: token}, input)
	require.ErrorIs(t, err, errUploadNotFound)
	token.LocationID = "gone"
	_, err = service.storeClaimedUpload(t.Context(), claimedUpload{token: token}, input)
	require.ErrorIs(t, err, errStoredFileStorageUnavailable)
}

func TestStoreClaimedUploadKeepsTheStagedObjectWhenTheRowFails(t *testing.T) {
	pool := &scriptPool{steps: []dbStep{{op: opExec, err: errors.New("insert failed")}}}
	service, s3, _ := newStoredFileTestService(t, pool)
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	token, _ := uploadTestToken(t, nil)
	putStoredFileTestObject(t, s3, token.Key, "abcd")
	_, err := service.storeClaimedUpload(t.Context(), claimedUpload{token: token}, storedFileCreateInput{Role: "source", SourceKind: "repository_file"})
	require.ErrorContains(t, err, "insert failed")
	_, err = s3.Stat(t.Context(), token.Key)
	require.NoError(t, err, "the upload can be claimed again")
}

func TestUploadClaimFailure(t *testing.T) {
	for _, tc := range []struct {
		err    error
		status int
		code   string
	}{
		{errUploadInvalid, http.StatusBadRequest, "invalid_upload"},
		{errUploadNotFound, http.StatusBadRequest, "upload_not_found"},
		{errUploadAlreadyClaimed, http.StatusConflict, "upload_already_used"},
		{errUploadSizeMismatch, http.StatusBadRequest, "upload_size_mismatch"},
		{fmt.Errorf("%w: gone", errStoredFileStorageUnavailable), http.StatusServiceUnavailable, "object_storage_unavailable"},
	} {
		requireProjectFailure(t, uploadClaimFailure(tc.err), tc.status, tc.code)
	}
	require.Equal(t, errStorageDown, uploadClaimFailure(errStorageDown))
}

func TestStoredFileRoutesWithoutConfiguration(t *testing.T) {
	const read = `{"organizationId":"org_1","storedFileId":"file_1"}`
	mux := http.NewServeMux()
	h := newHandler()
	registerStoredFileRoutes(mux, h)

	t.Setenv("WORKOS_COOKIE_PASSWORD", "")
	rec := callStoredFileRoute(mux, "/internal/stored-files/read", read, "", false)
	require.Equal(t, http.StatusUnauthorized, rec.Code)

	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	rec = callStoredFileRoute(mux, "/internal/stored-files/read", read, "", true)
	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
	require.JSONEq(t, `{"error":"object_storage_unavailable"}`, rec.Body.String())

	h.storedFiles = &storedFileService{pool: &scriptPool{}}
	for path, body := range map[string]string{
		"/internal/stored-files": `{}`,
		"/internal/uploads":      `{"organizationId":"org_1","visitor":"v","purpose":"web_chat_image","filename":"a.png","contentType":"image/png","byteSize":1}`,
	} {
		rec = callStoredFileRoute(mux, path, body, "", true)
		require.Equal(t, http.StatusServiceUnavailable, rec.Code, path)
	}
}

func TestStoredFileRoutesRefuseUnreadableRequests(t *testing.T) {
	mux, pool, _ := newStoredFileRouteTest(t)
	for _, path := range []string{"/internal/stored-files/read", "/internal/stored-files/delete", "/internal/stored-files/download-url", "/internal/uploads", "/internal/uploads/claim"} {
		rec := callStoredFileRoute(mux, path, `{`, "", true)
		require.Equal(t, http.StatusBadRequest, rec.Code, path)
	}
	for name, body := range map[string]string{
		"no boundary":       "",
		"file comes first":  "--b\r\nContent-Disposition: form-data; name=\"file\"; filename=\"a\"\r\n\r\nx\r\n--b--\r\n",
		"no file":           "--b\r\nContent-Disposition: form-data; name=\"metadata\"\r\n\r\n{\"organizationId\":\"org_1\",\"byteSize\":1}\r\n--b--\r\n",
		"metadata not JSON": "--b\r\nContent-Disposition: form-data; name=\"metadata\"\r\n\r\n{\r\n--b--\r\n",
	} {
		contentType := "multipart/form-data; boundary=b"
		if name == "no boundary" {
			contentType = "multipart/form-data"
		}
		rec := callStoredFileRoute(mux, "/internal/stored-files", body, contentType, true)
		require.Equal(t, http.StatusBadRequest, rec.Code, name)
	}
	require.Zero(t, pool.n)
}

func TestStoredFileCreateRouteLimitsTheBody(t *testing.T) {
	mux, pool, _ := newStoredFileRouteTest(t)
	req := httptest.NewRequest(http.MethodPost, "/internal/stored-files", strings.NewReader("x"))
	req.Header.Set(serverCallTokenHeader, serverCallToken())
	req.ContentLength = maxStoredFileCreateBytes * 2
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	require.Equal(t, http.StatusRequestEntityTooLarge, rec.Code)
	require.Zero(t, pool.n)

	// A body without a length is cut off while it is read.
	rec = httptest.NewRecorder()
	writeStoredFileError(rec, httptest.NewRequest(http.MethodPost, "/", nil), fmt.Errorf("put: %w", &http.MaxBytesError{Limit: 1}))
	require.Equal(t, http.StatusRequestEntityTooLarge, rec.Code)
}

func TestStoredFileRoutesReportStorageFailures(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	pool := &scriptPool{steps: []dbStep{storedFileRow(nil, nil, "primary", "k"), storedFileRow(nil, nil, "primary", "k")}}
	h := newHandler()
	h.storedFiles = storedFileServiceOn(t, pool, brokenStore{memory.New()})
	mux := http.NewServeMux()
	registerStoredFileRoutes(mux, h)
	_, uploadID := uploadTestToken(t, nil)

	for _, tc := range []struct{ path, body string }{
		{"/internal/stored-files/read", `{"organizationId":"org_1","storedFileId":"file_1"}`},
		{"/internal/stored-files/download-url", `{"organizationId":"org_1","storedFileId":"file_1"}`},
		{"/internal/stored-files/delete", `{"organizationId":"org_1","storageProvider":"primary","storageKey":"organizations/org_1/x"}`},
		{"/internal/uploads", `{"organizationId":"org_1","visitor":"v","purpose":"web_chat_image","filename":"a.png","contentType":"image/png","byteSize":1}`},
		{"/internal/uploads/claim", `{"uploadId":"` + uploadID + `","organizationId":"org_1","userId":"user_1","purpose":"project_source","projectId":"proj_1","role":"source","sourceKind":"repository_file"}`},
	} {
		rec := callStoredFileRoute(mux, tc.path, tc.body, "", true)
		require.Equal(t, http.StatusBadGateway, rec.Code, tc.path)
		require.JSONEq(t, `{"error":"provider_operation_failed"}`, rec.Body.String(), tc.path)
	}
	require.NoError(t, pool.failed)
}

func TestClaimUploadForServerRefusesASecondClaim(t *testing.T) {
	mux, _, service := newStoredFileRouteTest(t, dbStep{op: opExec, err: &pgconn.PgError{Code: "23505"}})
	token, uploadID := uploadTestToken(t, nil)
	s3, err := service.objects.Resolve("primary")
	require.NoError(t, err)
	putStoredFileTestObject(t, s3, token.Key, "abcd")
	rec := callStoredFileRoute(mux, "/internal/uploads/claim",
		`{"uploadId":"`+uploadID+`","organizationId":"org_1","userId":"user_1","purpose":"project_source","projectId":"proj_1","role":"source","sourceKind":"repository_file"}`, "", true)
	require.Equal(t, http.StatusConflict, rec.Code)
	require.Contains(t, rec.Body.String(), "upload_already_used")
}

// untypedStore forgets content types, as some older objects have none.
type untypedStore struct{ objectstore.Store }

func (s untypedStore) Get(ctx context.Context, key string) (io.ReadCloser, objectstore.Info, error) {
	body, info, err := s.Store.Get(ctx, key)
	info.ContentType = ""
	return body, info, err
}

func TestStoredFileReadRouteFallsBackToTheRowsContentType(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	untyped := storedFileRow(nil, nil, "primary", "k")
	untyped.scan[7] = ""
	objects := memory.New()
	putStoredFileTestObject(t, objects, "k", "data")
	h := newHandler()
	h.storedFiles = storedFileServiceOn(t, &scriptPool{steps: []dbStep{storedFileRow(nil, nil, "primary", "k"), untyped}}, untypedStore{objects})
	mux := http.NewServeMux()
	registerStoredFileRoutes(mux, h)
	for _, want := range []string{"application/json", "application/octet-stream"} {
		rec := callStoredFileRoute(mux, "/internal/stored-files/read", `{"organizationId":"org_1","storedFileId":"file_1"}`, "", true)
		require.Equal(t, http.StatusOK, rec.Code)
		require.Equal(t, want, rec.Header().Get("Content-Type"))
	}
}

func TestStoredFileDownloadURLHandlerFailures(t *testing.T) {
	request := httptest.NewRequest(http.MethodGet, "/?expiresInSeconds=60", nil)
	request.SetPathValue("fileId", "file_1")
	member := projectActor{userID: "user_1", organizationID: "org_1", role: "member"}
	call := func(store objectstore.Store, actor projectActor, steps ...dbStep) error {
		pool := &scriptPool{steps: steps}
		_, _, err := (&projectAPI{pool: pool, storedFiles: storedFileServiceOn(t, pool, store)}).storedFileDownloadURLHandler(request, actor)
		require.NoError(t, pool.failed)
		return err
	}
	down := errors.New("database down")

	require.ErrorIs(t, call(memory.New(), member, dbStep{op: opQueryRow, err: down}), down)
	require.ErrorIs(t, call(memory.New(), member, storedFileRow("proj_1", nil, "primary", "k"), dbStep{op: opQueryRow, err: down}), down)
	require.ErrorIs(t, call(brokenStore{memory.New()}, member, storedFileRow(nil, nil, "primary", "k")), errStorageDown)
	err := call(memory.New(), member, storedFileRow(nil, nil, "primary", "k"))
	requireProjectFailure(t, err, http.StatusServiceUnavailable, "object_storage_unavailable")
	err = call(memory.New(), projectActor{userID: "user_1", organizationID: "org_1", role: "member", vendor: true}, storedFileRow(nil, nil, "primary", "k"))
	requireProjectFailure(t, err, http.StatusNotFound, "file_not_found")
}

// projectFileWorkflow is the web app answering a forwarded file action.
func projectFileWorkflow(t *testing.T, status int, answer string) *[]map[string]any {
	t.Helper()
	var calls []map[string]any
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var call map[string]any
		_ = json.NewDecoder(r.Body).Decode(&call)
		calls = append(calls, call)
		w.WriteHeader(status)
		_, _ = w.Write([]byte(answer))
	}))
	t.Cleanup(server.Close)
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	t.Setenv("HYPERLOCALISE_WEB_INTERNAL_URL", server.URL)
	return &calls
}

func projectFileRequest(body string) *http.Request {
	r := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
	r.SetPathValue("projectId", "proj_1")
	return r
}

// writableBranchSteps are the project access, default branch and branch lookups of a write.
func writableBranchSteps(protected bool) []dbStep {
	now := time.Now()
	return []dbStep{
		{op: opQueryRow, scan: []any{true}},
		{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 0")},
		{op: opQueryRow, scan: []any{"branch_1", "org_1", "proj_1", "main", nil, nil, true, protected, "active", nil, nil, nil, nil, now, now}},
	}
}

func TestProjectFileActionsStoreThenForward(t *testing.T) {
	inserted := dbStep{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 1")}
	deleted := dbStep{op: opExec, tag: pgconn.NewCommandTag("DELETE 1")}
	body := `{"contentBase64":"` + base64.StdEncoding.EncodeToString([]byte("data")) + `","sourcePath":"en.json","locale":"fr","branch":"main"}`
	developer := projectActor{userID: "user_1", organizationID: "org_1", role: "developer"}

	for _, tc := range []struct {
		name, action string
		handler      func(*projectAPI, *http.Request, projectActor) (any, int, error)
		status       int
		answer       string
		after        []dbStep
		kept         bool
		fails        string
	}{
		{"a source upload keeps its file", "upload_file", (*projectAPI).uploadFileHandler, 200, `{"result":{"ok":true}}`, nil, true, ""},
		{"an import keeps its file", "import_translations", (*projectAPI).importTranslationsHandler, 200, `{"result":{"ok":true}}`, nil, true, ""},
		{"a bilingual import removes its file once read", "import_bilingual", (*projectAPI).bilingualImportHandler, 200, `{"result":{"ok":true}}`, []dbStep{deleted}, false, ""},
		{"a refused upload removes its file", "upload_file", (*projectAPI).uploadFileHandler, 400, `{"error":"unsupported_file"}`, []dbStep{deleted}, false, "unsupported_file"},
		{"a failed cleanup does not hide the refusal", "upload_file", (*projectAPI).uploadFileHandler, 400, `{"error":"unsupported_file"}`, []dbStep{{op: opExec, err: errors.New("database down")}}, true, "unsupported_file"},
		{"an unknown outcome keeps the file", "upload_file", (*projectAPI).uploadFileHandler, 500, `{"error":"internal_error"}`, nil, true, "internal_error"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := projectFileWorkflow(t, tc.status, tc.answer)
			pool := &scriptPool{steps: append(append(writableBranchSteps(false), inserted), tc.after...)}
			service, s3, _ := newStoredFileTestService(t, pool)
			result, _, err := tc.handler(&projectAPI{pool: pool, storedFiles: service}, projectFileRequest(body), developer)
			require.NoError(t, pool.failed)
			require.Equal(t, len(pool.steps), pool.n)
			if tc.fails == "" {
				require.NoError(t, err)
				require.Equal(t, map[string]any{"ok": true}, result)
			} else {
				requireProjectFailure(t, err, tc.status, tc.fails)
			}

			require.Len(t, *calls, 1)
			require.Equal(t, tc.action, (*calls)[0]["action"])
			payload := (*calls)[0]["payload"].(map[string]any)
			require.Contains(t, payload["storedFileId"], "file_")
			require.NotContains(t, payload, "contentBase64")
			keys, err := s3.List(t.Context(), "organizations/")
			require.NoError(t, err)
			require.Equal(t, tc.kept, len(keys) == 1)
		})
	}
}

func TestProjectFileActionsStopBeforeForwarding(t *testing.T) {
	calls := projectFileWorkflow(t, 200, `{}`)
	developer := projectActor{userID: "user_1", organizationID: "org_1", role: "developer"}
	call := func(body string, actor projectActor, steps ...dbStep) error {
		pool := &scriptPool{steps: steps}
		service, s3, _ := newStoredFileTestService(t, pool)
		_, _, err := (&projectAPI{pool: pool, storedFiles: service}).uploadFileHandler(projectFileRequest(body), actor)
		require.NoError(t, pool.failed)
		keys, listErr := s3.List(t.Context(), "organizations/")
		require.NoError(t, listErr)
		require.Empty(t, keys)
		return err
	}

	requireForbidden(t, call(`{}`, projectActor{role: "translator"}))
	requireProjectFailure(t, call(`{`, developer, dbStep{op: opQueryRow, scan: []any{true}}), http.StatusBadRequest, "invalid_project_payload")
	requireProjectFailure(t, call(`{"sourcePath":"en.json"}`, developer, writableBranchSteps(true)...), http.StatusConflict, "protected_branch")
	requireProjectFailure(t, call(`{"uploadId":"forged"}`, developer, writableBranchSteps(false)...), http.StatusBadRequest, "invalid_upload")
	requireProjectFailure(t, call(`{"contentBase64":"YQ=="}`, developer, writableBranchSteps(false)...), http.StatusBadRequest, "invalid_request_body")
	require.Empty(t, *calls)
}

func TestStoreProjectFileFromBodyStorageFailures(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	actor := projectActor{userID: "user_1", organizationID: "org_1", role: "developer"}
	content := func() map[string]any { return map[string]any{"contentBase64": "YQ==", "sourcePath": "en.json"} }

	_, err := (&projectAPI{}).storeProjectFileFromBody(t.Context(), actor, "proj_1", content(), projectSourceUploadSpec)
	requireProjectFailure(t, err, http.StatusServiceUnavailable, "object_storage_unavailable")
	api := &projectAPI{storedFiles: &storedFileService{}}
	_, err = api.storeProjectFileFromBody(t.Context(), actor, "proj_1", content(), projectSourceUploadSpec)
	requireProjectFailure(t, err, http.StatusServiceUnavailable, "object_storage_unavailable")

	pool := &scriptPool{steps: []dbStep{{op: opExec, err: &pgconn.PgError{Code: "23505"}}}}
	service, s3, _ := newStoredFileTestService(t, pool)
	token, uploadID := uploadTestToken(t, nil)
	putStoredFileTestObject(t, s3, token.Key, "abcd")
	_, err = (&projectAPI{storedFiles: service}).storeProjectFileFromBody(t.Context(), actor, "proj_1", map[string]any{"uploadId": uploadID}, projectSourceUploadSpec)
	requireProjectFailure(t, err, http.StatusConflict, "upload_already_used")
}

func TestProjectFileMetadata(t *testing.T) {
	source := projectSourceUploadSpec.metadata(map[string]any{"sourcePath": "en.json", "commitSha": "abc", "uploadSurface": "files_page"})
	require.Equal(t, map[string]any{"sourcePath": "en.json", "sourceHash": nil, "commitSha": "abc", "workflowRunId": nil, "uploadSurface": "files_page"}, source)
	translation := translationImportUploadSpec.metadata(map[string]any{"sourcePath": "en.json", "locale": "fr", "branch": "next"})
	require.Equal(t, "next", translation["branch"])
	require.Equal(t, "iris", translation["uploadSurface"])
	bilingual := bilingualImportUploadSpec.metadata(map[string]any{"sourcePath": "en.json", "locale": "fr"})
	require.Equal(t, map[string]any{"sourcePath": "en.json", "targetLocale": "fr", "uploadSurface": "content_editor_bilingual_import"}, bilingual)
}

func TestTranslationImportHandlerReportsFailures(t *testing.T) {
	actor := projectActor{role: "translator", userID: "user_1", organizationID: "org_1"}
	down := errors.New("database down")
	for _, steps := range [][]dbStep{
		{{op: opQueryRow, err: down}},
		{{op: opQueryRow, scan: []any{true}}, {op: opQueryRow, err: down}},
	} {
		_, _, err := (&projectAPI{pool: &scriptPool{steps: steps}}).translationImportHandler(projectFileRequest(""), actor)
		require.ErrorIs(t, err, down)
	}
}

func TestEditorReadsTheSourceFileFromItsRowsProvider(t *testing.T) {
	row := func(provider, key string) []dbStep {
		return []dbStep{{op: opQueryRow, scan: []any{"source_1"}}, {op: opQueryRow, scan: []any{"file_1", provider, key}}}
	}
	read := func(t *testing.T, steps []dbStep, put map[string]string) []byte {
		pool := &scriptPool{steps: steps}
		service, _, blobs := newStoredFileTestService(t, pool)
		for key, body := range put {
			putStoredFileTestObject(t, blobs, key, body)
		}
		api := &editorCatAPI{pool: pool, objects: service.objects}
		content := api.loadLatestHTMLSourceBytes(httptest.NewRequest(http.MethodGet, "/", nil), editorCatActor{organizationID: "org_1"}, editorCatProject{}, "a.html")
		require.NoError(t, pool.failed)
		return content
	}

	require.Equal(t, "<p>", string(read(t, row(storedFileProviderVercelBlob, "k"), map[string]string{"k": "<p>"})))
	require.Nil(t, read(t, row(storedFileProviderVercelBlob, "k"), map[string]string{"k": ""}), "an empty file")
	require.Nil(t, read(t, row(storedFileProviderVercelBlob, "k"), nil), "a missing object")
	require.Nil(t, read(t, row("gone", "k"), nil), "an unconfigured provider")
	require.Nil(t, read(t, []dbStep{{op: opQueryRow, err: errStorageDown}}, nil))
	require.Nil(t, read(t, []dbStep{{op: opQueryRow, scan: []any{"source_1"}}, {op: opQueryRow, err: errStorageDown}}, nil))
}

func TestEditorReportsAnUnconfiguredStore(t *testing.T) {
	service, s3, _ := newStoredFileTestService(t, nil)
	api := &editorCatAPI{objects: service.objects}
	store, err := api.resolveStoredFileStore("primary")
	require.NoError(t, err)
	require.Equal(t, s3, store)
	_, err = api.resolveStoredFileStore("gone")
	var failure *editorCatError
	require.ErrorAs(t, err, &failure)
	require.Equal(t, http.StatusServiceUnavailable, failure.status)
}

func TestNewFilesGoToTheRequestedProvider(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	s3, blobs := signingMemoryStore{memory.New()}, signingMemoryStore{memory.New()}
	base, err := objectstore.NewRegistry("primary", map[string]objectstore.Store{"primary": s3})
	require.NoError(t, err)
	actor := projectActor{userID: "user_1", organizationID: "org_1", role: "developer"}

	for _, tc := range []struct{ fallback, requested, want string }{
		{"primary", "", "primary"},
		{"primary", "vercel_blob", storedFileProviderVercelBlob},
		{storedFileProviderVercelBlob, "", storedFileProviderVercelBlob},
		{storedFileProviderVercelBlob, "s3", "primary"},
	} {
		t.Run(tc.fallback+" default, asked for "+tc.requested, func(t *testing.T) {
			objects, err := objectstore.AddLocation(base, storedFileProviderVercelBlob, blobs, tc.fallback)
			require.NoError(t, err)
			inserted := dbStep{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 1")}
			pool := &scriptPool{steps: []dbStep{inserted, inserted, inserted}}
			service := &storedFileService{pool: pool, objects: objects}
			api := &projectAPI{pool: pool, storedFiles: service}

			// A browser upload stays where it was uploaded once it is claimed.
			result, _, err := api.startUploadHandler(startUploadRequest(t,
				`{"purpose":"conversation_attachment","filename":"a.txt","byteSize":4,"storageProvider":"`+tc.requested+`"}`), actor)
			require.NoError(t, err)
			uploadID := result.(uploadStartResponse).UploadID
			token, err := verifyUploadToken(uploadID, time.Now())
			require.NoError(t, err)
			require.Equal(t, tc.want, token.LocationID)
			store, err := objects.Resolve(token.LocationID)
			require.NoError(t, err)
			putStoredFileTestObject(t, store, token.Key, "data")
			claimed, err := service.claimUpload(t.Context(), uploadID, uploadExpectation{OrganizationID: "org_1", UserID: "user_1", Purpose: uploadPurposeConversation})
			require.NoError(t, err)
			record, err := service.storeClaimedUpload(t.Context(), claimed, storedFileCreateInput{Role: "reference", SourceKind: "upload"})
			require.NoError(t, err)
			require.Equal(t, tc.want, record.StorageProvider)

			h := newHandler()
			h.storedFiles = service
			mux := http.NewServeMux()
			registerStoredFileRoutes(mux, h)
			body, contentType := storedFileCreateBody(t, `{"organizationId":"org_1","role":"output","sourceKind":"job_output","filename":"a","byteSize":4,"storageProvider":"`+tc.requested+`"}`, "data")
			rec := callStoredFileRoute(mux, "/internal/stored-files", body, contentType, true)
			require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), `"storageProvider":"`+tc.want+`"`)

			rec = callStoredFileRoute(mux, "/internal/uploads",
				`{"organizationId":"org_1","visitor":"v","purpose":"web_chat_image","filename":"a.png","contentType":"image/png","byteSize":1,"storageProvider":"`+tc.requested+`"}`, "", true)
			require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
			var started uploadStartResponse
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &started))
			token, err = verifyUploadToken(started.UploadID, time.Now())
			require.NoError(t, err)
			require.Equal(t, tc.want, token.LocationID)

			content := map[string]any{"contentBase64": "YQ==", "sourcePath": "en.json", "storageProvider": tc.requested}
			stored, err := api.storeProjectFileFromBody(t.Context(), actor, "proj_1", content, projectSourceUploadSpec)
			require.NoError(t, err)
			require.Equal(t, tc.want, stored.StorageProvider)
			require.NotContains(t, content, "storageProvider", "the web app does not need it")
			require.NoError(t, pool.failed)
		})
	}
}

func TestWriteLocationRefusesWhatIsNotConfigured(t *testing.T) {
	blobOnly, err := objectstore.AddLocation(nil, storedFileProviderVercelBlob, memory.New(), storedFileProviderVercelBlob)
	require.NoError(t, err)
	_, err = (&storedFileService{objects: blobOnly}).writeLocation("s3")
	requireProjectFailure(t, err, http.StatusServiceUnavailable, "object_storage_unavailable")

	s3Only := storedFileServiceOn(t, nil, memory.New())
	_, err = s3Only.writeLocation("vercel_blob")
	requireProjectFailure(t, err, http.StatusServiceUnavailable, "object_storage_unavailable")
	_, err = s3Only.writeLocation("primary")
	requireProjectFailure(t, err, http.StatusBadRequest, "invalid_storage_provider")
	_, err = (&storedFileService{}).writeLocation("")
	requireProjectFailure(t, err, http.StatusServiceUnavailable, "object_storage_unavailable")

	_, err = s3Only.Create(t.Context(), storedFileCreateInput{LocationID: "gone"})
	require.ErrorIs(t, err, errStoredFileStorageUnavailable)
}
