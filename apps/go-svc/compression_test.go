package main

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/stretchr/testify/require"
)

// compressionResponse sends a request as a browser does and returns the body as it was sent.
func compressionResponse(tb testing.TB, server *httptest.Server, path, acceptEncoding string) (*http.Response, []byte) {
	tb.Helper()
	req, err := http.NewRequestWithContext(tb.Context(), http.MethodGet, server.URL+path, nil)
	require.NoError(tb, err)
	// Setting the header also stops Go's client from decompressing the body.
	req.Header.Set("Accept-Encoding", acceptEncoding)
	resp, err := server.Client().Do(req)
	require.NoError(tb, err)
	defer func() { _ = resp.Body.Close() }()
	body, err := io.ReadAll(resp.Body)
	require.NoError(tb, err)
	return resp, body
}

func TestCompressionMiddleware(t *testing.T) {
	large := map[string]string{"text": strings.Repeat("Open the settings. ", 200)}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /large", func(w http.ResponseWriter, _ *http.Request) { writeJSON(w, http.StatusOK, large) })
	mux.HandleFunc("GET /failed", func(w http.ResponseWriter, _ *http.Request) { writeJSON(w, http.StatusConflict, large) })
	mux.HandleFunc("GET /small", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"text": "hi"})
	})
	mux.HandleFunc("GET /unchanged", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNotModified) })
	mux.HandleFunc("GET /image", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(bytes.Repeat([]byte("png"), 2000))
	})
	server := httptest.NewServer(compressionMiddleware(mux))
	defer server.Close()

	for _, tc := range []struct {
		path, acceptEncoding string
		status               int
		compressed           bool
	}{
		{"/large", "gzip, deflate, br, zstd", http.StatusOK, true},
		{"/failed", "gzip", http.StatusConflict, true},
		{"/large", "identity", http.StatusOK, false},
		{"/large", "gzip;q=0", http.StatusOK, false},
		{"/small", "gzip", http.StatusOK, false},
		{"/unchanged", "gzip", http.StatusNotModified, false},
		{"/image", "gzip", http.StatusOK, false},
	} {
		t.Run(tc.path+" "+tc.acceptEncoding, func(t *testing.T) {
			resp, body := compressionResponse(t, server, tc.path, tc.acceptEncoding)
			require.Equal(t, tc.status, resp.StatusCode)
			require.Contains(t, resp.Header.Values("Vary"), "Accept-Encoding")
			if !tc.compressed {
				require.Empty(t, resp.Header.Get("Content-Encoding"))
				return
			}
			require.Equal(t, "gzip", resp.Header.Get("Content-Encoding"))
			reader, err := gzip.NewReader(bytes.NewReader(body))
			require.NoError(t, err)
			var got map[string]string
			require.NoError(t, json.NewDecoder(reader).Decode(&got))
			require.Equal(t, large, got)
		})
	}
}

// A chat reply reaches the reader piece by piece, and its headers before the first piece.
func TestCompressionLeavesStreamsAlone(t *testing.T) {
	for _, path := range []string{"/v1/orgs/acme/iris/chat", "/v1/orgs/acme/automations/assistant/sessions/1/turns"} {
		t.Run(path, func(t *testing.T) {
			next := make(chan struct{})
			server := httptest.NewServer(compressionMiddleware(requestLogMiddleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				rc := http.NewResponseController(w)
				w.Header().Set("Content-Type", "text/event-stream")
				w.WriteHeader(http.StatusOK)
				_ = rc.Flush()
				<-next
				_, _ = io.WriteString(w, "data: one\n\n")
				_ = rc.Flush()
				<-next
			}))))
			defer server.Close()
			defer close(next)

			req, err := http.NewRequestWithContext(t.Context(), http.MethodPost, server.URL+path, nil)
			require.NoError(t, err)
			req.Header.Set("Accept-Encoding", "gzip")
			client := server.Client()
			client.Timeout = 10 * time.Second
			resp, err := client.Do(req)
			require.NoError(t, err)
			defer func() { _ = resp.Body.Close() }()
			require.Empty(t, resp.Header.Get("Content-Encoding"))
			next <- struct{}{}
			piece := make([]byte, len("data: one\n\n"))
			_, err = io.ReadFull(resp.Body, piece)
			require.NoError(t, err)
			require.Equal(t, "data: one\n\n", string(piece))
		})
	}
}

// Handlers find the access line and the connection through the response writer.
func TestCompressionKeepsAccessLineAndWriteDeadline(t *testing.T) {
	var logs bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&logs, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })

	var deadlineErr error
	server := httptest.NewServer(compressionMiddleware(requestLogMiddleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		deadlineErr = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(time.Minute))
		servicelog.NoteCode(w, "too_many_things")
		writeJSON(w, http.StatusConflict, map[string]string{"error": strings.Repeat("too_many_things", 200)})
	}))))
	resp, body := compressionResponse(t, server, "/v1/things", "gzip")
	server.Close()

	require.Equal(t, "gzip", resp.Header.Get("Content-Encoding"))
	require.NoError(t, deadlineErr)
	require.Contains(t, logs.String(), "too_many_things")
	require.Less(t, len(body), 1000)
}

// BenchmarkResponseCompression answers with a page of the editor's list over a real connection, as
// go-svc did before (identity) and as it does for a browser (gzip). "wire-B/op" is what is sent.
func BenchmarkResponseCompression(b *testing.B) {
	for _, stringCount := range []int{10, 100, 1000} {
		segments := make([]map[string]any, stringCount)
		for i := range segments {
			segments[i] = map[string]any{
				"externalStringId": fmt.Sprintf("%08x-7c1e-4b0a-9d55-%012x", i*2654435761%4294967296, i*7919*104729),
				"key":              fmt.Sprintf("screen.%d.title", i),
				"sourceText":       fmt.Sprintf("Open the settings of product %d", i),
				"targetText":       fmt.Sprintf("Ouvrir les paramètres du produit %d", i),
				"sourcePath":       "files/0.json", "status": "draft", "maxLength": nil, "context": nil,
				"tags": []string{}, "isHidden": false, "updatedAt": "2026-01-01T00:00:00.000Z",
			}
		}
		server := httptest.NewServer(compressionMiddleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			writeJSON(w, http.StatusOK, map[string]any{"segments": segments})
		})))
		for _, encoding := range []string{"identity", "gzip"} {
			b.Run(fmt.Sprintf("strings=%d/%s", stringCount, encoding), func(b *testing.B) {
				b.ReportAllocs()
				sent := 0
				for b.Loop() {
					_, body := compressionResponse(b, server, "/", encoding)
					sent = len(body)
				}
				b.ReportMetric(float64(sent), "wire-B/op")
			})
		}
		server.Close()
	}
}
