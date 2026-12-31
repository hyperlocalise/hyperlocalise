package httpcompress

import (
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestHandlerCompressesTextOnly(t *testing.T) {
	body := strings.Repeat("Open the settings. ", 200)
	for contentType, compressed := range map[string]bool{
		"application/json": true, "application/xml; charset=utf-8": true, "application/x-tmx+xml": true,
		"text/csv; charset=utf-8": true, "text/plain; charset=utf-8": true,
		"text/event-stream": false, "image/png": false, "application/zip": false, "application/octet-stream": false,
	} {
		t.Run(contentType, func(t *testing.T) {
			handler := Handler(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", contentType)
				_, _ = io.WriteString(w, body)
			}), Text)
			r := httptest.NewRequest(http.MethodGet, "/", nil)
			r.Header.Set("Accept-Encoding", "gzip")
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, r)
			var reader io.Reader = rec.Body
			if compressed {
				require.Equal(t, "gzip", rec.Header().Get("Content-Encoding"))
				unzipped, err := gzip.NewReader(rec.Body)
				require.NoError(t, err)
				reader = unzipped
			} else {
				require.Empty(t, rec.Header().Get("Content-Encoding"))
			}
			got, err := io.ReadAll(reader)
			require.NoError(t, err)
			require.Equal(t, body, string(got))
		})
	}
}
