package main

import (
	"bytes"
	"context"
	"errors"
	"io"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

// signingMemoryStore is an in-memory store that also signs downloads, as S3 does.
type signingMemoryStore struct {
	*memory.Store
}

func (signingMemoryStore) PresignUpload(_ context.Context, upload objectstore.Upload, ttl time.Duration) (objectstore.SignedRequest, error) {
	return objectstore.SignedRequest{URL: "https://s3.example/put/" + upload.Key, Method: "PUT", ExpiresAt: time.Unix(0, 0).Add(ttl)}, nil
}

func (signingMemoryStore) PresignDownload(_ context.Context, key string, ttl time.Duration) (objectstore.SignedRequest, error) {
	return objectstore.SignedRequest{URL: "https://s3.example/get/" + key, Method: "GET", ExpiresAt: time.Unix(0, 0).Add(ttl)}, nil
}

func newStoredFileTestService(t *testing.T, pool dictionaryDB) (*storedFileService, objectstore.Store, objectstore.Store) {
	t.Helper()
	s3 := signingMemoryStore{memory.New()}
	registry, err := objectstore.NewRegistry("primary", map[string]objectstore.Store{"primary": s3})
	require.NoError(t, err)
	blobs := memory.New()
	registry, err = objectstore.AddLocation(registry, storedFileProviderVercelBlob, blobs, "primary")
	require.NoError(t, err)
	return &storedFileService{pool: pool, objects: registry}, s3, blobs
}

func putStoredFileTestObject(t *testing.T, store objectstore.Store, key, body string) {
	t.Helper()
	_, err := store.Put(t.Context(), objectstore.PutInput{Key: key, Body: strings.NewReader(body), Size: int64(len(body)), ContentType: "text/plain"})
	require.NoError(t, err)
}

func readStoredFileTestBody(t *testing.T, service *storedFileService, record storedFileRecord) string {
	t.Helper()
	body, _, err := service.Open(t.Context(), record)
	require.NoError(t, err)
	defer func() { _ = body.Close() }()
	content, err := io.ReadAll(body)
	require.NoError(t, err)
	return string(content)
}

func TestStoredFileServiceReadsEachProviderFromItsOwnStore(t *testing.T) {
	service, s3, blobs := newStoredFileTestService(t, nil)
	putStoredFileTestObject(t, blobs, "organizations/org/projects/p/files/f1/a.json", "from blob")
	putStoredFileTestObject(t, s3, "organizations/org/projects/p/files/f2/a.json", "from s3")

	require.Equal(t, "from blob", readStoredFileTestBody(t, service, storedFileRecord{
		StorageProvider: storedFileProviderVercelBlob, StorageKey: "organizations/org/projects/p/files/f1/a.json",
	}))
	require.Equal(t, "from s3", readStoredFileTestBody(t, service, storedFileRecord{
		StorageProvider: "primary", StorageKey: "organizations/org/projects/p/files/f2/a.json",
	}))

	_, _, err := service.Open(t.Context(), storedFileRecord{StorageProvider: "primary", StorageKey: "missing"})
	require.ErrorIs(t, err, objectstore.ErrNotFound)
}

func TestStoredFileServiceResolveReportsUnconfiguredStores(t *testing.T) {
	service, _, _ := newStoredFileTestService(t, nil)
	_, err := service.Resolve("unknown-location")
	require.ErrorIs(t, err, errStoredFileStorageUnavailable)

	unconfigured := &storedFileService{}
	_, err = unconfigured.Resolve(storedFileProviderVercelBlob)
	require.ErrorIs(t, err, errStoredFileStorageUnavailable)
}

func TestStoredFileServiceDeleteIsIdempotent(t *testing.T) {
	service, s3, _ := newStoredFileTestService(t, nil)
	putStoredFileTestObject(t, s3, "key", "data")
	record := storedFileRecord{StorageProvider: "primary", StorageKey: "key"}
	require.NoError(t, service.Delete(t.Context(), record))
	require.NoError(t, service.Delete(t.Context(), record))
	_, err := s3.Stat(t.Context(), "key")
	require.ErrorIs(t, err, objectstore.ErrNotFound)
}

func TestStoredFileServiceDownloadURL(t *testing.T) {
	service, _, _ := newStoredFileTestService(t, nil)

	t.Run("object storage rows get a signed URL", func(t *testing.T) {
		link, err := service.DownloadURL(t.Context(), storedFileRecord{StorageProvider: "primary", StorageKey: "a/b.json"}, 0)
		require.NoError(t, err)
		require.Equal(t, "https://s3.example/get/a/b.json", link.URL)
		require.NotNil(t, link.ExpiresAt)
		require.Equal(t, time.Unix(0, 0).Add(storedFileDownloadDefaultTTL), *link.ExpiresAt)
	})

	t.Run("the expiry is capped at an hour", func(t *testing.T) {
		link, err := service.DownloadURL(t.Context(), storedFileRecord{StorageProvider: "primary", StorageKey: "a"}, 24*time.Hour)
		require.NoError(t, err)
		require.Equal(t, time.Unix(0, 0).Add(time.Hour), *link.ExpiresAt)
	})

	t.Run("Blob rows get a signed URL", func(t *testing.T) {
		objects, err := objectstore.AddLocation(nil, storedFileProviderVercelBlob, signingMemoryStore{memory.New()}, storedFileProviderVercelBlob)
		require.NoError(t, err)
		link, err := (&storedFileService{objects: objects}).DownloadURL(t.Context(), storedFileRecord{
			StorageProvider: storedFileProviderVercelBlob, StorageKey: "a.json", StorageURL: "https://store.blob.vercel-storage.com/a.json", //nolint:staticcheck // checks the deprecated Blob URL fields
		}, 0)
		require.NoError(t, err)
		require.Equal(t, "https://s3.example/get/a.json", link.URL)
		require.NotNil(t, link.ExpiresAt)
	})

	t.Run("Blob rows keep their stored URL when Blob cannot be signed", func(t *testing.T) {
		download := "https://store.blob.vercel-storage.com/a.json?download=1"
		link, err := service.DownloadURL(t.Context(), storedFileRecord{
			StorageProvider: storedFileProviderVercelBlob, StorageURL: "https://store.blob.vercel-storage.com/a.json", DownloadURL: &download, //nolint:staticcheck // checks the deprecated Blob URL fields
		}, 0)
		require.NoError(t, err)
		require.Equal(t, download, link.URL)
		require.Nil(t, link.ExpiresAt)

		link, err = service.DownloadURL(t.Context(), storedFileRecord{
			StorageProvider: storedFileProviderVercelBlob, StorageURL: "https://store.blob.vercel-storage.com/a.json", //nolint:staticcheck // checks the deprecated Blob URL fields
		}, 0)
		require.NoError(t, err)
		require.Equal(t, "https://store.blob.vercel-storage.com/a.json", link.URL)
	})

	t.Run("a store that cannot sign is unavailable", func(t *testing.T) {
		registry, err := objectstore.NewRegistry("plain", map[string]objectstore.Store{"plain": memory.New()})
		require.NoError(t, err)
		plain := &storedFileService{objects: registry}
		_, err = plain.DownloadURL(t.Context(), storedFileRecord{StorageProvider: "plain", StorageKey: "a"}, 0)
		require.ErrorIs(t, err, errStoredFileStorageUnavailable)
	})
}

func TestStoredFileServiceLoad(t *testing.T) {
	projectID := "proj_1"
	pool := &scriptPool{steps: []dbStep{
		{op: opQueryRow, scan: []any{projectID, nil, nil, "primary", "k", "object://primary/k", nil, "a.json", "application/json", int64(4), "abcd"}},
		{op: opQueryRow, err: pgx.ErrNoRows},
	}}
	service, _, _ := newStoredFileTestService(t, pool)

	record, err := service.Load(t.Context(), "org_1", "file_1")
	require.NoError(t, err)
	require.Equal(t, "file_1", record.ID)
	require.Equal(t, "org_1", record.OrganizationID)
	require.Equal(t, "primary", record.StorageProvider)
	require.Equal(t, "k", record.StorageKey)
	require.Nil(t, record.DownloadURL) //nolint:staticcheck // checks the deprecated Blob URL fields
	require.Equal(t, int64(4), record.ByteSize)

	_, err = service.Load(t.Context(), "org_1", "file_missing")
	require.ErrorIs(t, err, errStoredFileNotFound)

	_, err = service.Load(t.Context(), "", "file_1")
	require.ErrorIs(t, err, errStoredFileNotFound)
	require.NoError(t, pool.failed)
}

func TestStoredFileServiceCreate(t *testing.T) {
	projectID := "proj 1"
	pool := &scriptPool{steps: []dbStep{{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 1")}}}
	service, s3, _ := newStoredFileTestService(t, pool)

	record, err := service.Create(t.Context(), storedFileCreateInput{
		OrganizationID: "org_1", ProjectID: &projectID, Role: "source", SourceKind: "repository_file",
		Filename: "en/home page.json", ContentType: "application/json", Body: strings.NewReader(`{"a":1}`), Size: 7,
	})
	require.NoError(t, err)
	require.NoError(t, pool.failed)
	require.Equal(t, "primary", record.StorageProvider)
	require.True(t, strings.HasPrefix(record.StorageKey, "organizations/org_1/projects/proj_1/files/"+record.ID+"/"), record.StorageKey)
	require.True(t, strings.HasSuffix(record.StorageKey, "/en_home_page.json"), record.StorageKey)
	require.Equal(t, "object://primary/"+record.StorageKey, record.StorageURL) //nolint:staticcheck // checks the deprecated Blob URL fields
	require.Equal(t, "015abd7f5cc57a2dd94b7590f04ad8084273905ee33ec5cebeae62276a97f862", record.SHA256)
	require.True(t, storageKeyPrefixPattern.MatchString(record.StorageKey))

	stored, _, err := s3.Get(t.Context(), record.StorageKey)
	require.NoError(t, err)
	content, _ := io.ReadAll(stored)
	require.Equal(t, `{"a":1}`, string(content))
}

func TestStoredFileServiceCreateWritesToTheChosenProvider(t *testing.T) {
	pool := &scriptPool{steps: []dbStep{{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 1")}}}
	service, s3, blobs := newStoredFileTestService(t, pool)
	objects, err := service.objects.WithDefault(storedFileProviderVercelBlob)
	require.NoError(t, err)
	service.objects = objects

	record, err := service.Create(t.Context(), storedFileCreateInput{
		OrganizationID: "org_1", Role: "reference", SourceKind: "upload",
		Filename: "a.txt", Body: strings.NewReader("abc"), Size: 3,
	})
	require.NoError(t, err)
	require.Equal(t, storedFileProviderVercelBlob, record.StorageProvider)
	require.Equal(t, "abc", readStoredFileTestBody(t, service, record))
	_, err = blobs.Stat(t.Context(), record.StorageKey)
	require.NoError(t, err)
	_, err = s3.Stat(t.Context(), record.StorageKey)
	require.ErrorIs(t, err, objectstore.ErrNotFound)
}

func TestStoredFileServiceCreateRemovesTheObjectWhenTheRowFails(t *testing.T) {
	pool := &scriptPool{steps: []dbStep{{op: opExec, err: errors.New("insert failed")}}}
	service, s3, _ := newStoredFileTestService(t, pool)

	_, err := service.Create(t.Context(), storedFileCreateInput{
		OrganizationID: "org_1", Role: "reference", SourceKind: "upload",
		Filename: "a.txt", Body: bytes.NewReader([]byte("abc")), Size: 3,
	})
	require.ErrorContains(t, err, "insert failed")
	keys, err := s3.List(t.Context(), "organizations/")
	require.NoError(t, err)
	require.Empty(t, keys)
}

func TestStoredFileServiceCreateValidatesInput(t *testing.T) {
	service, _, _ := newStoredFileTestService(t, nil)
	_, err := service.Create(t.Context(), storedFileCreateInput{OrganizationID: "org_1", Filename: "a.txt", Body: strings.NewReader("a"), Size: 1})
	require.ErrorIs(t, err, errStoredFileInvalidInput)

	withoutObjects := &storedFileService{}
	_, err = withoutObjects.Create(t.Context(), storedFileCreateInput{})
	require.ErrorIs(t, err, errStoredFileStorageUnavailable)
}

func TestStoredFileKeyUsesWorkspaceScopeWithoutProject(t *testing.T) {
	require.Equal(t, "organizations/org_1/workspace/files/file_1/a_b.txt", storedFileKey("org_1", nil, "file_1", "a/b.txt"))
}

// Modules that have always written to object storage ignore the provider chosen for stored files.
func TestEditorFilesStayInObjectStorage(t *testing.T) {
	pool := &scriptPool{steps: []dbStep{{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 1")}}}
	service, s3, blobs := newStoredFileTestService(t, pool)
	objects, err := service.objects.WithDefault(storedFileProviderVercelBlob)
	require.NoError(t, err)
	api := &editorCatAPI{editorCatCore: editorCatCore{Pool: pool}, objects: objects}

	_, url, err := api.insertOrgEditorStoredFile(t.Context(), editorCatActor{OrganizationID: "org_1", UserID: "user_1"}, nil, "a.png", []byte("png"), "image/png", nil)
	require.NoError(t, err)
	require.True(t, strings.HasPrefix(url, "object://primary/editor-uploads/org_1/"), url)
	keys, err := s3.List(t.Context(), "editor-uploads/")
	require.NoError(t, err)
	require.Len(t, keys, 1)
	keys, err = blobs.List(t.Context(), "editor-uploads/")
	require.NoError(t, err)
	require.Empty(t, keys)
}
