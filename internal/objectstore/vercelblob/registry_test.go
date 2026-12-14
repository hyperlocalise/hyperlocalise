package vercelblob

import (
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/stretchr/testify/require"
)

func TestRegistryFromEnv(t *testing.T) {
	objects, err := objectstore.NewRegistry("s3-files", map[string]objectstore.Store{"s3-files": memory.New()})
	require.NoError(t, err)
	blobs, err := New(Config{Token: testToken})
	require.NoError(t, err)

	for _, tc := range []struct {
		name, setting string
		objects       *objectstore.Registry
		blobs         *Store
		want, workers string
		fails         bool
	}{
		{name: "S3 by default", objects: objects, blobs: blobs, want: "s3-files", workers: "s3-files"},
		{name: "Blob when chosen", setting: LocationID, objects: objects, blobs: blobs, want: LocationID, workers: "s3-files"},
		{name: "S3 when chosen", setting: "s3-files", objects: objects, blobs: blobs, want: "s3-files", workers: "s3-files"},
		{name: "S3 only", objects: objects, want: "s3-files", workers: "s3-files"},
		{name: "Blob only", blobs: blobs, want: LocationID},
		{name: "nothing configured"},
		{name: "Blob chosen without a token", setting: LocationID, objects: objects, fails: true},
		{name: "unknown location", setting: "gone", objects: objects, blobs: blobs, fails: true},
		{name: "chosen with nothing configured", setting: "s3-files", fails: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv(defaultLocationEnv, tc.setting)
			registry, err := RegistryFromEnv(tc.objects, tc.blobs)
			if tc.fails {
				require.ErrorIs(t, err, objectstore.ErrUnknownLocation)
				return
			}
			require.NoError(t, err)
			require.Equal(t, tc.want, registry.DefaultLocationID())
			require.Equal(t, tc.workers, registry.Workers().DefaultLocationID())
			if tc.blobs != nil {
				_, err = registry.Presigner(LocationID)
				require.NoError(t, err)
			}
		})
	}
}
