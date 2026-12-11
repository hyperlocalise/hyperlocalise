package main

import (
	"errors"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
)

// storedFiles reads stored files with the stores this editor was given.
func (api *editorCatAPI) storedFiles() *storedFileService {
	return &storedFileService{pool: api.pool, objects: api.objects, blobs: api.blobs}
}

func (api *editorCatAPI) resolveStoredFileStore(locationID string) (objectstore.Store, error) {
	store, err := api.storedFiles().Resolve(locationID)
	if errors.Is(err, errStoredFileStorageUnavailable) {
		return nil, editorCatFailure(503, "object_storage_unavailable", "Object storage is unavailable")
	}
	return store, err
}
