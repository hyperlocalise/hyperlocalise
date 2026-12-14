// Package objectstore defines provider-independent storage for files and bundles.
package objectstore

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

var (
	ErrNotFound        = errors.New("object not found")
	ErrAlreadyExists   = errors.New("object already exists")
	ErrInvalidInput    = errors.New("invalid object storage input")
	ErrUnknownLocation = errors.New("unknown storage location")
)

// Ref is durable identity. Location IDs must not be reassigned to other buckets.
type Ref struct {
	LocationID string `json:"locationId"`
	Key        string `json:"key"`
}

// Info describes an object. ETag is opaque and is not a content checksum.
type Info struct {
	Size         int64             `json:"size"`
	ContentType  string            `json:"contentType"`
	ETag         string            `json:"etag"`
	CacheControl string            `json:"cacheControl,omitempty"`
	Metadata     map[string]string `json:"metadata,omitempty"`
	// URL and DownloadURL are the object's permanent addresses, for providers that have them.
	URL         string `json:"-"`
	DownloadURL string `json:"-"`
}

// StorageURL is what a stored file's row records for an object just written: its permanent
// address, or a reference when the provider has none.
func StorageURL(ref Ref, info Info) string {
	if info.URL != "" {
		return info.URL
	}
	return fmt.Sprintf("object://%s/%s", ref.LocationID, ref.Key)
}

// PutInput streams a known number of bytes. IfAbsent prevents overwrites.
// IfMatch is the opaque ETag from Get or Stat; a mismatch must not replace the object.
// IfAbsent and IfMatch are mutually exclusive.
type PutInput struct {
	Key          string
	Body         io.Reader
	Size         int64
	ContentType  string
	CacheControl string
	Metadata     map[string]string
	IfAbsent     bool
	IfMatch      string
}

// Store owns bytes; callers own authorization and durable object references.
// The caller must close bodies returned by Get. Delete is idempotent.
type Store interface {
	Put(context.Context, PutInput) (Info, error)
	Get(context.Context, string) (io.ReadCloser, Info, error)
	Stat(context.Context, string) (Info, error)
	Delete(context.Context, string) error
	List(context.Context, string) ([]string, error)
}

// Upload describes the headers that must be sent with a signed PUT request.
// A positive ContentLength is signed, so the upload must be exactly that size. Zero leaves the
// size unsigned: the URL then accepts a file of any size, so callers taking a size from a
// client must reject 0.
type Upload struct {
	Key           string `json:"key"`
	ContentType   string `json:"contentType"`
	ContentLength int64  `json:"contentLength,omitempty"`
	IfAbsent      bool   `json:"ifAbsent"`
}

// SignedRequest is temporary access, never a durable object identifier.
type SignedRequest struct {
	URL       string      `json:"url"`
	Method    string      `json:"method"`
	Headers   http.Header `json:"headers"`
	ExpiresAt time.Time   `json:"expiresAt"`
}

// Presigner is separate from Store because not every driver can sign requests.
type Presigner interface {
	PresignUpload(context.Context, Upload, time.Duration) (SignedRequest, error)
	PresignDownload(context.Context, string, time.Duration) (SignedRequest, error)
}

// ValidateKey rejects ambiguous identities without altering valid object names.
func ValidateKey(key string) error {
	if strings.TrimSpace(key) == "" || len(key) > 1024 || strings.ContainsAny(key, "\x00\r\n") {
		return ErrInvalidInput
	}
	return nil
}

// ValidatePut validates the shared contract before a driver performs I/O.
func ValidatePut(input PutInput) error {
	if err := ValidateKey(input.Key); err != nil {
		return err
	}
	if input.Body == nil || input.Size < 0 || input.ContentType == "" {
		return ErrInvalidInput
	}
	if input.IfAbsent && strings.TrimSpace(input.IfMatch) != "" {
		return ErrInvalidInput
	}
	return nil
}

// Registry resolves old references independently of the current write default.
// It is immutable after construction and safe for concurrent use.
type Registry struct {
	locations map[string]Store
	defaultID string
	// files is set when the registry was extended for stored files; objectStorage is then the
	// registry it started from, or nil.
	files         bool
	objectStorage *Registry
}

// NewRegistry copies the configured locations and validates the write default.
func NewRegistry(defaultID string, locations map[string]Store) (*Registry, error) {
	copied := make(map[string]Store, len(locations))
	for id, store := range locations {
		if strings.TrimSpace(id) == "" || store == nil {
			return nil, ErrInvalidInput
		}
		copied[id] = store
	}
	if copied[defaultID] == nil {
		return nil, ErrUnknownLocation
	}
	return &Registry{locations: copied, defaultID: defaultID}, nil
}

// AddLocation returns a registry that also holds store and writes to defaultID. ObjectStorage still
// returns base, which may be nil.
func AddLocation(base *Registry, id string, store Store, defaultID string) (*Registry, error) {
	locations := map[string]Store{id: store}
	if base != nil {
		if _, exists := base.locations[id]; exists {
			return nil, ErrInvalidInput
		}
		for existing, value := range base.locations {
			locations[existing] = value
		}
	}
	extended, err := NewRegistry(defaultID, locations)
	if err != nil {
		return nil, err
	}
	extended.files, extended.objectStorage = true, base.ObjectStorage()
	return extended, nil
}

// WithDefault returns the same locations with another write default. ObjectStorage is unchanged.
func (r *Registry) WithDefault(defaultID string) (*Registry, error) {
	if _, err := r.Resolve(defaultID); err != nil {
		return nil, err
	}
	return &Registry{locations: r.locations, defaultID: defaultID, files: true, objectStorage: r.ObjectStorage()}, nil
}

// ObjectStorage returns the object storage locations alone, with their own write default. Modules
// that have always written to object storage use it, so the provider chosen for stored files never
// applies to them. It is nil when no object storage is configured.
func (r *Registry) ObjectStorage() *Registry {
	if r == nil || !r.files {
		return r
	}
	return r.objectStorage
}

// Resolve never falls back to the write default for an existing reference.
func (r *Registry) Resolve(locationID string) (Store, error) {
	store, ok := r.locations[locationID]
	if !ok {
		return nil, ErrUnknownLocation
	}
	return store, nil
}

// DefaultLocationID returns the configured write location. Callers should use
// the returned location when creating references that must be readable by a
// separate worker process.
func (r *Registry) DefaultLocationID() string {
	if r == nil {
		return ""
	}
	return r.defaultID
}

// Presigner resolves a location that supports temporary upload/download URLs.
func (r *Registry) Presigner(locationID string) (Presigner, error) {
	store, err := r.Resolve(locationID)
	if err != nil {
		return nil, err
	}
	signer, ok := store.(Presigner)
	if !ok {
		return nil, ErrInvalidInput
	}
	return signer, nil
}

// Put writes to the default and returns the reference callers must persist.
func (r *Registry) Put(ctx context.Context, input PutInput) (Ref, Info, error) {
	info, err := r.locations[r.defaultID].Put(ctx, input)
	if err != nil {
		return Ref{}, Info{}, fmt.Errorf("put object: %w", err)
	}
	return Ref{LocationID: r.defaultID, Key: input.Key}, info, nil
}
