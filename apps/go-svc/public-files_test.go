package main

import (
	"bytes"
	"context"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// publicUploadForm builds a POST /v1/files body: fields, and a file part when content is not nil.
func publicUploadForm(t *testing.T, fields map[string]string, filename string, content []byte) (*bytes.Buffer, string) {
	t.Helper()
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	for name, value := range fields {
		require.NoError(t, writer.WriteField(name, value))
	}
	if content != nil {
		part, err := writer.CreateFormFile("file", filename)
		require.NoError(t, err)
		_, err = part.Write(content)
		require.NoError(t, err)
	}
	require.NoError(t, writer.Close())
	return &body, writer.FormDataContentType()
}

func publicUploadRequest(t *testing.T, fields map[string]string, filename string, content []byte) *http.Request {
	t.Helper()
	body, contentType := publicUploadForm(t, fields, filename, content)
	req := httptest.NewRequest(http.MethodPost, "/v1/files", body)
	req.Header.Set("Content-Type", contentType)
	return req
}

func TestReadPublicSourceUpload(t *testing.T) {
	t.Run("reads the fields and the file, and treats blank fields as missing", func(t *testing.T) {
		req := publicUploadRequest(t, map[string]string{
			"projectId": " proj_1 ", "sourcePath": "locales/en.json", "commitSha": "", "workflowRunId": "  ",
			"keepApproved": "true", "branch": "main", "somethingElse": "ignored",
		}, "en.json", []byte(`{"a":"b"}`))
		upload, err := readPublicSourceUpload(req)
		require.NoError(t, err)
		require.Equal(t, "proj_1", upload.projectID)
		require.Equal(t, "locales/en.json", upload.sourcePath)
		require.Empty(t, upload.commitSHA)
		require.Empty(t, upload.workflowRunID)
		require.True(t, upload.keepApproved)
		require.False(t, upload.deleteMissingKeys)
		require.Equal(t, "main", upload.branch)
		require.Equal(t, "en.json", upload.filename)
		require.Equal(t, "application/octet-stream", upload.contentType)
		require.Equal(t, []byte(`{"a":"b"}`), upload.content)
	})

	for name, req := range map[string]*http.Request{
		"no file":              publicUploadRequest(t, map[string]string{"projectId": "p", "sourcePath": "a.json"}, "", nil),
		"an empty file":        publicUploadRequest(t, map[string]string{"projectId": "p", "sourcePath": "a.json"}, "a.json", []byte{}),
		"no project":           publicUploadRequest(t, map[string]string{"sourcePath": "a.json"}, "a.json", []byte("x")),
		"a blank source path":  publicUploadRequest(t, map[string]string{"projectId": "p", "sourcePath": " "}, "a.json", []byte("x")),
		"a bad keepApproved":   publicUploadRequest(t, map[string]string{"projectId": "p", "sourcePath": "a.json", "keepApproved": "yes"}, "a.json", []byte("x")),
		"a too long locale":    publicUploadRequest(t, map[string]string{"projectId": "p", "sourcePath": "a.json", "sourceLocale": strings.Repeat("x", 33)}, "a.json", []byte("x")),
		"not multipart at all": httptest.NewRequest(http.MethodPost, "/v1/files", strings.NewReader(`{"projectId":"p"}`)),
	} {
		t.Run("refuses "+name, func(t *testing.T) {
			_, err := readPublicSourceUpload(req)
			require.ErrorIs(t, err, errPublicUploadInvalid)
		})
	}

	t.Run("refuses a file over 25 MiB", func(t *testing.T) {
		req := publicUploadRequest(t, map[string]string{"projectId": "p", "sourcePath": "a.json"}, "a.json", make([]byte, publicUploadFileBytes+1))
		_, err := readPublicSourceUpload(req)
		require.ErrorIs(t, err, errPublicUploadTooLarge)
	})
}

func TestVariantDownloadName(t *testing.T) {
	require.Equal(t, "guide-de-DE.docx", variantDownloadName("docs/guide.docx", "de-DE"))
	require.Equal(t, "hero-fr.png", variantDownloadName("img/hero-fr.png", "fr"))
	require.Equal(t, "README-fr", variantDownloadName("README", "fr"))
}

func TestIsPublicMedia(t *testing.T) {
	require.True(t, isPublicMedia(true, "image/PNG"))
	require.True(t, isPublicMedia(true, "video/mp4"))
	require.False(t, isPublicMedia(true, "application/pdf"))
	require.False(t, isPublicMedia(false, "image/png"))
}

func TestPublicFilesRegister(t *testing.T) {
	mux := http.NewServeMux()
	// Registered beside the other public routes, as main.go does: the patterns must not clash.
	(&publicJobsAPI{auth: &publicAPIAuth{}}).register(mux)
	(&publicJobWritesAPI{auth: &publicAPIAuth{}}).register(mux)
	(&publicFilesAPI{auth: &publicAPIAuth{}}).register(mux)

	for _, route := range []struct{ method, path string }{
		{http.MethodPost, "/v1/files"},
		{http.MethodGet, "/v1/files/file_1/download"},
		{http.MethodGet, "/v1/projects/proj_1/files/download?sourcePath=a.png&locale=fr"},
		{http.MethodGet, "/v1/projects/proj_1/images/download?sourcePath=a.png&locale=fr"},
		{http.MethodPost, "/v1/projects/proj_1/files/translation-source"},
	} {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest(route.method, route.path, nil))
		requirePublicAPIError(t, rec, http.StatusUnauthorized, "unauthorized", "Authentication required")
		require.Equal(t, "no-store", rec.Header().Get("Cache-Control"), route.path)
	}

	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/media/file_1", nil))
	require.Equal(t, http.StatusServiceUnavailable, rec.Code, "media needs no credential, only storage")
}

func publicFileCall(api *publicFilesAPI, fn publicFileHandler, principal publicAPIPrincipal, req *http.Request) *httptest.ResponseRecorder {
	req = req.WithContext(context.WithValue(req.Context(), publicAPIPrincipalKey{}, principal))
	rec := httptest.NewRecorder()
	api.handle(fn).ServeHTTP(rec, req)
	return rec
}

func TestPublicTranslationSourceBody(t *testing.T) {
	api := &publicFilesAPI{auth: &publicAPIAuth{}, projects: &projectAPI{pool: noRowsPool{}}}
	admin := publicAPIPrincipal{OrganizationID: "org", UserID: "user", Role: "admin", Kind: publicauth.KindPAT}
	send := func(principal publicAPIPrincipal, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, "/v1/projects/proj_1/files/translation-source", strings.NewReader(body))
		req.SetPathValue("projectId", "proj_1")
		return publicFileCall(api, api.sendTranslationAsSource, principal, req)
	}

	for name, body := range map[string]string{
		"no destination":     `{"sourcePath":"a.json"}`,
		"an unknown field":   `{"sourcePath":"a.json","destinationProjectId":"proj_2","locale":"fr"}`,
		"a bad version":      `{"sourcePath":"a.json","destinationProjectId":"proj_2","replaceVersionId":"v1"}`,
		"a blank sourcePath": `{"sourcePath":" ","destinationProjectId":"proj_2"}`,
		"not JSON":           `sourcePath=a.json`,
	} {
		t.Run("refuses "+name, func(t *testing.T) {
			rec := send(admin, body)
			require.Equal(t, http.StatusBadRequest, rec.Code)
			require.JSONEq(t, `{"error":"invalid_translation_as_source_payload","message":"Invalid request body"}`, rec.Body.String())
		})
	}

	t.Run("needs a role that may change projects", func(t *testing.T) {
		translator := admin
		translator.Role = "translator"
		rec := send(translator, `{"sourcePath":"a.json","destinationProjectId":"proj_2"}`)
		require.Equal(t, http.StatusForbidden, rec.Code)
		require.JSONEq(t, `{"error":"forbidden","message":"Missing required role permission: projects:write"}`, rec.Body.String())
	})

	t.Run("answers project_not_found for a project they cannot open", func(t *testing.T) {
		rec := send(admin, `{"sourcePath":"a.json","destinationProjectId":"proj_2"}`)
		require.Equal(t, http.StatusNotFound, rec.Code)
		require.JSONEq(t, `{"error":"project_not_found"}`, rec.Body.String())
	})
}

func TestPublicFileUploadNeedsARoleThatMayChangeProjects(t *testing.T) {
	api := &publicFilesAPI{auth: &publicAPIAuth{}, projects: &projectAPI{pool: noRowsPool{}}}
	upload := func(role string) *httptest.ResponseRecorder {
		principal := publicAPIPrincipal{
			OrganizationID: "org_1", UserID: "user_1", Role: role,
			CredentialID: "key_1", Kind: publicauth.KindPAT, Permissions: []string{"files:write"},
		}
		return publicFileCall(api, api.upload, principal, publicUploadRequest(t, map[string]string{
			"projectId": "proj_1", "sourcePath": "locales/en.json",
		}, "en.json", []byte("{}")))
	}
	for _, role := range []string{"translator", "reviewer"} {
		rec := upload(role)
		require.Equal(t, http.StatusForbidden, rec.Code, role)
		require.JSONEq(t, `{"error":"forbidden","message":"Missing required role permission: projects:write"}`, rec.Body.String())
	}
	// These roles get as far as looking for the project, which this pool does not have.
	for _, role := range []string{"developer", "localization_manager", "admin"} {
		require.Equal(t, http.StatusNotFound, upload(role).Code, role)
	}
}

// The tests below use the database: they run in CI.

type publicFilesFixture struct {
	scope   *testenv.Scope
	api     *publicFilesAPI
	admin   publicAPIPrincipal
	objects *objectstore.Registry
}

func newPublicFilesFixture(t *testing.T) publicFilesFixture {
	t.Helper()
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	registry, err := objectstore.NewRegistry("primary", map[string]objectstore.Store{"primary": memory.New()})
	require.NoError(t, err)
	projects := &projectAPI{
		pool: scope.Pool, membership: scope.Membership("admin"),
		storedFiles: &storedFileService{pool: scope.Pool, objects: registry},
	}
	return publicFilesFixture{
		scope: scope, objects: registry,
		api: &publicFilesAPI{auth: &publicAPIAuth{}, projects: projects},
		admin: publicAPIPrincipal{
			OrganizationID: scope.OrganizationID, UserID: scope.UserID, Role: "admin",
			CredentialID: "key_1", Kind: publicauth.KindPAT, Permissions: []string{"files:read", "files:write"},
		},
	}
}

func TestPublicFileUploadAndDownload(t *testing.T) {
	t.Run("uploads a source file to a native project and downloads it", func(t *testing.T) {
		calls := captureJobActions(t, nil)
		f := newPublicFilesFixture(t)

		rec := publicFileCall(f.api, f.api.upload, f.admin, publicUploadRequest(t, map[string]string{
			"projectId": f.scope.ProjectID, "sourcePath": "locales/en.json", "commitSha": "",
		}, "en.json", []byte(`{"hello":"Hello"}`)))
		require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
		file := decodePublicJobWrite(t, rec)["file"].(map[string]any)
		require.Equal(t, "native", file["destination"])
		require.Equal(t, "en.json", file["filename"])
		require.EqualValues(t, len(`{"hello":"Hello"}`), file["byteSize"])
		fileID := file["id"].(string)

		var surface string
		var uploadedBy *string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
            select upload_surface, uploaded_by_user_id::text from repository_source_file_versions where id = $1`,
			file["sourceFileVersionId"]).Scan(&surface, &uploadedBy))
		require.Equal(t, "public_api", surface)
		require.Nil(t, uploadedBy, "an API key's upload is the key's")
		require.Len(t, calls.all(), 1, "reading the file's strings starts")

		req := httptest.NewRequest(http.MethodGet, "/v1/files/"+fileID+"/download", nil)
		req.SetPathValue("fileId", fileID)
		rec = publicFileCall(f.api, f.api.downloadStoredFile, f.admin, req)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Equal(t, `{"hello":"Hello"}`, rec.Body.String())
		require.Equal(t, "attachment; filename*=UTF-8''en.json", rec.Header().Get("Content-Disposition"))
		require.Equal(t, "default-src 'none'; sandbox;", rec.Header().Get("Content-Security-Policy"))
		require.Equal(t, "noopen", rec.Header().Get("X-Download-Options"))
	})

	t.Run("refuses a file for an archived project", func(t *testing.T) {
		calls := captureJobActions(t, nil)
		f := newPublicFilesFixture(t)
		_, err := f.scope.Pool.Exec(t.Context(), `update projects set is_active = false where id = $1`, f.scope.ProjectID)
		require.NoError(t, err)
		rec := publicFileCall(f.api, f.api.upload, f.admin, publicUploadRequest(t, map[string]string{
			"projectId": f.scope.ProjectID, "sourcePath": "locales/en.json",
		}, "en.json", []byte(`{}`)))
		require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "project_archived")
		require.Empty(t, calls.all())
	})

	t.Run("refuses an unsupported file, a missing project and an unknown file", func(t *testing.T) {
		f := newPublicFilesFixture(t)
		rec := publicFileCall(f.api, f.api.upload, f.admin, publicUploadRequest(t, map[string]string{
			"projectId": f.scope.ProjectID, "sourcePath": "bin/app.exe",
		}, "app.exe", []byte("x")))
		require.Equal(t, http.StatusBadRequest, rec.Code)
		require.JSONEq(t, `{"error":"unsupported_translation_source_file","details":{"filename":"bin/app.exe"}}`, rec.Body.String())

		rec = publicFileCall(f.api, f.api.upload, f.admin, publicUploadRequest(t, map[string]string{
			"projectId": "proj_missing", "sourcePath": "a.json",
		}, "a.json", []byte("{}")))
		require.Equal(t, http.StatusNotFound, rec.Code)
		require.JSONEq(t, `{"error":"project_not_found"}`, rec.Body.String())

		req := httptest.NewRequest(http.MethodGet, "/v1/files/file_missing/download", nil)
		req.SetPathValue("fileId", "file_missing")
		rec = publicFileCall(f.api, f.api.downloadStoredFile, f.admin, req)
		require.Equal(t, http.StatusNotFound, rec.Code)
		require.JSONEq(t, `{"error":"file_not_found"}`, rec.Body.String())
	})

	t.Run("downloads a stored file on an external-TMS project", func(t *testing.T) {
		f := newPublicFilesFixture(t)
		externalProject := f.mustProviderProject(t)
		record, err := f.api.projects.storedFiles.Create(t.Context(), storedFileCreateInput{
			OrganizationID: f.scope.OrganizationID, ProjectID: &externalProject, Role: "output", SourceKind: "job_output",
			Filename: "fr.json", ContentType: "application/json", Body: strings.NewReader(`{"hello":"Bonjour"}`), Size: 19,
		})
		require.NoError(t, err)

		req := httptest.NewRequest(http.MethodGet, "/v1/files/"+record.ID+"/download", nil)
		req.SetPathValue("fileId", record.ID)
		rec := publicFileCall(f.api, f.api.downloadStoredFile, f.admin, req)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Equal(t, `{"hello":"Bonjour"}`, rec.Body.String())
	})

	t.Run("holds job outputs and saved files back until the project may deliver them", func(t *testing.T) {
		f := newPublicFilesFixture(t)
		exec := func(sql string, args ...any) {
			t.Helper()
			_, err := f.scope.Pool.Exec(t.Context(), sql, args...)
			require.NoError(t, err)
		}
		versionID := mustRepositoryFileVersion(t, f.api.projects, f.scope.OrganizationID, f.scope.ProjectID, "hero.png", "hero.png", time.Now().Add(-time.Hour))
		record, err := f.api.projects.storedFiles.Create(t.Context(), storedFileCreateInput{
			OrganizationID: f.scope.OrganizationID, ProjectID: &f.scope.ProjectID, Role: "output", SourceKind: "job_output",
			Filename: "hero-fr.png", ContentType: "image/png", Body: strings.NewReader("png"), Size: 3,
		})
		require.NoError(t, err)
		exec(`
            insert into project_image_variants (organization_id, project_id, repository_source_file_id, source_path,
                target_locale, stored_file_id, status, created_at, updated_at)
            select $1, $2, v.repository_source_file_id, 'hero.png', 'fr', $3, 'needs_review',
                now() - interval '50 minutes', now() - interval '50 minutes'
            from repository_source_file_versions v where v.id = $4`,
			f.scope.OrganizationID, f.scope.ProjectID, record.ID, versionID)
		setRequirement := func(requirement string) {
			t.Helper()
			exec(`update projects set delivery_requirement = $2 where id = $1`, f.scope.ProjectID, requirement)
		}
		image := func() int {
			req := httptest.NewRequest(http.MethodGet, "/v1/projects/"+f.scope.ProjectID+"/images/download?sourcePath=hero.png&locale=fr", nil)
			req.SetPathValue("projectId", f.scope.ProjectID)
			return publicFileCall(f.api, f.api.downloadImageVariant, f.admin, req).Code
		}
		output := func() *httptest.ResponseRecorder {
			req := httptest.NewRequest(http.MethodGet, "/v1/files/"+record.ID+"/download", nil)
			req.SetPathValue("fileId", record.ID)
			return publicFileCall(f.api, f.api.downloadStoredFile, f.admin, req)
		}
		task := func(minutesAgo int, kind, step string, after *string) string {
			t.Helper()
			var owner string
			require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
                insert into users (workos_user_id, email) values ($1, $1 || '@example.com') returning id`,
				uuid.NewString()).Scan(&owner))
			t.Cleanup(func() { _, _ = f.scope.Pool.Exec(context.Background(), `delete from users where id = $1`, owner) })
			jobID := "job_" + uuid.NewString()
			exec(`
                insert into jobs (id, organization_id, project_id, kind, status, owner_user_id, assignee_type, completed_at, input_payload, after_job_id)
                values ($1, $2, $3, $7::job_kind, 'succeeded', $4, 'user', now() - make_interval(mins => $5),
                    jsonb_build_object('targetLocales', jsonb_build_array('fr'), 'metadata', jsonb_build_object('workflowTaskStep', $6::text)), $8)`,
				jobID, f.scope.OrganizationID, f.scope.ProjectID, owner, minutesAgo, step, kind, after)
			exec(`insert into translation_job_details (job_id, type, source_file_version_id) values ($1, 'file', $2)`, jobID, versionID)
			return jobID
		}

		require.Equal(t, http.StatusOK, image(), "as before, whatever its review status")
		require.Equal(t, http.StatusOK, output().Code)

		setRequirement("approved")
		require.Equal(t, http.StatusNotFound, image())
		held := output()
		require.Equal(t, http.StatusConflict, held.Code)
		require.Contains(t, held.Body.String(), `"translations_need_review"`)
		exec(`update project_image_variants set status = 'approved', reviewed_at = now() - interval '40 minutes' where stored_file_id = $1`, record.ID)
		require.Equal(t, http.StatusOK, image())

		setRequirement("two_reviews")
		task(30, "proofread", "proofread", nil)
		aiJob := task(28, "translation", "", nil)
		task(25, "proofread", "edit", &aiJob)
		require.Equal(t, http.StatusNotFound, image(), "a post-edit of AI work is no review")
		translated := task(24, "translation", "translate", nil)
		task(20, "proofread", "edit", &translated)
		require.Equal(t, http.StatusOK, image(), "an edit of another person's translation is one")

		exec(`update project_image_variants set reviewed_at = now() - interval '10 minutes' where stored_file_id = $1`, record.ID)
		require.Equal(t, http.StatusNotFound, image(), "a change approved after the last review waits for one more")
		require.Equal(t, http.StatusConflict, output().Code, "the job's own file is never the reviewed one")
	})

	t.Run("answers not found for a variant that was never saved", func(t *testing.T) {
		f := newPublicFilesFixture(t)
		req := httptest.NewRequest(http.MethodGet, "/v1/projects/"+f.scope.ProjectID+"/images/download?sourcePath=hero.png&locale=fr&branch=main", nil)
		req.SetPathValue("projectId", f.scope.ProjectID)
		rec := publicFileCall(f.api, f.api.downloadImageVariant, f.admin, req)
		require.Equal(t, http.StatusNotFound, rec.Code)
		require.Equal(t, "image_variant_not_found", decodePublicJobWrite(t, rec)["error"])

		req = httptest.NewRequest(http.MethodGet, "/v1/projects/"+f.scope.ProjectID+"/files/download?locale=fr", nil)
		req.SetPathValue("projectId", f.scope.ProjectID)
		rec = publicFileCall(f.api, f.api.downloadFileVariant, f.admin, req)
		require.Equal(t, http.StatusBadRequest, rec.Code)
		require.JSONEq(t, `{"error":"invalid_image_payload"}`, rec.Body.String())
	})
}

// mustProviderProject seeds a project whose files a Crowdin project keeps.
func (f publicFilesFixture) mustProviderProject(t *testing.T) string {
	t.Helper()
	id := "ext:crowdin:" + uuid.NewString()
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into projects (id, organization_id, name, identifier, source, external_provider_kind, external_project_id)
        values ($1, $2, 'Crowdin', $3, 'external_tms', 'crowdin', $4)`,
		id, f.scope.OrganizationID, "PEXT"+strings.ToUpper(uuid.NewString()[:6]), uuid.NewString())
	require.NoError(t, err)
	return id
}

func TestPublicFileUploadToProvider(t *testing.T) {
	send := func(t *testing.T, f publicFilesFixture, principal publicAPIPrincipal, projectID string) *httptest.ResponseRecorder {
		return publicFileCall(f.api, f.api.upload, principal, publicUploadRequest(t, map[string]string{
			"projectId": projectID, "sourcePath": "locales/en.json", "branch": "release", "sourceLocale": "en",
			"commitSha": "abc123", "workflowRunId": " ",
		}, "en.json", []byte(`{"hello":"Hello"}`)))
	}
	// The provider keeps the file, so nothing of it may stay here.
	requireNoStoredFile := func(t *testing.T, f publicFilesFixture, projectID string) {
		t.Helper()
		var count int
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select count(*) from stored_files where project_id = $1`, projectID).Scan(&count))
		require.Zero(t, count)
	}

	t.Run("hands the file to the web app and keeps no copy", func(t *testing.T) {
		calls := projectFileWorkflow(t, http.StatusOK, `{"result":{"file":{"id":"42","filename":"en.json"}}}`)
		f := newPublicFilesFixture(t)
		projectID := f.mustProviderProject(t)

		rec := send(t, f, f.admin, projectID)
		require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"file":{"id":"42","filename":"en.json","destination":"external_tms"}}`, rec.Body.String())

		require.Len(t, *calls, 1)
		require.Equal(t, "tms_source_upload", (*calls)[0]["action"])
		payload := jobActionPayload(t, (*calls)[0])
		require.NotEmpty(t, payload["storedFileId"])
		delete(payload, "storedFileId")
		require.Equal(t, map[string]any{
			"organizationId": f.scope.OrganizationID, "userId": f.scope.UserID, "projectId": projectID,
			"sourcePath": "locales/en.json", "branch": "release", "sourceLocale": "en", "commitSha": "abc123",
			"workflowRunId": nil, "sourceHash": nil, "format": nil, "apiKeyId": "key_1",
		}, payload)
		requireNoStoredFile(t, f, projectID)
	})

	t.Run("names no API key for an agent's upload", func(t *testing.T) {
		calls := projectFileWorkflow(t, http.StatusOK, `{"result":{"file":{"id":"42"}}}`)
		f := newPublicFilesFixture(t)
		agent := f.admin
		agent.Kind = publicauth.KindAgent

		rec := send(t, f, agent, f.mustProviderProject(t))
		require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
		require.Len(t, *calls, 1)
		require.Nil(t, jobActionPayload(t, (*calls)[0])["apiKeyId"])
	})

	t.Run("passes the provider's refusal on and keeps no copy", func(t *testing.T) {
		projectFileWorkflow(t, http.StatusConflict, `{"error":"provider_branch_not_found","message":"No such branch"}`)
		f := newPublicFilesFixture(t)
		projectID := f.mustProviderProject(t)

		rec := send(t, f, f.admin, projectID)
		require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"error":"provider_branch_not_found","message":"No such branch"}`, rec.Body.String())
		requireNoStoredFile(t, f, projectID)
	})

	t.Run("does not report success for an answer without a file", func(t *testing.T) {
		projectFileWorkflow(t, http.StatusOK, `{"result":{}}`)
		f := newPublicFilesFixture(t)
		projectID := f.mustProviderProject(t)

		rec := send(t, f, f.admin, projectID)
		require.Equal(t, http.StatusInternalServerError, rec.Code, rec.Body.String())
		require.Equal(t, "internal_error", decodePublicJobWrite(t, rec)["error"])
		requireNoStoredFile(t, f, projectID)
	})
}

// translationSourceFixture is a project to send from and a French one to send to, with the file
// the web app built for it.
type translationSourceFixture struct {
	publicFilesFixture
	destination, builtFile string
}

func newTranslationSourceFixture(t *testing.T) translationSourceFixture {
	t.Helper()
	f := translationSourceFixture{publicFilesFixture: newPublicFilesFixture(t), destination: "proj_" + uuid.NewString()}
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into projects (id, organization_id, name, identifier, source, source_locale)
        values ($1, $2, 'French', $3, 'native', 'fr')`,
		f.destination, f.scope.OrganizationID, "PFR"+strings.ToUpper(uuid.NewString()[:6]))
	require.NoError(t, err)
	f.builtFile = f.mustBuiltFile(t, f.destination)
	return f
}

func (f translationSourceFixture) mustBuiltFile(t *testing.T, projectID string) string {
	t.Helper()
	record, err := f.api.projects.storedFiles.Create(t.Context(), storedFileCreateInput{
		OrganizationID: f.scope.OrganizationID, ProjectID: &projectID, Role: "source", SourceKind: "repository_file",
		Filename: "fr.json", ContentType: "application/json", Body: strings.NewReader(`{"hello":"Bonjour"}`), Size: 19,
	})
	require.NoError(t, err)
	return record.ID
}

// webAnswers makes the web app answer the build with storedFileID, and record every call.
func (f translationSourceFixture) webAnswers(t *testing.T, storedFileID string) *[]map[string]any {
	t.Helper()
	return projectFileWorkflow(t, http.StatusOK, `{"result":{"storedFileId":"`+storedFileID+`",
        "repositorySourceFileId":"`+uuid.NewString()+`","destinationPath":"locales/fr.json","importSettings":null,"stringCount":1}}`)
}

func (f translationSourceFixture) send(body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, "/v1/projects/"+f.scope.ProjectID+"/files/translation-source", strings.NewReader(body))
	req.SetPathValue("projectId", f.scope.ProjectID)
	return publicFileCall(f.api, f.api.sendTranslationAsSource, f.admin, req)
}

func (f translationSourceFixture) sendTo(destination string) *httptest.ResponseRecorder {
	return f.send(`{"sourcePath":" locales/en.json ","destinationProjectId":"` + destination + `"}`)
}

func (f translationSourceFixture) versions(t *testing.T) []string {
	t.Helper()
	rows, err := f.scope.Pool.Query(t.Context(), `
        select stored_file_id from repository_source_file_versions
        where project_id = $1 and source_path = 'locales/fr.json' order by created_at, id`, f.destination)
	require.NoError(t, err)
	files, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	return files
}

func TestPublicSendTranslationAsSource(t *testing.T) {
	t.Run("saves the built file as the destination's source", func(t *testing.T) {
		f := newTranslationSourceFixture(t)
		calls := f.webAnswers(t, f.builtFile)

		rec := f.sendTo(f.destination)
		require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
		file := decodePublicJobWrite(t, rec)["file"].(map[string]any)
		require.NotEmpty(t, file["sourceFileVersionId"])
		delete(file, "sourceFileVersionId")
		require.Equal(t, map[string]any{"destinationProjectId": f.destination, "sourcePath": "locales/fr.json", "stringCount": 1.0}, file)
		require.Equal(t, []string{f.builtFile}, f.versions(t))

		require.NotEmpty(t, *calls)
		require.Equal(t, "translation_as_source_build", (*calls)[0]["action"])
		require.Equal(t, map[string]any{
			"organizationId": f.scope.OrganizationID, "userId": f.scope.UserID, "projectId": f.scope.ProjectID,
			"sourcePath": "locales/en.json", "locale": "fr", "destinationProjectId": f.destination,
			"replaceVersionId": nil, "publicErrors": true,
		}, jobActionPayload(t, (*calls)[0]))
	})

	t.Run("does not replace a file it did not send unless its version is named", func(t *testing.T) {
		f := newTranslationSourceFixture(t)
		f.webAnswers(t, f.builtFile)
		require.Equal(t, http.StatusCreated, f.sendTo(f.destination).Code)
		var version string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select id::text from repository_source_file_versions where project_id = $1`, f.destination).Scan(&version))

		// The stored file carries no translationSource, so the file reads as someone else's.
		second := f.mustBuiltFile(t, f.destination)
		f.webAnswers(t, second)
		rec := f.sendTo(f.destination)
		require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"error":"destination_file_replaced","message":"The destination's file at this path changed while sending. Send again.","details":{"destinationFile":null}}`, rec.Body.String())
		require.Equal(t, []string{f.builtFile}, f.versions(t))
		_, err := f.api.projects.storedFiles.Load(t.Context(), f.scope.OrganizationID, second)
		require.ErrorIs(t, err, errStoredFileNotFound, "the refused file is removed")

		third := f.mustBuiltFile(t, f.destination)
		f.webAnswers(t, third)
		rec = f.send(`{"sourcePath":"locales/en.json","destinationProjectId":"` + f.destination + `","replaceVersionId":"` + version + `"}`)
		require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
		require.Equal(t, []string{f.builtFile, third}, f.versions(t))
	})

	t.Run("refuses a destination it cannot send to, before the file is built", func(t *testing.T) {
		f := newTranslationSourceFixture(t)
		calls := f.webAnswers(t, f.builtFile)
		refuse := func(destination string, status int, code string) {
			t.Helper()
			rec := f.sendTo(destination)
			require.Equal(t, status, rec.Code, rec.Body.String())
			require.Equal(t, code, decodePublicJobWrite(t, rec)["error"])
		}
		set := func(sql string, args ...any) {
			t.Helper()
			_, err := f.scope.Pool.Exec(t.Context(), sql, args...)
			require.NoError(t, err)
		}
		set(`update projects set source_locale = 'en' where id = $1`, f.scope.ProjectID)
		refuse(f.scope.ProjectID, http.StatusBadRequest, "same_project")
		refuse("proj_missing", http.StatusNotFound, "destination_project_not_found")

		external := f.mustProviderProject(t)
		set(`update projects set source_locale = 'fr' where id = $1`, external)
		refuse(external, http.StatusBadRequest, "project_not_native")

		require.NoError(t, nativeproject.EnsureDefaultBranch(t.Context(), f.scope.Pool, f.scope.OrganizationID, f.destination, f.scope.UserID))
		set(`update project_branches set is_protected = true where project_id = $1`, f.destination)
		refuse(f.destination, http.StatusConflict, "destination_branch_protected")

		set(`update projects set source_locale = null where id = $1`, f.destination)
		refuse(f.destination, http.StatusBadRequest, "destination_source_locale_mismatch")
		require.Empty(t, *calls)
		require.Empty(t, f.versions(t))
	})

	t.Run("passes on why the web app could not build the file", func(t *testing.T) {
		f := newTranslationSourceFixture(t)
		projectFileWorkflow(t, http.StatusConflict, `{"error":"translations_not_approved","message":"2 strings are not approved","details":{"count":2}}`)
		rec := f.sendTo(f.destination)
		require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"error":"translations_not_approved","message":"2 strings are not approved","details":{"count":2}}`, rec.Body.String())
	})

	t.Run("never saves a file of another project", func(t *testing.T) {
		f := newTranslationSourceFixture(t)
		elsewhere := f.mustBuiltFile(t, f.scope.ProjectID)
		f.webAnswers(t, elsewhere)
		rec := f.sendTo(f.destination)
		require.Equal(t, http.StatusInternalServerError, rec.Code, rec.Body.String())
		require.Empty(t, f.versions(t))
		_, err := f.api.projects.storedFiles.Load(t.Context(), f.scope.OrganizationID, elsewhere)
		require.NoError(t, err, "the other project keeps its file")
	})
}

func TestPublicMedia(t *testing.T) {
	f := newPublicFilesFixture(t)
	create := func(contentType string, metadata map[string]any) storedFileRecord {
		record, err := f.api.projects.storedFiles.Create(t.Context(), storedFileCreateInput{
			OrganizationID: f.scope.OrganizationID, Role: "output", SourceKind: "job_output",
			Filename: "hero.png", ContentType: contentType, Body: strings.NewReader("png"), Size: 3, Metadata: metadata,
		})
		require.NoError(t, err)
		return record
	}
	get := func(fileID, ifNoneMatch string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodGet, "/media/"+fileID, nil)
		req.SetPathValue("fileId", fileID)
		if ifNoneMatch != "" {
			req.Header.Set("If-None-Match", ifNoneMatch)
		}
		rec := httptest.NewRecorder()
		f.api.media(rec, req)
		return rec
	}

	public := create("image/png", map[string]any{"publicMedia": true})
	rec := get(public.ID, "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	body, err := io.ReadAll(rec.Body)
	require.NoError(t, err)
	require.Equal(t, "png", string(body))
	require.Equal(t, publicMediaCacheControl, rec.Header().Get("Cache-Control"))
	require.Equal(t, publicMediaCacheControl, rec.Header().Get("CDN-Cache-Control"))
	require.Equal(t, "inline; filename*=UTF-8''hero.png", rec.Header().Get("Content-Disposition"))
	etag := rec.Header().Get("ETag")
	require.Equal(t, `"`+public.SHA256+`"`, etag)

	rec = get(public.ID, etag)
	require.Equal(t, http.StatusNotModified, rec.Code)
	require.Empty(t, rec.Body.String())

	for name, fileID := range map[string]string{
		"a file not marked public":           create("image/png", nil).ID,
		"a public file that is not an image": create("application/pdf", map[string]any{"publicMedia": true}).ID,
		"an unknown file":                    "file_missing",
	} {
		t.Run("hides "+name, func(t *testing.T) {
			rec := get(fileID, "")
			require.Equal(t, http.StatusNotFound, rec.Code)
			require.JSONEq(t, `{"error":"not_found","message":"File not found"}`, rec.Body.String())
		})
	}
}
