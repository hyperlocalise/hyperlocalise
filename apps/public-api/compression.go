package main

import (
	"net/http"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/httpcompress"
)

// compressionMiddleware goes outside requestLogMiddleware, which finds its own response writer by
// type and logs the uncompressed size.
func compressionMiddleware(next http.Handler) http.Handler {
	compressed := httpcompress.Handler(next, httpcompress.Text)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// A stored file keeps its Content-Length, which clients check downloads against.
		if strings.HasPrefix(r.URL.Path, "/v1/") && strings.HasSuffix(r.URL.Path, "/download") {
			next.ServeHTTP(w, r)
			return
		}
		compressed.ServeHTTP(w, r)
	})
}
