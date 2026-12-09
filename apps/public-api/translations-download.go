package main

import (
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// A language's translations of one source file are rendered by the web app (structured files,
// Office, PDF, HTML, Lottie). This route forwards to the platform's own
// GET /api/v1/projects/{projectId}/translations/download (see platform.go).

const translationsDownloadPathTemplate = "/api/v1/projects/%s/translations/download"

// translationsDownloadHeaders are the platform response headers passed back to the caller.
var translationsDownloadHeaders = []string{
	"Content-Type", "Content-Disposition", "Content-Length", "X-Hyperlocalise-Overflow-Keys",
}

// translationsDownload streams one source file's translations into a language.
func (s apiServer) translationsDownload(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	// The web app authenticates the token again. This local check stays so a bad token or a key
	// without files:read is refused here with the public API's own errors, and so unauthenticated
	// traffic is not proxied to the web app. Membership lookups are cached, so the repeat is cheap.
	if _, ok := s.authenticate(w, r, "files:read"); !ok {
		return
	}
	query := r.URL.Query()
	sourcePath := strings.TrimSpace(query.Get("sourcePath"))
	locale := strings.TrimSpace(query.Get("locale"))
	if sourcePath == "" || len(sourcePath) > 2048 || locale == "" || len(locale) > 32 {
		writeError(w, http.StatusBadRequest, "invalid_translation_payload", "sourcePath and locale are required")
		return
	}
	if s.platform == nil {
		writeError(w, http.StatusServiceUnavailable, "translations_download_unavailable", "Translation downloads are temporarily unavailable")
		return
	}
	target := strings.Replace(translationsDownloadPathTemplate, "%s", url.PathEscape(projectID), 1) +
		"?" + url.Values{"sourcePath": {sourcePath}, "locale": {locale}}.Encode()
	// HEAD goes to the platform as HEAD, so no file body crosses back to this service.
	method := http.MethodGet
	if r.Method == http.MethodHead {
		method = http.MethodHead
	}
	req, err := s.platform.newRequest(r, method, target, nil)
	if err != nil {
		writeError(w, http.StatusServiceUnavailable, "translations_download_unavailable", "Translation downloads are temporarily unavailable")
		return
	}
	// Rendering can take longer than the server's write timeout, which counts from the request.
	if err := http.NewResponseController(w).SetWriteDeadline(time.Now().Add(fileDownloadWriteTimeout)); err != nil &&
		!errors.Is(err, http.ErrNotSupported) {
		slog.Warn("extend download write deadline failed", "error", err)
	}
	req.Header.Set("Accept", "*/*")
	resp, err := s.platform.http.Do(req)
	if err != nil {
		slog.Warn("translations download request failed", "error", err)
		writeError(w, http.StatusServiceUnavailable, "translations_download_unavailable", "Translation downloads are temporarily unavailable")
		return
	}
	defer func() { _ = resp.Body.Close() }()
	if !platformAnswered(resp) {
		writeError(w, http.StatusServiceUnavailable, "translations_download_unavailable", "Translation downloads are temporarily unavailable")
		return
	}
	if resp.StatusCode == http.StatusOK {
		header := w.Header()
		header.Set("Content-Security-Policy", "default-src 'none'; sandbox;")
		header.Set("X-Content-Type-Options", "nosniff")
		header.Set("X-Download-Options", "noopen")
	}
	relayPlatformResponse(w, resp, translationsDownloadHeaders)
}
