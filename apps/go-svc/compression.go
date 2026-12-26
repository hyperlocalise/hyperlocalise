package main

import (
	"net/http"
	"strings"

	"github.com/klauspost/compress/gzhttp"
)

// compressionMinBytes is about one network packet. A smaller response arrives no sooner compressed.
const compressionMinBytes = 1024

// compressionMiddleware compresses JSON for clients that accept gzip. Neither the load balancer nor
// the DNS name in front of go-svc compresses. It goes outside requestLogMiddleware, which finds its
// own response writer by type and logs the uncompressed size.
func compressionMiddleware(next http.Handler) http.Handler {
	wrap, err := gzhttp.NewWrapper(
		gzhttp.MinSize(compressionMinBytes),
		gzhttp.ContentTypes([]string{"application/json"}),
		gzhttp.EnableZstd(false),
	)
	if err != nil {
		panic(err) // Only a wrong option above can cause this.
	}
	compressed := wrap(next)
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
