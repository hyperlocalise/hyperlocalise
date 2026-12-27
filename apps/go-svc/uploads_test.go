package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

func uploadTestToken(t *testing.T, overrides func(*uploadToken)) (uploadToken, string) {
	t.Helper()
	token := uploadToken{
		Version: uploadTokenVersion, Nonce: "11111111-1111-1111-1111-111111111111",
		OrganizationID: "org_1", UserID: "user_1", Purpose: uploadPurposeProjectSource, ProjectID: "proj_1",
		LocationID: "primary", Key: "staged/organizations/org_1/uploads/n/a.json", Size: 4,
		ContentType: "application/json", Filename: "a.json", ExpiresAt: time.Now().Add(time.Hour).Unix(),
	}
	if overrides != nil {
		overrides(&token)
	}
	signed, err := signUploadToken(token)
	require.NoError(t, err)
	return token, signed
}

func TestUploadTokenRoundTripAndTampering(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	token, signed := uploadTestToken(t, nil)

	got, err := verifyUploadToken(signed, time.Now())
	require.NoError(t, err)
	require.Equal(t, token, got)

	payload, signature, _ := strings.Cut(signed, ".")
	_, err = verifyUploadToken(payload+"x."+signature, time.Now())
	require.ErrorIs(t, err, errUploadInvalid)
	_, err = verifyUploadToken(payload, time.Now())
	require.ErrorIs(t, err, errUploadInvalid)

	_, err = verifyUploadToken(signed, time.Now().Add(3*time.Hour))
	require.ErrorIs(t, err, errUploadNotFound)

	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("b", 32))
	_, err = verifyUploadToken(signed, time.Now())
	require.ErrorIs(t, err, errUploadInvalid)
}

func TestUploadFilename(t *testing.T) {
	require.Equal(t, "home.json", uploadFilename("../../locales/home.json"))
	require.Equal(t, "home.json", uploadFilename(`C:\Users\me\home.json`))
	require.Equal(t, "", uploadFilename("  "))
	require.Equal(t, "", uploadFilename("a\nb"))
	require.Len(t, uploadFilename(strings.Repeat("a", 400)+".json"), uploadMaxFilenameLength)

	// 3-byte characters whose cut would land mid-character.
	multibyte := uploadFilename(strings.Repeat("翻", 100) + ".json")
	require.True(t, utf8.ValidString(multibyte))
	require.LessOrEqual(t, len(multibyte), uploadMaxFilenameLength)
	require.True(t, strings.HasSuffix(multibyte, ".json"))
}

func startUploadRequest(t *testing.T, body string) *http.Request {
	t.Helper()
	r := httptest.NewRequest(http.MethodPost, "/v1/orgs/acme/uploads", strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	return r
}

func TestStartUploadHandler(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	developer := projectActor{userID: "user_1", organizationID: "org_1", role: "developer"}
	translator := projectActor{userID: "user_3", organizationID: "org_1", role: "translator"}
	viewer := projectActor{userID: "user_2", organizationID: "org_1", role: "viewer"}

	t.Run("signs a PUT of exactly the declared size for a project the caller can reach", func(t *testing.T) {
		pool := &scriptPool{steps: []dbStep{{op: opQueryRow, scan: []any{true}}}}
		service, _, _ := newStoredFileTestService(t, pool)
		api := &projectAPI{pool: pool, storedFiles: service}

		result, status, err := api.startUploadHandler(startUploadRequest(t,
			`{"purpose":"project_source","filename":"locales/en.json","contentType":"application/json","byteSize":12,"projectId":"proj_1"}`), developer)
		require.NoError(t, err)
		require.Equal(t, http.StatusCreated, status)
		response := result.(uploadStartResponse)
		require.Equal(t, "PUT", response.Upload.Method)
		token, err := verifyUploadToken(response.UploadID, time.Now())
		require.NoError(t, err)
		require.Equal(t, "en.json", token.Filename)
		require.Equal(t, int64(12), token.Size)
		require.Equal(t, "proj_1", token.ProjectID)
		require.True(t, strings.HasPrefix(token.Key, "staged/organizations/org_1/uploads/"), token.Key)
		require.True(t, strings.HasSuffix(response.Upload.URL, token.Key))
		require.NoError(t, pool.failed)
	})

	cases := []struct {
		name   string
		actor  projectActor
		body   string
		status int
		code   string
	}{
		{"unknown purpose", developer, `{"purpose":"nope","filename":"a","byteSize":1}`, 400, "invalid_upload_purpose"},
		{"viewer cannot upload project files", viewer, `{"purpose":"project_source","filename":"a","byteSize":1,"projectId":"p"}`, 403, "forbidden"},
		{"translator cannot upload a translation import", translator, `{"purpose":"translation_import","filename":"a","byteSize":1,"projectId":"p"}`, 403, "forbidden"},
		{"translator cannot upload a bilingual import", translator, `{"purpose":"bilingual_import","filename":"a","byteSize":1,"projectId":"p"}`, 403, "forbidden"},
		{"empty file", developer, `{"purpose":"project_source","filename":"a","byteSize":0,"projectId":"p"}`, 400, "invalid_upload_payload"},
		{"size required", developer, `{"purpose":"project_source","filename":"a","projectId":"p"}`, 400, "invalid_upload_payload"},
		{"negative size", developer, `{"purpose":"project_source","filename":"a","byteSize":-1,"projectId":"p"}`, 400, "invalid_upload_payload"},
		{"too large", developer, `{"purpose":"project_source","filename":"a","byteSize":26214401,"projectId":"p"}`, 413, "file_upload_too_large"},
		{"project required", developer, `{"purpose":"translation_import","filename":"a","byteSize":1}`, 400, "invalid_upload_payload"},
		{"filename required", developer, `{"purpose":"conversation_attachment","filename":" ","byteSize":1}`, 400, "invalid_upload_payload"},
		{"members cannot start a visitor upload", developer, `{"purpose":"web_chat_image","filename":"a.png","contentType":"image/png","byteSize":1}`, 403, "forbidden"},
		{"editor images only", developer, `{"purpose":"editor_image","filename":"a.svg","contentType":"image/svg+xml","byteSize":1}`, 400, "unsupported_upload_type"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			service, _, _ := newStoredFileTestService(t, &scriptPool{})
			api := &projectAPI{pool: &scriptPool{}, storedFiles: service}
			_, _, err := api.startUploadHandler(startUploadRequest(t, tc.body), tc.actor)
			requireProjectFailure(t, err, tc.status, tc.code)
		})
	}

	t.Run("string files may be larger than other project files", func(t *testing.T) {
		for _, tc := range []struct {
			purpose  string
			filename string
			max      int64
		}{
			{uploadPurposeProjectSource, "en.json", 50 << 20},
			{uploadPurposeProjectSource, "EN.XLIFF", 50 << 20},
			{uploadPurposeTranslationImport, "fr.po", 50 << 20},
			{uploadPurposeProjectSource, "en.yaml", 50 << 20},
			{uploadPurposeTranslationImport, "fr.yml", 50 << 20},
			{uploadPurposeProjectSource, "Localizable.xcstrings", 50 << 20},
			{uploadPurposeProjectSource, "guide.docx", 25 << 20},
			{uploadPurposeProjectSource, "json", 25 << 20},
			{uploadPurposeBilingualImport, "fr.xliff", 25 << 20},
			{uploadPurposeJobReference, "en.json", 25 << 20},
		} {
			rule := uploadPurposeRules[tc.purpose]
			_, _, err := checkUploadFile(rule, tc.filename, "", tc.max)
			require.NoError(t, err, "%s %s", tc.purpose, tc.filename)
			_, _, err = checkUploadFile(rule, tc.filename, "", tc.max+1)
			requireProjectFailure(t, err, http.StatusRequestEntityTooLarge, "file_upload_too_large")
		}
	})

	t.Run("a project the caller cannot reach is not found", func(t *testing.T) {
		pool := &scriptPool{steps: []dbStep{{op: opQueryRow, scan: []any{false}}}}
		service, _, _ := newStoredFileTestService(t, pool)
		api := &projectAPI{pool: pool, storedFiles: service}
		_, _, err := api.startUploadHandler(startUploadRequest(t,
			`{"purpose":"project_source","filename":"a.json","byteSize":1,"projectId":"proj_other"}`), developer)
		requireProjectFailure(t, err, http.StatusNotFound, "project_not_found")
	})
}

func TestClaimAndStoreUpload(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	expect := uploadExpectation{OrganizationID: "org_1", UserID: "user_1", Purpose: uploadPurposeProjectSource, ProjectID: "proj_1"}

	t.Run("stores the staged object under its file key and removes the staged copy", func(t *testing.T) {
		pool := &scriptPool{steps: []dbStep{{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 1")}}}
		service, s3, _ := newStoredFileTestService(t, pool)
		token, uploadID := uploadTestToken(t, nil)
		putStoredFileTestObject(t, s3, token.Key, `{"a"}`[:4])

		claimed, err := service.claimUpload(t.Context(), uploadID, expect)
		require.NoError(t, err)
		record, err := service.storeClaimedUpload(t.Context(), claimed, storedFileCreateInput{Role: "source", SourceKind: "repository_file"})
		require.NoError(t, err)
		require.NoError(t, pool.failed)
		require.Equal(t, "file_"+token.Nonce, record.ID)
		require.Equal(t, "user_1", *record.CreatedByUserID)
		require.Equal(t, "proj_1", *record.ProjectID)
		require.Equal(t, "a.json", record.Filename)
		require.True(t, strings.HasPrefix(record.StorageKey, "organizations/org_1/projects/proj_1/files/"+record.ID+"-"), record.StorageKey)

		body, _, err := s3.Get(t.Context(), record.StorageKey)
		require.NoError(t, err)
		content, _ := io.ReadAll(body)
		require.Equal(t, `{"a"`, string(content))
		_, err = s3.Stat(t.Context(), token.Key)
		require.ErrorIs(t, err, objectstore.ErrNotFound)

		// The staged copy is gone, so the same upload cannot be stored twice.
		_, err = service.claimUpload(t.Context(), uploadID, expect)
		require.ErrorIs(t, err, errUploadNotFound)
	})

	t.Run("a racing second claim fails on the stored file id", func(t *testing.T) {
		pool := &scriptPool{steps: []dbStep{{op: opExec, err: &pgconn.PgError{Code: "23505"}}}}
		service, s3, _ := newStoredFileTestService(t, pool)
		token, uploadID := uploadTestToken(t, nil)
		putStoredFileTestObject(t, s3, token.Key, "abcd")

		claimed, err := service.claimUpload(t.Context(), uploadID, expect)
		require.NoError(t, err)
		_, err = service.storeClaimedUpload(t.Context(), claimed, storedFileCreateInput{Role: "source", SourceKind: "repository_file"})
		require.ErrorIs(t, err, errUploadAlreadyClaimed)
		// The losing attempt keeps the staged object for the winner and leaves no stray copy.
		keys, err := s3.List(t.Context(), "organizations/")
		require.NoError(t, err)
		require.Empty(t, keys)
	})

	t.Run("rejects an upload made for something else", func(t *testing.T) {
		service, s3, _ := newStoredFileTestService(t, nil)
		token, uploadID := uploadTestToken(t, nil)
		putStoredFileTestObject(t, s3, token.Key, "abcd")
		for _, other := range []uploadExpectation{
			{OrganizationID: "org_2", UserID: "user_1", Purpose: expect.Purpose, ProjectID: "proj_1"},
			{OrganizationID: "org_1", UserID: "user_2", Purpose: expect.Purpose, ProjectID: "proj_1"},
			{OrganizationID: "org_1", UserID: "user_1", Purpose: uploadPurposeTranslationImport, ProjectID: "proj_1"},
			{OrganizationID: "org_1", UserID: "user_1", Purpose: expect.Purpose, ProjectID: "proj_2"},
		} {
			_, err := service.claimUpload(t.Context(), uploadID, other)
			require.ErrorIs(t, err, errUploadInvalid)
		}
	})

	t.Run("rejects an object of another size and one that never arrived", func(t *testing.T) {
		service, s3, _ := newStoredFileTestService(t, nil)
		token, uploadID := uploadTestToken(t, nil)
		_, err := service.claimUpload(t.Context(), uploadID, expect)
		require.ErrorIs(t, err, errUploadNotFound)

		putStoredFileTestObject(t, s3, token.Key, "abcdef")
		_, err = service.claimUpload(t.Context(), uploadID, expect)
		require.ErrorIs(t, err, errUploadSizeMismatch)
	})
}

func TestClaimUploadForServerRoute(t *testing.T) {
	mux, pool, service := newStoredFileRouteTest(t, dbStep{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 1")})
	token, uploadID := uploadTestToken(t, func(token *uploadToken) {
		token.Purpose = uploadPurposeConversation
		token.ProjectID = ""
	})
	s3, err := service.objects.Resolve("primary")
	require.NoError(t, err)
	putStoredFileTestObject(t, s3, token.Key, "abcd")

	body := `{"uploadId":"` + uploadID + `","organizationId":"org_1","userId":"user_1","purpose":"conversation_attachment","role":"reference","sourceKind":"upload"}`
	rec := callStoredFileRoute(mux, "/internal/uploads/claim", body, "", true)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.NoError(t, pool.failed)
	var result struct {
		File struct {
			ID string `json:"id"`
		} `json:"file"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &result))
	require.Equal(t, "file_"+token.Nonce, result.File.ID)

	rec = callStoredFileRoute(mux, "/internal/uploads/claim", body, "", true)
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "upload_not_found")
}

func TestVisitorUploadRoutes(t *testing.T) {
	start := func(contentType, size string) string {
		return `{"organizationId":"org_1","visitor":"web-chat:a:v1","purpose":"web_chat_image","filename":"a.png","contentType":"` + contentType + `","byteSize":` + size + `}`
	}
	claim := func(uploadID, who string) string {
		return `{"uploadId":"` + uploadID + `","organizationId":"org_1",` + who + `,"purpose":"web_chat_image","role":"asset","sourceKind":"chat_upload"}`
	}

	t.Run("only the visitor it was signed for can claim it, and the file has no uploader", func(t *testing.T) {
		mux, pool, service := newStoredFileRouteTest(t, dbStep{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 1")})
		rec := callStoredFileRoute(mux, "/internal/uploads", start("image/png", "4"), "", true)
		require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
		var started uploadStartResponse
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &started))
		token, err := verifyUploadToken(started.UploadID, time.Now())
		require.NoError(t, err)
		require.Empty(t, token.UserID)
		require.NotContains(t, token.VisitorHash, "v1")
		s3, err := service.objects.Resolve("primary")
		require.NoError(t, err)
		putStoredFileTestObject(t, s3, token.Key, "abcd")

		for _, who := range []string{`"visitor":"web-chat:a:v2"`, `"userId":"user_1"`, `"userId":""`} {
			rec = callStoredFileRoute(mux, "/internal/uploads/claim", claim(started.UploadID, who), "", true)
			require.Equal(t, http.StatusBadRequest, rec.Code, who)
			require.Contains(t, rec.Body.String(), "invalid_upload")
		}

		claimed, err := service.claimUpload(t.Context(), started.UploadID, uploadExpectation{
			OrganizationID: "org_1", Visitor: "web-chat:a:v1", Purpose: uploadPurposeWebChatImage,
		})
		require.NoError(t, err)
		record, err := service.storeClaimedUpload(t.Context(), claimed, storedFileCreateInput{Role: "asset", SourceKind: "chat_upload"})
		require.NoError(t, err)
		require.Nil(t, record.CreatedByUserID)
		require.Nil(t, record.ProjectID)
		require.NoError(t, pool.failed)
	})

	t.Run("refuses files the chat does not take", func(t *testing.T) {
		mux, _, _ := newStoredFileRouteTest(t)
		for _, tc := range []struct {
			body   string
			status int
		}{
			{start("image/svg+xml", "4"), http.StatusBadRequest},
			{start("image/png", "0"), http.StatusBadRequest},
			{start("image/png", "10485761"), http.StatusRequestEntityTooLarge},
			{strings.Replace(start("image/png", "4"), "web_chat_image", "project_source", 1), http.StatusBadRequest},
			{strings.Replace(start("image/png", "4"), "web-chat:a:v1", " ", 1), http.StatusBadRequest},
		} {
			rec := callStoredFileRoute(mux, "/internal/uploads", tc.body, "", true)
			require.Equal(t, tc.status, rec.Code, tc.body)
		}
	})
}
