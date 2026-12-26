// Package storedfile reads, links to and writes stored files: the stored_files rows and their bytes,
// wherever each row's storage_provider says they are (Vercel Blob or an object storage location).
// go-svc serves the web app's file routes with it, and the Lambdas use it to read job sources and
// write job outputs. See docs/adr/2026-12-14-stored-file-providers-design.md.
package storedfile

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/vercelblob"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// ProviderVercelBlob is the storage_provider of every file the web app wrote to Vercel Blob. Any
// other value names an object storage location in the registry.
const ProviderVercelBlob = vercelblob.LocationID

const (
	// DownloadDefaultTTL is how long a signed download URL lasts when the caller does not ask for
	// a time.
	DownloadDefaultTTL = 5 * time.Minute
	// DownloadMaxTTL is the longest a signed download URL may last.
	DownloadMaxTTL = time.Hour
	// cleanupTimeout bounds removing an object this service just wrote.
	cleanupTimeout = 30 * time.Second
	// defaultContentType is a file's type when the caller names none.
	defaultContentType = "application/octet-stream"
)

var (
	// ErrNotFound means no stored_files row has this id in this organization.
	ErrNotFound = errors.New("stored file not found")
	// ErrStorageUnavailable means the store a row names is not configured here.
	ErrStorageUnavailable = errors.New("stored file storage unavailable")
	// ErrInvalidInput means a create request is missing what a row needs.
	ErrInvalidInput = errors.New("invalid stored file input")
)

var pathPartPattern = regexp.MustCompile(`[^a-zA-Z0-9._-]`)

// DB is the part of a pool or transaction the service uses.
type DB interface {
	QueryRow(context.Context, string, ...any) pgx.Row
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
}

// Record is the part of a stored_files row needed to find and serve its bytes.
type Record struct {
	ID              string
	OrganizationID  string
	ProjectID       *string
	CreatedByUserID *string
	// SourceInteractionID is the conversation the file came from, if any.
	SourceInteractionID *string
	StorageProvider     string
	StorageKey          string
	// Deprecated: a provider URL kept only for rows written to Vercel Blob. Use
	// Service.DownloadURL to get a link to any row.
	StorageURL string
	// Deprecated: a provider URL kept only for rows written to Vercel Blob. Use
	// Service.DownloadURL to get a link to any row.
	DownloadURL *string
	Filename    string
	ContentType string
	ByteSize    int64
	SHA256      string
}

// Download is a link to a stored file's bytes. ExpiresAt is nil for a Vercel Blob row, whose
// stored URL does not expire.
type Download struct {
	URL       string     `json:"url"`
	ExpiresAt *time.Time `json:"expiresAt"`
}

// CreateInput describes a new stored file. Body must yield exactly Size bytes.
type CreateInput struct {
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
	// LocationID is where the file is written. Empty means the registry's default.
	LocationID string
}

// Service reads, deletes, links to and creates stored files. It picks the store from each row's
// storage_provider, so files in Vercel Blob and in object storage both work.
type Service struct {
	DB DB
	// Objects holds every configured provider, Vercel Blob included, and writes to the default.
	Objects *objectstore.Registry
}

// Resolve returns the store that holds the bytes of a row with this storage_provider.
func (s *Service) Resolve(provider string) (objectstore.Store, error) {
	provider = strings.TrimSpace(provider)
	if s.Objects == nil {
		return nil, fmt.Errorf("%w: %s", ErrStorageUnavailable, provider)
	}
	store, err := s.Objects.Resolve(provider)
	if errors.Is(err, objectstore.ErrUnknownLocation) {
		return nil, fmt.Errorf("%w: %s", ErrStorageUnavailable, provider)
	}
	if err != nil {
		return nil, err
	}
	return store, nil
}

// Load reads a stored file's row. It returns ErrNotFound when the organization has no file with
// this id.
func (s *Service) Load(ctx context.Context, organizationID, storedFileID string) (Record, error) {
	if strings.TrimSpace(organizationID) == "" || strings.TrimSpace(storedFileID) == "" {
		return Record{}, ErrNotFound
	}
	if s.DB == nil {
		return Record{}, ErrStorageUnavailable
	}
	record := Record{ID: storedFileID, OrganizationID: organizationID}
	err := s.DB.QueryRow(ctx, `
        select project_id, created_by_user_id::text, source_interaction_id::text, storage_provider, storage_key, storage_url, download_url,
            filename, content_type, byte_size, sha256
        from stored_files
        where id=$1 and organization_id=$2`,
		storedFileID, organizationID,
	).Scan(
		&record.ProjectID, &record.CreatedByUserID, &record.SourceInteractionID, &record.StorageProvider, &record.StorageKey, &record.StorageURL, &record.DownloadURL,
		&record.Filename, &record.ContentType, &record.ByteSize, &record.SHA256,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return Record{}, ErrNotFound
	}
	if err != nil {
		return Record{}, err
	}
	return record, nil
}

// Open streams a stored file's bytes. The caller closes the body. A missing object returns
// objectstore.ErrNotFound.
func (s *Service) Open(ctx context.Context, record Record) (io.ReadCloser, objectstore.Info, error) {
	store, err := s.Resolve(record.StorageProvider)
	if err != nil {
		return nil, objectstore.Info{}, err
	}
	return store.Get(ctx, record.StorageKey)
}

// ReadAll reads a stored file's bytes, at most limit of them when limit is positive.
func (s *Service) ReadAll(ctx context.Context, record Record, limit int64) ([]byte, error) {
	body, _, err := s.Open(ctx, record)
	if err != nil {
		return nil, err
	}
	defer func() { _ = body.Close() }()
	reader := io.Reader(body)
	if limit > 0 {
		reader = io.LimitReader(body, limit+1)
	}
	content, err := io.ReadAll(reader)
	if err != nil {
		return nil, err
	}
	if limit > 0 && int64(len(content)) > limit {
		return nil, fmt.Errorf("stored file %s is larger than %d bytes", record.ID, limit)
	}
	return content, nil
}

// Delete removes a stored file's bytes. It leaves the row to the caller, and succeeds when the
// object is already gone.
func (s *Service) Delete(ctx context.Context, record Record) error {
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
func (s *Service) Remove(ctx context.Context, record Record) error {
	if s.DB == nil {
		return ErrStorageUnavailable
	}
	if _, err := s.DB.Exec(ctx, `delete from stored_files where id = $1 and organization_id = $2`, record.ID, record.OrganizationID); err != nil {
		return err
	}
	return s.Delete(ctx, record)
}

// DownloadURL returns a link to a stored file's bytes, signed by the provider its row names. It
// lasts ttl (five minutes when ttl is zero, at most an hour). A Vercel Blob row gets the URL stored
// with it, which does not expire, when this service cannot sign for Vercel Blob.
func (s *Service) DownloadURL(ctx context.Context, record Record, ttl time.Duration) (Download, error) {
	store, err := s.Resolve(record.StorageProvider)
	if err != nil && !errors.Is(err, ErrStorageUnavailable) {
		return Download{}, err
	}
	signer, ok := store.(objectstore.Presigner)
	if !ok && strings.TrimSpace(record.StorageProvider) == ProviderVercelBlob {
		url := strings.TrimSpace(record.StorageURL)
		if record.DownloadURL != nil && strings.TrimSpace(*record.DownloadURL) != "" {
			url = strings.TrimSpace(*record.DownloadURL)
		}
		if url == "" {
			return Download{}, fmt.Errorf("%w: stored file %s has no Blob URL", ErrStorageUnavailable, record.ID)
		}
		return Download{URL: url}, nil
	}
	if err != nil {
		return Download{}, err
	}
	if !ok {
		return Download{}, fmt.Errorf("%w: %s cannot sign downloads", ErrStorageUnavailable, record.StorageProvider)
	}
	signed, err := signer.PresignDownload(ctx, record.StorageKey, DownloadTTL(ttl))
	if err != nil {
		return Download{}, err
	}
	expiresAt := signed.ExpiresAt
	return Download{URL: signed.URL, ExpiresAt: &expiresAt}, nil
}

// Create writes a new file to the chosen provider and records it. When the row cannot be
// written, the object is removed again.
func (s *Service) Create(ctx context.Context, input CreateInput) (Record, error) {
	if s.Objects == nil {
		return Record{}, ErrStorageUnavailable
	}
	objects := s.Objects
	if input.LocationID != "" {
		chosen, err := s.Objects.WithDefault(input.LocationID)
		if err != nil {
			return Record{}, fmt.Errorf("%w: %s", ErrStorageUnavailable, input.LocationID)
		}
		objects = chosen
	}
	filename := strings.TrimSpace(input.Filename)
	if strings.TrimSpace(input.OrganizationID) == "" || filename == "" || input.Body == nil || input.Size < 0 ||
		strings.TrimSpace(input.Role) == "" || strings.TrimSpace(input.SourceKind) == "" {
		return Record{}, ErrInvalidInput
	}
	if s.DB == nil {
		return Record{}, ErrStorageUnavailable
	}
	contentType := strings.TrimSpace(input.ContentType)
	if contentType == "" {
		contentType = defaultContentType
	}
	metadata := input.Metadata
	if metadata == nil {
		metadata = map[string]any{}
	}
	metadataJSON, err := json.Marshal(metadata)
	if err != nil {
		return Record{}, fmt.Errorf("%w: metadata: %w", ErrInvalidInput, err)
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
	key := Key(input.OrganizationID, input.ProjectID, keyID, filename)
	hash := sha256.New()
	counted := &countingReader{reader: io.TeeReader(input.Body, hash)}
	ref, info, err := objects.Put(ctx, objectstore.PutInput{
		Key:         key,
		Body:        counted,
		Size:        input.Size,
		ContentType: contentType,
		IfAbsent:    true,
	})
	if err != nil {
		return Record{}, err
	}
	if counted.read != input.Size {
		_ = s.DeleteObject(ref)
		return Record{}, fmt.Errorf("%w: read %d bytes, expected %d", ErrInvalidInput, counted.read, input.Size)
	}

	record := Record{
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
	_, err = s.DB.Exec(ctx, `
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
		_ = s.DeleteObject(ref)
		return Record{}, err
	}
	return record, nil
}

// DeleteObject removes an object this service just wrote. It runs on a fresh context so the
// cleanup still happens when the request that wrote it was cancelled.
func (s *Service) DeleteObject(ref objectstore.Ref) error {
	if s.Objects == nil {
		return ErrStorageUnavailable
	}
	store, err := s.Objects.Resolve(ref.LocationID)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), cleanupTimeout)
	defer cancel()
	return store.Delete(ctx, ref.Key)
}

// Key places a file where the web app places its own, so code that recognises stored file keys
// by their prefix keeps working.
func Key(organizationID string, projectID *string, id, filename string) string {
	scope := "workspace"
	if projectID != nil && strings.TrimSpace(*projectID) != "" {
		scope = "projects/" + PathPart(*projectID)
	}
	return strings.Join([]string{
		"organizations", PathPart(organizationID), scope, "files", id, PathPart(filename),
	}, "/")
}

// PathPart makes a value safe as one part of an object key.
func PathPart(value string) string {
	return pathPartPattern.ReplaceAllString(value, "_")
}

// DownloadTTL clamps a requested link lifetime: the default for zero, at least a second and at
// most DownloadMaxTTL.
func DownloadTTL(ttl time.Duration) time.Duration {
	switch {
	case ttl <= 0:
		return DownloadDefaultTTL
	case ttl < time.Second:
		return time.Second
	case ttl > DownloadMaxTTL:
		return DownloadMaxTTL
	default:
		return ttl
	}
}

type countingReader struct {
	reader io.Reader
	read   int64
}

func (r *countingReader) Read(p []byte) (int, error) {
	n, err := r.reader.Read(p)
	r.read += int64(n)
	return n, err
}
