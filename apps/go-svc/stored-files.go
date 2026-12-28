package main

import (
	"context"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/storedfile"
)

// Stored files live in internal/storedfile, which the Lambdas share. These names keep go-svc's
// callers as they were.

// storedFileProviderVercelBlob is the storage_provider of every file the web app wrote to
// Vercel Blob. Any other value names an object storage location in the registry.
const storedFileProviderVercelBlob = storedfile.ProviderVercelBlob

// storedFileRequestS3 asks for a new file to be written to object storage, wherever its default is.
const storedFileRequestS3 = "s3"

const (
	storedFileDownloadDefaultTTL = storedfile.DownloadDefaultTTL
	storedFileDownloadMaxTTL     = storedfile.DownloadMaxTTL
)

var (
	errStoredFileNotFound           = storedfile.ErrNotFound
	errStoredFileStorageUnavailable = storedfile.ErrStorageUnavailable
	errStoredFileInvalidInput       = storedfile.ErrInvalidInput
)

type (
	storedFileRecord      = storedfile.Record
	storedFileDownload    = storedfile.Download
	storedFileCreateInput = storedfile.CreateInput
)

// storedFileService reads, deletes, links to and creates stored files through storedfile.Service,
// and adds go-svc's upload signing and request checks.
type storedFileService struct {
	pool dictionaryDB
	// objects holds every configured provider, Vercel Blob included, and writes to the chosen one.
	objects *objectstore.Registry
}

func (s *storedFileService) core() *storedfile.Service {
	service := &storedfile.Service{Objects: s.objects}
	if s.pool != nil {
		service.DB = s.pool
	}
	return service
}

// Resolve returns the store that holds the bytes of a row with this storage_provider.
func (s *storedFileService) Resolve(provider string) (objectstore.Store, error) {
	return s.core().Resolve(provider)
}

// writeLocation turns the provider a request asks for into the location a new file is written to:
// storedFileRequestS3, storedFileProviderVercelBlob, or empty for the configured default.
func (s *storedFileService) writeLocation(requested string) (string, error) {
	unavailable := projectFailure(http.StatusServiceUnavailable, "object_storage_unavailable", "Object storage is unavailable")
	if s.objects == nil {
		return "", unavailable
	}
	location := ""
	switch strings.TrimSpace(requested) {
	case "":
		location = s.objects.DefaultLocationID()
	case storedFileRequestS3:
		location = s.objects.ObjectStorage().DefaultLocationID()
	case storedFileProviderVercelBlob:
		location = storedFileProviderVercelBlob
	default:
		return "", projectFailure(http.StatusBadRequest, "invalid_storage_provider", "storageProvider must be s3 or vercel_blob")
	}
	if _, err := s.objects.Resolve(location); err != nil {
		return "", unavailable
	}
	return location, nil
}

// Load reads a stored file's row. It returns errStoredFileNotFound when the organization has
// no file with this id.
func (s *storedFileService) Load(ctx context.Context, organizationID, storedFileID string) (storedFileRecord, error) {
	return s.core().Load(ctx, organizationID, storedFileID)
}

// Open streams a stored file's bytes. The caller closes the body.
func (s *storedFileService) Open(ctx context.Context, record storedFileRecord) (io.ReadCloser, objectstore.Info, error) {
	return s.core().Open(ctx, record)
}

// ReadAll reads a stored file's bytes, at most limit of them when limit is positive.
func (s *storedFileService) ReadAll(ctx context.Context, record storedFileRecord, limit int64) ([]byte, error) {
	return s.core().ReadAll(ctx, record, limit)
}

// Delete removes a stored file's bytes, and succeeds when the object is already gone.
func (s *storedFileService) Delete(ctx context.Context, record storedFileRecord) error {
	return s.core().Delete(ctx, record)
}

// Remove deletes a stored file's row and then its bytes.
func (s *storedFileService) Remove(ctx context.Context, record storedFileRecord) error {
	return s.core().Remove(ctx, record)
}

// DownloadURL returns a link to a stored file's bytes, signed by the provider its row names.
func (s *storedFileService) DownloadURL(ctx context.Context, record storedFileRecord, ttl time.Duration) (storedFileDownload, error) {
	return s.core().DownloadURL(ctx, record, ttl)
}

// Create writes a new file to the provider chosen for uploads and records it.
func (s *storedFileService) Create(ctx context.Context, input storedFileCreateInput) (storedFileRecord, error) {
	return s.core().Create(ctx, input)
}

// deleteObject removes an object this service just wrote, on a fresh context.
func (s *storedFileService) deleteObject(ref objectstore.Ref) error {
	return s.core().DeleteObject(ref)
}

func storedFileKey(organizationID string, projectID *string, id, filename string) string {
	return storedfile.Key(organizationID, projectID, id, filename)
}

func storedFilePathPart(value string) string {
	return storedfile.PathPart(value)
}

func storedFileDownloadTTL(ttl time.Duration) time.Duration {
	return storedfile.DownloadTTL(ttl)
}
