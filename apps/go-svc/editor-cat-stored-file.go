package main

import (
	"errors"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
)

const editorCatStorageProviderVercelBlob = "vercel_blob"

func (api *editorCatAPI) resolveStoredFileStore(locationID string) (objectstore.Store, error) {
	switch strings.TrimSpace(locationID) {
	case editorCatStorageProviderVercelBlob:
		if api.blobs == nil {
			return nil, editorCatFailure(503, "object_storage_unavailable", "Object storage is unavailable")
		}
		return api.blobs, nil
	default:
		if api.objects == nil {
			return nil, editorCatFailure(503, "object_storage_unavailable", "Object storage is unavailable")
		}
		store, err := api.objects.Resolve(locationID)
		if err != nil {
			if errors.Is(err, objectstore.ErrUnknownLocation) {
				return nil, editorCatFailure(503, "object_storage_unavailable", "Object storage is unavailable")
			}
			return nil, err
		}
		return store, nil
	}
}
