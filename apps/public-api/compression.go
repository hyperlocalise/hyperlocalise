package main

import (
	"net/http"
	"strings"

	"github.com/klauspost/compress/gzhttp"
)

// compressionMinBytes is about one network packet. A smaller response arrives no sooner compressed.
const compressionMinBytes = 1024

// compressionMiddleware compresses the /v1/ API's JSON for clients that accept gzip, as go-svc's
// does: nothing in front of the service compresses. It goes outside requestLogMiddleware, which
// finds its own response writer by type and logs the uncompressed size.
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
		// A stored JSON file keeps its Content-Length, which clients check downloads against.
		if !strings.HasPrefix(r.URL.Path, "/v1/") || strings.HasSuffix(r.URL.Path, "/download") {
			next.ServeHTTP(w, r)
			return
		}
		compressed.ServeHTTP(w, r)
	})
}
