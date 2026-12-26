package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestCompressionMiddleware(t *testing.T) {
	large := map[string]string{"text": strings.Repeat("Open the settings. ", 200)}
	csv := strings.Repeat("en,fr,Home,Accueil\n", 200)
	mux := http.NewServeMux()
	reply := func(w http.ResponseWriter, _ *http.Request) { writeJSON(w, http.StatusOK, large) }
	mux.HandleFunc("GET /v1/strings", reply)
	mux.HandleFunc("GET /v1/files/1/download", reply)
	mux.HandleFunc("GET /ota/manifest", reply)
	mux.HandleFunc("GET /v1/small", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"text": "hi"})
	})
	mux.HandleFunc("GET /v1/export", func(w http.ResponseWriter, r *http.Request) {
		sent := false
		writeInterchangeFile(w, r, interchangeFile{ContentType: "text/csv", Filename: "a.csv", Body: []byte(csv), more: func(context.Context) ([]byte, error) {
			if sent {
				return nil, nil
			}
			sent = true
			return []byte(csv), nil
		}})
	})
	server := httptest.NewServer(compressionMiddleware(requestLogMiddleware(mux)))
	defer server.Close()
	get := func(path, acceptEncoding string) (string, []byte) {
		req, err := http.NewRequestWithContext(t.Context(), http.MethodGet, server.URL+path, nil)
		require.NoError(t, err)
		// Setting the header also stops Go's client from decompressing the body.
		req.Header.Set("Accept-Encoding", acceptEncoding)
		resp, err := server.Client().Do(req)
		require.NoError(t, err)
		defer func() { _ = resp.Body.Close() }()
		body, err := io.ReadAll(resp.Body)
		require.NoError(t, err)
		return resp.Header.Get("Content-Encoding"), body
	}

	encoding, body := get("/v1/strings", "gzip, deflate, br")
	require.Equal(t, "gzip", encoding)
	reader, err := gzip.NewReader(bytes.NewReader(body))
	require.NoError(t, err)
	var got map[string]string
	require.NoError(t, json.NewDecoder(reader).Decode(&got))
	require.Equal(t, large, got)

	for path, acceptEncoding := range map[string]string{
		"/v1/strings": "identity", "/v1/small": "gzip", "/v1/files/1/download": "gzip", "/ota/manifest": "gzip",
	} {
		encoding, _ = get(path, acceptEncoding)
		require.Empty(t, encoding, path)
	}
	encoding, body = get("/v1/export", "gzip")
	require.Empty(t, encoding)
	require.Equal(t, csv+csv, string(body))
}
