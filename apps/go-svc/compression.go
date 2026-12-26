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
		if streamsResponse(r.URL.Path) {
			next.ServeHTTP(w, r)
			return
		}
		compressed.ServeHTTP(w, r)
	})
}

// streamsResponse reports the routes that send a reply while it is being written. gzhttp holds the
// headers back until the first byte of the body, and these send them before.
func streamsResponse(path string) bool {
	return strings.HasPrefix(path, "/v1/orgs/") &&
		(strings.HasSuffix(path, "/iris/chat") ||
			strings.Contains(path, "/automations/assistant/sessions/") && strings.HasSuffix(path, "/turns"))
}
