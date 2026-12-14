package main

import (
	"net/http"
	"net/url"
	"strings"
)

// A language's translations of one source file are rendered by the web app (structured files,
// Office, PDF, HTML, Lottie). This route forwards to the platform's own
// GET /api/v1/projects/{projectId}/translations/download (see platform.go).

const (
	translationsDownloadPathTemplate = "/api/v1/projects/%s/translations/download"
	// maxTranslationBranchLength bounds a native version branch name.
	maxTranslationBranchLength = 128
)

// translationsDownloadHeaders are the platform response headers passed back to the caller.
var translationsDownloadHeaders = []string{
	"Content-Type", "Content-Disposition", "Content-Length", "X-Hyperlocalise-Overflow-Keys",
}

// translationExportFlags are the boolean export options a download accepts, as "true" or "false".
var translationExportFlags = []string{"approvedOnly", "skipUntranslatedStrings", "skipUntranslatedFiles"}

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
	forward := url.Values{"sourcePath": {sourcePath}, "locale": {locale}}
	// Options are forwarded only when given, so the platform's defaults apply otherwise.
	if query.Has("branch") {
		branch := strings.TrimSpace(query.Get("branch"))
		if len(branch) > maxTranslationBranchLength {
			writeError(w, http.StatusBadRequest, "invalid_translation_payload", "branch must be 128 characters or fewer")
			return
		}
		if branch != "" {
			forward.Set("branch", branch)
		}
	}
	for _, name := range translationExportFlags {
		if !query.Has(name) {
			continue
		}
		value := query.Get(name)
		if value != "true" && value != "false" {
			writeError(w, http.StatusBadRequest, "invalid_translation_payload", name+` must be "true" or "false"`)
			return
		}
		forward.Set(name, value)
	}
	// HEAD goes to the platform as HEAD, so no file body crosses back to this service.
	method := http.MethodGet
	if r.Method == http.MethodHead {
		method = http.MethodHead
	}
	s.forwardToPlatform(w, r, platformForward{
		method:             method,
		target:             strings.Replace(translationsDownloadPathTemplate, "%s", url.PathEscape(projectID), 1) + "?" + forward.Encode(),
		unavailableCode:    "translations_download_unavailable",
		unavailableMessage: "Translation downloads are temporarily unavailable",
		headers:            translationsDownloadHeaders,
		// Rendering can take longer than the server's write timeout, which counts from the request.
		writeTimeout: fileDownloadWriteTimeout,
		attachment:   true,
	})
}
