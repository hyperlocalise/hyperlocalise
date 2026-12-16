package vercelblob

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestFromEnvAddresses(t *testing.T) {
	t.Setenv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_store123_secret")
	t.Setenv("VERCEL_BLOB_API_URL", "")
	t.Setenv("VERCEL_BLOB_STORE_URL", "")

	store, err := FromEnv()
	require.NoError(t, err)
	require.Equal(t, DefaultAPIURL, store.apiURL)
	require.Equal(t, "https://store123.private.blob.vercel-storage.com", store.blobBaseURL)

	t.Setenv("VERCEL_BLOB_API_URL", "http://blob.localhost:4030/api/blob")
	t.Setenv("VERCEL_BLOB_STORE_URL", "http://blob.localhost:4030/")
	store, err = FromEnv()
	require.NoError(t, err)
	require.Equal(t, "http://blob.localhost:4030/api/blob", store.apiURL)
	require.Equal(t, "http://blob.localhost:4030", store.blobBaseURL)
}
