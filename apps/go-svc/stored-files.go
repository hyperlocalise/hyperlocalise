package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/vercelblob"
	"github.com/jackc/pgx/v5"
)

// storedFileProviderVercelBlob is the storage_provider of every file the web app wrote to
// Vercel Blob. Any other value names an object storage location in the registry.
const storedFileProviderVercelBlob = vercelblob.LocationID

// storedFileRequestS3 asks for a new file to be written to object storage, wherever its default is.
const storedFileRequestS3 = "s3"

const (
	// storedFileDownloadDefaultTTL is how long a signed download URL lasts when the caller
	// does not ask for a time.
	storedFileDownloadDefaultTTL = 5 * time.Minute
	// storedFileDownloadMaxTTL is the longest a signed download URL may last.
	storedFileDownloadMaxTTL = time.Hour
)

var (
	// errStoredFileNotFound means no stored_files row has this id in this organization.
	errStoredFileNotFound = errors.New("stored file not found")
	// errStoredFileStorageUnavailable means the store a row names is not configured here.
	errStoredFileStorageUnavailable = errors.New("stored file storage unavailable")
	// errStoredFileInvalidInput means a create request is missing what a row needs.
	errStoredFileInvalidInput = errors.New("invalid stored file input")
)

var storedFilePathPartPattern = regexp.MustCompile(`[^a-zA-Z0-9._-]`)

// storedFileRecord is the part of a stored_files row needed to find and serve its bytes.
type storedFileRecord struct {
	ID              string
	OrganizationID  string
	ProjectID       *string
	CreatedByUserID *string
	StorageProvider string
	StorageKey      string
	// Deprecated: a provider URL kept only for rows written to Vercel Blob. Use
	// storedFileService.DownloadURL to get a link to any row.
	StorageURL string
	// Deprecated: a provider URL kept only for rows written to Vercel Blob. Use
	// storedFileService.DownloadURL to get a link to any row.
	DownloadURL *string
	Filename    string
	ContentType string
	ByteSize    int64
	SHA256      string
}

// storedFileDownload is a link to a stored file's bytes. ExpiresAt is nil for a Vercel Blob
// row, whose stored URL does not expire.
type storedFileDownload struct {
	URL       string     `json:"url"`
	ExpiresAt *time.Time `json:"expiresAt"`
}

// storedFileCreateInput describes a new stored file. Body must yield exactly Size bytes.
type storedFileCreateInput struct {
	// ID is optional. A caller that retries a write chooses it, so a retry finds the same row.
	ID                  string
	OrganizationID      string
	ProjectID           *string
	CreatedByUserID     *string
	SourceInteractionID *string
	SourceJobID         *string
	Role                string
	SourceKind          string
	Filename            string
	ContentType         string
	Body                io.Reader
	Size                int64
	Metadata            map[string]any
	// LocationID is where the file is written, from writeLocation. Empty means the default.
	LocationID string
}

// storedFileService reads, deletes, links to and creates stored files. It picks the store
// from each row's storage_provider, so files in Vercel Blob and in object storage both work.
type storedFileService struct {
	pool dictionaryDB
	// objects holds every configured provider, Vercel Blob included, and writes to the chosen one.
	objects *objectstore.Registry
}

// Resolve returns the store that holds the bytes of a row with this storage_provider.
func (s *storedFileService) Resolve(provider string) (objectstore.Store, error) {
	provider = strings.TrimSpace(provider)
	if s.objects == nil {
		return nil, fmt.Errorf("%w: %s", errStoredFileStorageUnavailable, provider)
	}
	store, err := s.objects.Resolve(provider)
	if errors.Is(err, objectstore.ErrUnknownLocation) {
		return nil, fmt.Errorf("%w: %s", errStoredFileStorageUnavailable, provider)
	}
	if err != nil {
		return nil, err
	}
	return store, nil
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
	record := storedFileRecord{ID: storedFileID, OrganizationID: organizationID}
	if strings.TrimSpace(organizationID) == "" || strings.TrimSpace(storedFileID) == "" {
		return storedFileRecord{}, errStoredFileNotFound
	}
	err := s.pool.QueryRow(ctx, `
        select project_id, created_by_user_id::text, storage_provider, storage_key, storage_url, download_url,
            filename, content_type, byte_size, sha256
        from stored_files
        where id=$1 and organization_id=$2`,
		storedFileID, organizationID,
	).Scan(
		&record.ProjectID, &record.CreatedByUserID, &record.StorageProvider, &record.StorageKey, &record.StorageURL, &record.DownloadURL,
		&record.Filename, &record.ContentType, &record.ByteSize, &record.SHA256,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return storedFileRecord{}, errStoredFileNotFound
	}
	if err != nil {
		return storedFileRecord{}, err
	}
	return record, nil
}

// Open streams a stored file's bytes. The caller closes the body. A missing object returns
// objectstore.ErrNotFound.
func (s *storedFileService) Open(ctx context.Context, record storedFileRecord) (io.ReadCloser, objectstore.Info, error) {
	store, err := s.Resolve(record.StorageProvider)
	if err != nil {
		return nil, objectstore.Info{}, err
	}
	return store.Get(ctx, record.StorageKey)
}

// Delete removes a stored file's bytes. It leaves the row to the caller, and succeeds when
// the object is already gone.
func (s *storedFileService) Delete(ctx context.Context, record storedFileRecord) error {
	store, err := s.Resolve(record.StorageProvider)
	if err != nil {
		return err
	}
	err = store.Delete(ctx, record.StorageKey)
	if errors.Is(err, objectstore.ErrNotFound) {
		return nil
	}
	return err
}

// Remove deletes a stored file's row and then its bytes.
func (s *storedFileService) Remove(ctx context.Context, record storedFileRecord) error {
	if s.pool == nil {
		return errStoredFileStorageUnavailable
	}
	if _, err := s.pool.Exec(ctx, `delete from stored_files where id = $1 and organization_id = $2`, record.ID, record.OrganizationID); err != nil {
		return err
	}
	return s.Delete(ctx, record)
}

// DownloadURL returns a link to a stored file's bytes, signed by the provider its row names. It
// lasts ttl (five minutes when ttl is zero, at most an hour). A Vercel Blob row gets the URL stored
// with it, which does not expire, when this service cannot sign for Vercel Blob.
func (s *storedFileService) DownloadURL(ctx context.Context, record storedFileRecord, ttl time.Duration) (storedFileDownload, error) {
	store, err := s.Resolve(record.StorageProvider)
	if err != nil && !errors.Is(err, errStoredFileStorageUnavailable) {
		return storedFileDownload{}, err
	}
	signer, ok := store.(objectstore.Presigner)
	if !ok && strings.TrimSpace(record.StorageProvider) == storedFileProviderVercelBlob {
		url := strings.TrimSpace(record.StorageURL)
		if record.DownloadURL != nil && strings.TrimSpace(*record.DownloadURL) != "" {
			url = strings.TrimSpace(*record.DownloadURL)
		}
		if url == "" {
			return storedFileDownload{}, fmt.Errorf("%w: stored file %s has no Blob URL", errStoredFileStorageUnavailable, record.ID)
		}
		return storedFileDownload{URL: url}, nil
	}
	if err != nil {
		return storedFileDownload{}, err
	}
	if !ok {
		return storedFileDownload{}, fmt.Errorf("%w: %s cannot sign downloads", errStoredFileStorageUnavailable, record.StorageProvider)
	}
	signed, err := signer.PresignDownload(ctx, record.StorageKey, storedFileDownloadTTL(ttl))
	if err != nil {
		return storedFileDownload{}, err
	}
	expiresAt := signed.ExpiresAt
	return storedFileDownload{URL: signed.URL, ExpiresAt: &expiresAt}, nil
}

// Create writes a new file to the provider chosen for uploads and records it. When the
// row cannot be written, the object is removed again.
func (s *storedFileService) Create(ctx context.Context, input storedFileCreateInput) (storedFileRecord, error) {
	if s.objects == nil {
		return storedFileRecord{}, errStoredFileStorageUnavailable
	}
	objects := s.objects
	if input.LocationID != "" {
		chosen, err := s.objects.WithDefault(input.LocationID)
		if err != nil {
			return storedFileRecord{}, fmt.Errorf("%w: %s", errStoredFileStorageUnavailable, input.LocationID)
		}
		objects = chosen
	}
	filename := strings.TrimSpace(input.Filename)
	if strings.TrimSpace(input.OrganizationID) == "" || filename == "" || input.Body == nil || input.Size < 0 ||
		strings.TrimSpace(input.Role) == "" || strings.TrimSpace(input.SourceKind) == "" {
		return storedFileRecord{}, errStoredFileInvalidInput
	}
	contentType := strings.TrimSpace(input.ContentType)
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	metadata := input.Metadata
	if metadata == nil {
		metadata = map[string]any{}
	}
	metadataJSON, err := json.Marshal(metadata)
	if err != nil {
		return storedFileRecord{}, fmt.Errorf("%w: metadata: %w", errStoredFileInvalidInput, err)
	}

	id := strings.TrimSpace(input.ID)
	var keyID string
	if id == "" {
		id = "file_" + uuid.NewString()
		keyID = id
	} else {
		// Retries of one caller-chosen id can race. A key per attempt keeps the losing
		// attempt from replacing or removing the winner's object.
		keyID = id + "-" + uuid.NewString()
	}
	key := storedFileKey(input.OrganizationID, input.ProjectID, keyID, filename)
	hash := sha256.New()
	counted := &storedFileCountingReader{reader: io.TeeReader(input.Body, hash)}
	ref, info, err := objects.Put(ctx, objectstore.PutInput{
		Key:         key,
		Body:        counted,
		Size:        input.Size,
		ContentType: contentType,
		IfAbsent:    true,
	})
	if err != nil {
		return storedFileRecord{}, err
	}
	if counted.read != input.Size {
		_ = s.deleteObject(ref)
		return storedFileRecord{}, fmt.Errorf("%w: read %d bytes, expected %d", errStoredFileInvalidInput, counted.read, input.Size)
	}

	record := storedFileRecord{
		ID:              id,
		OrganizationID:  input.OrganizationID,
		ProjectID:       input.ProjectID,
		CreatedByUserID: input.CreatedByUserID,
		StorageProvider: ref.LocationID,
		StorageKey:      ref.Key,
		StorageURL:      objectstore.StorageURL(ref, info),
		Filename:        filename,
		ContentType:     contentType,
		ByteSize:        input.Size,
		SHA256:          hex.EncodeToString(hash.Sum(nil)),
	}
	if info.DownloadURL != "" {
		record.DownloadURL = &info.DownloadURL
	}
	var etag *string
	if strings.TrimSpace(info.ETag) != "" {
		etag = &info.ETag
	}
	_, err = s.pool.Exec(ctx, `
        insert into stored_files (
            id, organization_id, project_id, created_by_user_id, source_interaction_id, source_job_id, role, source_kind,
            storage_provider, storage_key, storage_url, download_url, filename, content_type, byte_size, sha256, etag, metadata
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::jsonb)`,
		record.ID, record.OrganizationID, record.ProjectID, input.CreatedByUserID, input.SourceInteractionID, input.SourceJobID,
		input.Role, input.SourceKind,
		record.StorageProvider, record.StorageKey, record.StorageURL, record.DownloadURL, record.Filename, record.ContentType,
		record.ByteSize, record.SHA256, etag, string(metadataJSON),
	)
	if err != nil {
		_ = s.deleteObject(ref)
		return storedFileRecord{}, err
	}
	return record, nil
}

// deleteObject removes an object this service just wrote. It runs on a fresh context so the
// cleanup still happens when the request that wrote it was cancelled.
func (s *storedFileService) deleteObject(ref objectstore.Ref) error {
	store, err := s.objects.Resolve(ref.LocationID)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	return store.Delete(ctx, ref.Key)
}

// storedFileKey places a file where the web app places its own, so code that recognises
// stored file keys by their prefix keeps working.
func storedFileKey(organizationID string, projectID *string, id, filename string) string {
	scope := "workspace"
	if projectID != nil && strings.TrimSpace(*projectID) != "" {
		scope = "projects/" + storedFilePathPart(*projectID)
	}
	return strings.Join([]string{
		"organizations", storedFilePathPart(organizationID), scope, "files", id, storedFilePathPart(filename),
	}, "/")
}

func storedFilePathPart(value string) string {
	return storedFilePathPartPattern.ReplaceAllString(value, "_")
}

func storedFileDownloadTTL(ttl time.Duration) time.Duration {
	switch {
	case ttl <= 0:
		return storedFileDownloadDefaultTTL
	case ttl < time.Second:
		return time.Second
	case ttl > storedFileDownloadMaxTTL:
		return storedFileDownloadMaxTTL
	default:
		return ttl
	}
}

type storedFileCountingReader struct {
	reader io.Reader
	read   int64
}

func (r *storedFileCountingReader) Read(p []byte) (int, error) {
	n, err := r.reader.Read(p)
	r.read += int64(n)
	return n, err
}
