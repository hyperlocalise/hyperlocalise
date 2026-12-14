package vercelblob

import (
	"fmt"
	"os"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
)

const (
	// LocationID is the storage location of blobs, as stored_files.storage_provider records it.
	LocationID = "vercel_blob"
	// defaultLocationEnv names the location new stored files are written to: vercel_blob or an
	// OBJECT_STORAGE_LOCATIONS ID.
	defaultLocationEnv = "STORED_FILES_DEFAULT_LOCATION"
)

// RegistryFromEnv adds the Vercel Blob store to the object storage locations, so a stored file
// can be written to, read from and signed on either. Either may be nil; it returns nil when both
// are. New files go to STORED_FILES_DEFAULT_LOCATION, or when that is unset to the object
// storage default, or to Vercel Blob when no object storage is configured.
func RegistryFromEnv(objects *objectstore.Registry, blobs *Store) (*objectstore.Registry, error) {
	location := strings.TrimSpace(os.Getenv("STORED_FILES_DEFAULT_LOCATION"))
	if location == "" {
		location = objects.DefaultLocationID()
	}
	if location == "" && blobs != nil {
		location = LocationID
	}
	if location == "" {
		return nil, nil
	}
	var registry *objectstore.Registry
	var err error
	switch {
	case blobs != nil:
		registry, err = objectstore.AddLocation(objects, LocationID, blobs, location)
	case objects != nil:
		registry, err = objects.WithDefault(location)
	default:
		err = objectstore.ErrUnknownLocation
	}
	if err != nil {
		return nil, fmt.Errorf("%s must be %s or an object storage location, and be configured: %w", defaultLocationEnv, LocationID, err)
	}
	return registry, nil
}
