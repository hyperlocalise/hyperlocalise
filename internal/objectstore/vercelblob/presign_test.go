package vercelblob

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/stretchr/testify/require"
)

const presignTestKey = "organizations/o/staged/a b+c.json"

// presignTestStore answers POST /signed-token with a fixed token and records what was asked.
func presignTestStore(t *testing.T, access, delegation string) (*Store, *[]map[string]any) {
	t.Helper()
	var asked []map[string]any
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, http.MethodPost, r.Method)
		require.Equal(t, "/signed-token", r.URL.Path)
		require.Equal(t, "Bearer "+testToken, r.Header.Get("authorization"))
		var body map[string]any
		require.NoError(t, json.NewDecoder(r.Body).Decode(&body))
		asked = append(asked, body)
		_ = json.NewEncoder(w).Encode(map[string]any{"delegationToken": delegation, "clientSigningToken": "signing-key"})
	}))
	t.Cleanup(server.Close)
	store, err := New(Config{Token: testToken, Access: access, APIURL: server.URL, HTTPClient: server.Client()})
	require.NoError(t, err)
	return store, &asked
}

// The signatures come from @vercel/blob 2.9.0's presignUrl() for this key, with
// the signing token "signing-key".
func TestPresignUploadSignsAsTheSDKDoes(t *testing.T) {
	const delegation = "PUT_DELEGATION"
	store, asked := presignTestStore(t, "", delegation)
	signed, err := store.PresignUpload(t.Context(), objectstore.Upload{
		Key: presignTestKey, ContentType: "application/json", ContentLength: 7, IfAbsent: true,
	}, 15*time.Minute)
	require.NoError(t, err)

	target, err := url.Parse(signed.URL)
	require.NoError(t, err)
	require.Equal(t, url.Values{
		"pathname":                          {presignTestKey},
		"vercel-blob-allowed-content-types": {"application/json"},
		"vercel-blob-maximum-size-in-bytes": {"7"},
		"vercel-blob-add-random-suffix":     {"false"},
		"vercel-blob-allow-overwrite":       {"false"},
		"vercel-blob-delegation":            {delegation},
		"vercel-blob-signature":             {"jepqiLWmDXD0l5kIyQt1gKUtlXpRomLk0wrfWuy_nps"},
	}, target.Query())
	require.Equal(t, http.MethodPut, signed.Method)
	require.Equal(t, "private", signed.Headers.Get("x-vercel-blob-access"))
	require.Equal(t, "application/json", signed.Headers.Get("x-content-type"))
	require.Empty(t, signed.Headers.Get("authorization"))
	require.WithinDuration(t, time.Now().Add(15*time.Minute), signed.ExpiresAt, time.Minute)

	require.Len(t, *asked, 1)
	require.Equal(t, presignTestKey, (*asked)[0]["pathname"])
	require.Equal(t, []any{"put"}, (*asked)[0]["operations"])
	require.InDelta(t, 7, (*asked)[0]["maximumSizeInBytes"], 0)
	require.InDelta(t, signed.ExpiresAt.UnixMilli(), (*asked)[0]["validUntil"], 0)
}

func TestPresignDownloadSignsAsTheSDKDoes(t *testing.T) {
	store, asked := presignTestStore(t, "", "GET_DELEGATION")
	const host = "https://store123.private.blob.vercel-storage.com/organizations/o/staged/a%20b+c.json"
	for _, key := range []string{presignTestKey, host} {
		signed, err := store.PresignDownload(t.Context(), key, time.Minute)
		require.NoError(t, err)
		require.Equal(t, host+"?vercel-blob-delegation=GET_DELEGATION&vercel-blob-signature=jBxoQ1s-g4soYVOZBt6FYkJPzvhcHMuTCrN_CzV6x3g", signed.URL)
	}
	require.Equal(t, presignTestKey, (*asked)[1]["pathname"])
	require.Equal(t, []any{"get"}, (*asked)[1]["operations"])
}

func TestPresignDownloadLeavesPublicBlobsUnsigned(t *testing.T) {
	store, asked := presignTestStore(t, AccessPublic, "x")
	signed, err := store.PresignDownload(t.Context(), "a.json", time.Minute)
	require.NoError(t, err)
	require.Equal(t, "https://store123.public.blob.vercel-storage.com/a.json", signed.URL)
	require.Empty(t, *asked)
}

func TestPresignRejectsInvalidInput(t *testing.T) {
	store, asked := presignTestStore(t, "", "x")
	_, err := store.PresignUpload(t.Context(), objectstore.Upload{Key: "a", ContentType: "text/plain"}, 2*time.Hour)
	require.ErrorIs(t, err, objectstore.ErrInvalidInput)
	_, err = store.PresignUpload(t.Context(), objectstore.Upload{Key: "a"}, time.Minute)
	require.ErrorIs(t, err, objectstore.ErrInvalidInput)
	_, err = store.PresignDownload(t.Context(), "", time.Minute)
	require.ErrorIs(t, err, objectstore.ErrInvalidInput)
	require.Empty(t, *asked)
}

func TestPresignReportsTokenFailures(t *testing.T) {
	for name, answer := range map[string]http.HandlerFunc{
		"refused":    func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusForbidden) },
		"not JSON":   func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("<html>")) },
		"incomplete": func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(`{"delegationToken":"d"}`)) },
	} {
		t.Run(name, func(t *testing.T) {
			server := httptest.NewServer(answer)
			t.Cleanup(server.Close)
			store, err := New(Config{Token: testToken, APIURL: server.URL, HTTPClient: server.Client()})
			require.NoError(t, err)
			upload, err := store.PresignUpload(t.Context(), objectstore.Upload{Key: "a", ContentType: "text/plain"}, time.Minute)
			require.Error(t, err)
			require.Empty(t, upload.URL)
			download, err := store.PresignDownload(t.Context(), "a", time.Minute)
			require.Error(t, err)
			require.Empty(t, download.URL)
		})
	}

	server := httptest.NewServer(http.NotFoundHandler())
	server.Close()
	store, err := New(Config{Token: testToken, APIURL: server.URL})
	require.NoError(t, err)
	_, err = store.PresignDownload(t.Context(), "a", time.Minute)
	require.ErrorContains(t, err, "vercel blob signed token")
}

func TestPresignDownloadRefusesAnotherStoresURL(t *testing.T) {
	store, asked := presignTestStore(t, "", "x")
	_, err := store.PresignDownload(t.Context(), "https://evil.example/a.json", time.Minute)
	require.Error(t, err)
	require.Empty(t, *asked)
}
