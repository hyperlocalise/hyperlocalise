// Package httpcompress compresses the responses of the Go services. Nothing in front of them does:
// neither the load balancer nor the DNS names.
package httpcompress

import (
	"net/http"

	"github.com/klauspost/compress/gzhttp"
)

// minBytes is about one network packet. A smaller response arrives no sooner compressed.
const minBytes = 1024

// Text holds the text formats that the services answer with. Images, PDF, ZIP and Office files are
// compressed already. text/event-stream must stay out: a stream has to arrive as it is written.
var Text = []string{
	"application/json",
	"application/xml", "text/xml", "application/x-tmx+xml", "application/x-tbx+xml", "application/xliff+xml", "application/x-xliff+xml",
	"text/plain", "text/csv", "text/tab-separated-values", "text/html", "text/markdown", "application/yaml",
}

// Handler compresses the responses of next that have one of contentTypes, for clients that accept
// gzip. A compressed response has no Content-Length.
func Handler(next http.Handler, contentTypes []string) http.Handler {
	wrap, err := gzhttp.NewWrapper(
		gzhttp.MinSize(minBytes),
		gzhttp.ContentTypes(contentTypes),
		gzhttp.EnableZstd(false),
	)
	if err != nil {
		panic(err) // Only a wrong option above can cause this.
	}
	return wrap(next)
}
