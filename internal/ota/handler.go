package ota

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
)

const publicHashPattern = `^[0-9a-f]{32}$`

type Handler struct {
	lookup Lookup
}

func NewHandler(lookup Lookup) *Handler {
	return &Handler{lookup: lookup}
}

func (h *Handler) Register(mux *http.ServeMux) {
	wrap := func(next http.HandlerFunc) http.Handler {
		return cors(http.HandlerFunc(next))
	}
	mux.Handle("GET /ota/{hash}/manifest.json", wrap(h.manifest))
	mux.Handle("HEAD /ota/{hash}/manifest.json", wrap(h.manifest))
	mux.Handle("OPTIONS /ota/{hash}/manifest.json", wrap(h.manifest))
	mux.Handle("GET /ota/{hash}/content/{locale}/{path...}", wrap(h.content))
	mux.Handle("HEAD /ota/{hash}/content/{locale}/{path...}", wrap(h.content))
	mux.Handle("OPTIONS /ota/{hash}/content/{locale}/{path...}", wrap(h.content))
}

func cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "If-None-Match")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (h *Handler) manifest(w http.ResponseWriter, r *http.Request) {
	hash, ok := h.hash(w, r)
	if !ok {
		return
	}
	manifest, err := h.lookup.Manifest(r.Context(), hash)
	if err != nil {
		lookupFailed(w, err)
		return
	}
	if len(manifest) == 0 {
		manifest = []byte(`{}`)
	}
	send(w, r, "application/json; charset=utf-8", manifest)
}

func (h *Handler) content(w http.ResponseWriter, r *http.Request) {
	hash, ok := h.hash(w, r)
	if !ok {
		return
	}
	locale := r.PathValue("locale")
	path := strings.Trim(r.PathValue("path"), "/")
	if locale == "" || path == "" || strings.Contains(path, "..") {
		missing(w)
		return
	}
	body, format, err := h.lookup.Content(r.Context(), hash, locale, path)
	if err != nil {
		lookupFailed(w, err)
		return
	}
	send(w, r, contentType(format), []byte(body))
}

// hash is the distribution's hash from the path. It answers the request when there is none.
func (h *Handler) hash(w http.ResponseWriter, r *http.Request) (string, bool) {
	hash := strings.ToLower(r.PathValue("hash"))
	if len(hash) != 32 || strings.Trim(hash, "0123456789abcdef") != "" || h == nil || h.lookup == nil {
		missing(w)
		return "", false
	}
	return hash, true
}

// send answers with body, or with 304 when the client already has it. The ETag is weak because the
// same one goes with the compressed body.
func send(w http.ResponseWriter, r *http.Request, contentType string, body []byte) {
	sum := sha256.Sum256(body)
	tag := `"` + hex.EncodeToString(sum[:16]) + `"`
	w.Header().Set("ETag", "W/"+tag)
	w.Header().Set("Cache-Control", "public, max-age=3600")
	if matchesETag(r.Header.Values("If-None-Match"), tag) {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	w.Header().Set("Content-Type", contentType)
	w.WriteHeader(http.StatusOK)
	if r.Method != http.MethodHead {
		_, _ = w.Write(body)
	}
}

func matchesETag(headers []string, tag string) bool {
	for _, candidate := range strings.Split(strings.Join(headers, ","), ",") {
		candidate = strings.TrimSpace(candidate)
		if candidate == "*" || strings.TrimPrefix(candidate, "W/") == tag {
			return true
		}
	}
	return false
}

func lookupFailed(w http.ResponseWriter, err error) {
	if errors.Is(err, ErrNotFound) {
		missing(w)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusInternalServerError)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": "general"})
}

func missing(w http.ResponseWriter) {
	w.WriteHeader(http.StatusNotFound)
}

func contentType(format string) string {
	switch format {
	case "android_xml", "android-xml":
		return "application/xml; charset=utf-8"
	case "ios_strings", "ios-strings":
		return "text/plain; charset=utf-8"
	default:
		return "application/json; charset=utf-8"
	}
}

var _ = publicHashPattern
