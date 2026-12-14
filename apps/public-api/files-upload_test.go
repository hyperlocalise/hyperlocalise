package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/vercelblob"
	"github.com/stretchr/testify/require"
)

type fakeSourceUploadStore struct {
	uploadErr   error
	uploadInput sourceUpload
	uploaded    bool
}

func (s *fakeSourceUploadStore) uploadSourceFile(_ context.Context, _ principal, input sourceUpload) (uploadedSourceFile, error) {
	s.uploadInput, s.uploaded = input, true
	if s.uploadErr != nil {
		return uploadedSourceFile{}, s.uploadErr
	}
	return uploadedSourceFile{
		ID: "file_1", SourceFileVersionID: "version-1", Filename: input.Filename,
		ContentType: input.ContentType, ByteSize: len(input.Content), SHA256: "abc",
	}, nil
}

type fakeIngestQueue struct {
	err      error
	calls    int
	project  string
	version  string
	actorOrg string
}

func (q *fakeIngestQueue) queue(_ context.Context, actor principal, projectID, versionID string) error {
	q.calls++
	q.project, q.version, q.actorOrg = projectID, versionID, actor.OrganizationID
	return q.err
}

func uploadForm(t *testing.T, fields map[string]string, filename, content string) (*bytes.Buffer, string) {
	t.Helper()
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	for name, value := range fields {
		require.NoError(t, form.WriteField(name, value))
	}
	if filename != "" {
		part, err := form.CreateFormFile("file", filename)
		require.NoError(t, err)
		_, err = part.Write([]byte(content))
		require.NoError(t, err)
	}
	require.NoError(t, form.Close())
	return &body, form.FormDataContentType()
}

func TestFileUploadRoute(t *testing.T) {
	writeScopes := authz.EffectivePermissions([]string{"files:read", "files:write"}, "developer")
	readScopes := authz.EffectivePermissions([]string{"files:read"}, "member")

	handler := func(p principal, store *fakeResourceStore, queue sourceIngestQueue) http.Handler {
		options := []handlerOption{}
		if queue != nil {
			options = append(options, withSourceIngestQueue(queue))
		}
		return newHandlerWithOutbound(authFunc(func(context.Context, string) (principal, error) { return p, nil }), store, nil, options...)
	}
	post := func(h http.Handler, body io.Reader, contentType string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodPost, "/v1/files", body)
		r.Header.Set("X-Api-Key", "hl_test")
		r.Header.Set("Content-Type", contentType)
		return serve(h, r)
	}
	valid := map[string]string{"projectId": " proj%201 ", "sourcePath": " locales/en.json "}

	t.Run("stores the file and queues its import", func(t *testing.T) {
		store, queue := &fakeResourceStore{}, &fakeIngestQueue{}
		body, contentType := uploadForm(t, map[string]string{
			"projectId": "proj_1", "sourcePath": "locales/en.json", "branch": "release", "sourceHash": "sha256:1",
			"commitSha": "abc", "workflowRunId": "run-1", "keepApproved": "true", "deleteMissingKeys": "true", "sourceLocale": "en", "format": "json",
		}, "en.json", `{"hi":"Hi"}`)
		w := post(handler(resourcePrincipal(writeScopes...), store, queue), body, contentType)
		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
		require.JSONEq(t, `{"file":{"id":"file_1","sourceFileVersionId":"version-1","filename":"en.json",
			"contentType":"application/octet-stream","byteSize":11,"sha256":"abc","destination":"native"}}`, w.Body.String())
		in := store.uploadInput
		require.Equal(t, "proj_1", in.ProjectID)
		require.Equal(t, "locales/en.json", in.SourcePath)
		require.Equal(t, "release", in.Branch)
		require.Equal(t, "sha256:1", in.SourceHash)
		require.Equal(t, "abc", in.CommitSHA)
		require.Equal(t, "run-1", in.WorkflowRunID)
		require.True(t, in.KeepApproved)
		require.True(t, in.DeleteMissingKeys)
		require.Equal(t, `{"hi":"Hi"}`, string(in.Content))
		require.Equal(t, 1, queue.calls)
		require.Equal(t, "proj_1", queue.project)
		require.Equal(t, "version-1", queue.version)
	})

	t.Run("trims and decodes the project and path", func(t *testing.T) {
		store := &fakeResourceStore{}
		body, contentType := uploadForm(t, valid, "en.json", "{}")
		w := post(handler(resourcePrincipal(writeScopes...), store, &fakeIngestQueue{}), body, contentType)
		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
		require.Equal(t, "proj 1", store.uploadInput.ProjectID)
		require.Equal(t, "locales/en.json", store.uploadInput.SourcePath)
	})

	t.Run("answers 201 when the import cannot be queued", func(t *testing.T) {
		queue := &fakeIngestQueue{err: errors.New("down")}
		body, contentType := uploadForm(t, valid, "en.json", "{}")
		w := post(handler(resourcePrincipal(writeScopes...), &fakeResourceStore{}, queue), body, contentType)
		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
		require.Equal(t, 1, queue.calls)
	})

	t.Run("refuses bad forms before storing", func(t *testing.T) {
		for name, form := range map[string]struct {
			fields   map[string]string
			filename string
			content  string
		}{
			"no file":               {valid, "", ""},
			"empty file":            {valid, "en.json", ""},
			"no project":            {map[string]string{"sourcePath": "en.json"}, "en.json", "{}"},
			"no path":               {map[string]string{"projectId": "p"}, "en.json", "{}"},
			"unknown field":         {map[string]string{"projectId": "p", "sourcePath": "en.json", "uploadPathname": "x"}, "en.json", "{}"},
			"bad keepApproved":      {map[string]string{"projectId": "p", "sourcePath": "en.json", "keepApproved": "yes"}, "en.json", "{}"},
			"bad deleteMissingKeys": {map[string]string{"projectId": "p", "sourcePath": "en.json", "deleteMissingKeys": "yes"}, "en.json", "{}"},
			"long branch":           {map[string]string{"projectId": "p", "sourcePath": "en.json", "branch": strings.Repeat("b", 257)}, "en.json", "{}"},
			"unsupported format":    {map[string]string{"projectId": "p", "sourcePath": "notes.exe"}, "notes.exe", "x"},
			"long filename":         {valid, strings.Repeat("a", maxUploadFilenameRunes) + ".json", "{}"},
			"non-UTF-8 filename":    {valid, "en\xff.json", "{}"},
			"long path basename":    {map[string]string{"projectId": "p", "sourcePath": strings.Repeat("a", maxUploadFilenameRunes) + ".json"}, " ", "{}"},
		} {
			store := &fakeResourceStore{}
			body, contentType := uploadForm(t, form.fields, form.filename, form.content)
			w := post(handler(resourcePrincipal(writeScopes...), store, &fakeIngestQueue{}), body, contentType)
			require.Equal(t, http.StatusBadRequest, w.Code, name)
			require.False(t, store.uploaded, name)
		}
	})

	t.Run("accepts a filename at the length limit", func(t *testing.T) {
		store := &fakeResourceStore{}
		filename := strings.Repeat("é", maxUploadFilenameRunes-5) + ".json"
		body, contentType := uploadForm(t, valid, filename, "{}")
		w := post(handler(resourcePrincipal(writeScopes...), store, &fakeIngestQueue{}), body, contentType)
		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
		require.Equal(t, filename, store.uploadInput.Filename)
	})

	t.Run("refuses a file over 25 MiB", func(t *testing.T) {
		store := &fakeResourceStore{}
		h := handler(resourcePrincipal(writeScopes...), store, &fakeIngestQueue{})
		r := httptest.NewRequest(http.MethodPost, "/v1/files", strings.NewReader("x"))
		r.Header.Set("X-Api-Key", "hl_test")
		r.Header.Set("Content-Type", "multipart/form-data; boundary=b")
		r.ContentLength = maxFileUploadBytes + 1
		require.Equal(t, http.StatusRequestEntityTooLarge, serve(h, r).Code)
		for _, size := range []int64{maxUploadFileBytes + 1, maxFileUploadBytes + 1} {
			head := "--b\r\nContent-Disposition: form-data; name=\"file\"; filename=\"big.json\"\r\n\r\n"
			body := io.MultiReader(strings.NewReader(head), io.LimitReader(zeroReader{}, size), strings.NewReader("\r\n--b--\r\n"))
			w := post(h, body, "multipart/form-data; boundary=b")
			require.Equal(t, http.StatusRequestEntityTooLarge, w.Code, w.Body.String())
		}
		require.False(t, store.uploaded)
	})

	for _, tc := range []struct {
		err    error
		status int
		code   string
	}{
		{errProjectNotFound, http.StatusNotFound, "project_not_found"},
		{errProjectNotNative, http.StatusConflict, "project_not_native"},
		{&nativeproject.Error{Code: "protected_branch"}, http.StatusConflict, "protected_branch"},
		{&nativeproject.Error{Code: "branch_not_found"}, http.StatusNotFound, "branch_not_found"},
		{errSourceUploadsUnavailable, http.StatusServiceUnavailable, "file_upload_unavailable"},
	} {
		t.Run("maps "+tc.code, func(t *testing.T) {
			store, queue := &fakeResourceStore{}, &fakeIngestQueue{}
			store.uploadErr = tc.err
			body, contentType := uploadForm(t, valid, "en.json", "{}")
			w := post(handler(resourcePrincipal(writeScopes...), store, queue), body, contentType)
			require.Equal(t, tc.status, w.Code, w.Body.String())
			require.Contains(t, w.Body.String(), `"error":"`+tc.code+`"`)
			require.Zero(t, queue.calls)
		})
	}

	t.Run("needs multipart form data", func(t *testing.T) {
		w := post(handler(resourcePrincipal(writeScopes...), &fakeResourceStore{}, &fakeIngestQueue{}), strings.NewReader("{}"), "application/json")
		require.Equal(t, http.StatusUnsupportedMediaType, w.Code)
	})

	t.Run("needs files:write", func(t *testing.T) {
		body, contentType := uploadForm(t, valid, "en.json", "{}")
		w := post(handler(resourcePrincipal(readScopes...), &fakeResourceStore{}, &fakeIngestQueue{}), body, contentType)
		require.Equal(t, http.StatusForbidden, w.Code)
	})

	t.Run("unavailable without the import queue", func(t *testing.T) {
		body, contentType := uploadForm(t, valid, "en.json", "{}")
		w := post(handler(resourcePrincipal(writeScopes...), &fakeResourceStore{}, nil), body, contentType)
		require.Equal(t, http.StatusServiceUnavailable, w.Code)
		require.Contains(t, w.Body.String(), `"error":"file_upload_unavailable"`)
	})
}

type zeroReader struct{}

func (zeroReader) Read(p []byte) (int, error) {
	clear(p)
	return len(p), nil
}

func TestSourceFileStorageKey(t *testing.T) {
	require.Equal(t, "organizations/org-1/projects/proj_1/files/file_1/en.json",
		sourceFileStorageKey("org-1", "proj 1", "file_1", "en.json"))
	require.Equal(t, "organizations/o/projects/crowdin_42_a/files/f/caf_.json", sourceFileStorageKey("o", "crowdin:42/a", "f", "café.json"))
	require.Equal(t, "p__", safeStoragePathPart("p😀"))
}

func TestWebSourceIngestQueue(t *testing.T) {
	var got struct {
		Action  string            `json:"action"`
		Payload map[string]string `json:"payload"`
	}
	var token string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "/api/internal/iris/project-action", r.URL.Path)
		token = r.Header.Get(goSvcServiceTokenHeader)
		require.NoError(t, json.NewDecoder(r.Body).Decode(&got))
		w.WriteHeader(http.StatusAccepted)
	}))
	t.Cleanup(server.Close)
	queue := &webSourceIngestQueue{baseURL: server.URL, token: goSvcServiceToken("secret"), http: server.Client()}
	actor := principal{OrganizationID: "org-1", UserID: "user-1"}
	require.NoError(t, queue.queue(t.Context(), actor, "proj_1", "version-1"))
	require.Equal(t, goSvcServiceToken("secret"), token)
	require.Equal(t, "queue_source_ingest", got.Action)
	require.Equal(t, map[string]string{
		"organizationId": "org-1", "userId": "user-1", "projectId": "proj_1", "sourceFileVersionId": "version-1",
	}, got.Payload)

	failing := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNotFound)
	}))
	t.Cleanup(failing.Close)
	queue.baseURL = failing.URL
	require.Error(t, queue.queue(t.Context(), actor, "proj_1", "version-1"))
}

// memorySourceBlobs stands in for Vercel Blob in database tests.
type memorySourceBlobs struct {
	mu      sync.Mutex
	store   *memory.Store
	deleted []string
}

func (b *memorySourceBlobs) PutBlob(ctx context.Context, input objectstore.PutInput) (vercelblob.Blob, error) {
	info, err := b.store.Put(ctx, input)
	return vercelblob.Blob{Info: info, Pathname: input.Key, URL: "https://blob.example/" + input.Key}, err
}

func (b *memorySourceBlobs) Delete(ctx context.Context, key string) error {
	b.mu.Lock()
	b.deleted = append(b.deleted, key)
	b.mu.Unlock()
	return b.store.Delete(ctx, key)
}

func TestSourceFileUploadDatabase(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	blobs := &memorySourceBlobs{store: memory.New()}
	f.store.sourceBlobs = blobs

	t.Run("records the file, its version on main, and the activity", func(t *testing.T) {
		uploaded, err := f.store.uploadSourceFile(ctx, f.actor, sourceUpload{
			ProjectID: f.project, SourcePath: "./locales//en.json", CommitSHA: "abc", KeepApproved: true,
			Filename: "en.json", ContentType: "application/json", Content: []byte(`{"hi":"Hi"}`),
		})
		require.NoError(t, err)
		require.Regexp(t, `^file_`, uploaded.ID)
		require.Equal(t, 11, uploaded.ByteSize)

		var provider, key, url, role, kind, surface string
		var metadata []byte
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT storage_provider, storage_key, storage_url, role::text, source_kind::text,
				metadata, metadata->>'uploadSurface' FROM stored_files WHERE id = $1`, uploaded.ID).
			Scan(&provider, &key, &url, &role, &kind, &metadata, &surface))
		require.Equal(t, "vercel_blob", provider)
		require.Equal(t, sourceFileStorageKey(f.actor.OrganizationID, f.project, uploaded.ID, "en.json"), key)
		require.Equal(t, "https://blob.example/"+key, url)
		require.Equal(t, "source", role)
		require.Equal(t, "repository_file", kind)
		require.Equal(t, "public_api", surface)
		body, _, err := blobs.store.Get(ctx, key)
		require.NoError(t, err)
		content, err := io.ReadAll(body)
		require.NoError(t, err)
		require.NoError(t, body.Close())
		require.Equal(t, `{"hi":"Hi"}`, string(content))

		var path, branch, hash, versionSurface string
		var keepApproved, deleteMissingKeys bool
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT v.source_path, sf.branch_name, v.source_hash, v.upload_surface,
				v.keep_approved_translations, v.delete_missing_keys
			FROM repository_source_file_versions v JOIN repository_source_files sf ON sf.id = v.repository_source_file_id
			WHERE v.id = $1 AND v.stored_file_id = $2`, uploaded.SourceFileVersionID, uploaded.ID).
			Scan(&path, &branch, &hash, &versionSurface, &keepApproved, &deleteMissingKeys))
		require.Equal(t, "locales/en.json", path)
		require.Equal(t, "main", branch)
		require.Equal(t, uploaded.SHA256, hash)
		require.Equal(t, "public_api", versionSurface)
		require.True(t, keepApproved)
		require.False(t, deleteMissingKeys)

		events := f.activities(t, "file_uploaded")
		require.Len(t, events, 1)
	})

	t.Run("refuses a protected branch before storing", func(t *testing.T) {
		f.exec(t, `UPDATE project_branches SET is_protected = true WHERE project_id = $1 AND name = 'main'`, f.project)
		t.Cleanup(func() {
			_, _ = f.pool.Exec(context.Background(), `UPDATE project_branches SET is_protected = false WHERE project_id = $1 AND name = 'main'`, f.project)
		})
		_, err := f.store.uploadSourceFile(ctx, f.actor, sourceUpload{
			ProjectID: f.project, SourcePath: "en.json", Filename: "en.json", ContentType: "application/json", Content: []byte("{}"),
		})
		code, ok := nativeproject.AsError(err)
		require.True(t, ok, err)
		require.Equal(t, "protected_branch", code)
		require.Empty(t, blobs.deleted, "nothing was stored, so nothing is cleaned up")
	})

	t.Run("deletes the stored bytes when recording fails", func(t *testing.T) {
		_, err := f.store.uploadSourceFile(ctx, f.actor, sourceUpload{
			ProjectID: f.project, SourcePath: "en.json", Filename: "en.json", ContentType: "application/json",
			Content: []byte("{}"), WorkflowRunID: "run\x00",
		})
		require.Error(t, err)
		require.Len(t, blobs.deleted, 1)
		_, _, err = blobs.store.Get(ctx, blobs.deleted[0])
		require.Error(t, err)
		blobs.deleted = nil
	})

	t.Run("records an upload kept in object storage", func(t *testing.T) {
		f.store.objects, f.store.uploadsToObjects = screenshotObjects(t), true
		t.Cleanup(func() { f.store.objects, f.store.uploadsToObjects = nil, false })
		uploaded, err := f.store.uploadSourceFile(ctx, f.actor, sourceUpload{
			ProjectID: f.project, SourcePath: "s3.json", Filename: "s3.json", ContentType: "application/json", Content: []byte("{}"),
		})
		require.NoError(t, err)
		var provider, url string
		var downloadURL *string
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT storage_provider, storage_url, download_url FROM stored_files WHERE id = $1`, uploaded.ID).
			Scan(&provider, &url, &downloadURL))
		require.Equal(t, "r2-primary", provider)
		require.Equal(t, "object://r2-primary/"+sourceFileStorageKey(f.actor.OrganizationID, f.project, uploaded.ID, "s3.json"), url)
		require.Nil(t, downloadURL)
		file, err := f.store.openStoredFile(ctx, f.actor, uploaded.ID)
		require.NoError(t, err)
		require.NoError(t, file.Body.Close())
	})

	t.Run("refuses a project of another TMS", func(t *testing.T) {
		f.exec(t, `UPDATE projects SET source = 'external_tms' WHERE id = $1`, f.project)
		t.Cleanup(func() {
			_, _ = f.pool.Exec(context.Background(), `UPDATE projects SET source = 'native' WHERE id = $1`, f.project)
		})
		_, err := f.store.uploadSourceFile(ctx, f.actor, sourceUpload{
			ProjectID: f.project, SourcePath: "en.json", Filename: "en.json", ContentType: "application/json", Content: []byte("{}"),
		})
		require.ErrorIs(t, err, errProjectNotNative)
	})
}

func TestPutSourceBytesFollowsTheSetting(t *testing.T) {
	input := func() objectstore.PutInput {
		return objectstore.PutInput{Key: "a/en.json", Body: strings.NewReader("{}"), Size: 2, ContentType: "application/json", IfAbsent: true}
	}
	store := &postgresStore{objects: screenshotObjects(t)}
	require.False(t, store.canStoreSources())
	blobs := &memorySourceBlobs{store: memory.New()}
	store.sourceBlobs = blobs
	require.True(t, store.canStoreSources())
	stored, err := store.putSourceBytes(t.Context(), input())
	require.NoError(t, err)
	require.Equal(t, storageProviderVercelBlob, stored.Provider)
	require.NoError(t, stored.Delete(t.Context()))
	require.Equal(t, []string{"a/en.json"}, blobs.deleted)

	store.sourceBlobs, store.uploadsToObjects = nil, true
	require.True(t, store.canStoreSources())
	stored, err = store.putSourceBytes(t.Context(), input())
	require.NoError(t, err)
	require.Equal(t, "r2-primary", stored.Provider)
	require.Equal(t, "object://r2-primary/a/en.json", stored.URL)
	require.Empty(t, stored.DownloadURL)
	objects, err := store.objects.Resolve("r2-primary")
	require.NoError(t, err)
	_, err = objects.Stat(t.Context(), "a/en.json")
	require.NoError(t, err)
	require.NoError(t, stored.Delete(t.Context()))
	_, err = objects.Stat(t.Context(), "a/en.json")
	require.ErrorIs(t, err, objectstore.ErrNotFound)

	store.objects = nil
	require.False(t, store.canStoreSources())
}

func TestUploadsToObjectStorageFromEnv(t *testing.T) {
	for value, want := range map[string]bool{"": false, "false": false, "true": true, " 1 ": true} {
		got, err := uploadsToObjectStorageFromEnv(value)
		require.NoError(t, err)
		require.Equal(t, want, got, value)
	}
	_, err := uploadsToObjectStorageFromEnv("maybe")
	require.Error(t, err)
}
