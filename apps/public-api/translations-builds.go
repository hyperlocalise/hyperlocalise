package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"net/url"
	"strings"
	"sync"
)

// Translation builds export many source files and languages into one zip, and translation imports
// load a translated file into a project. The web app runs both as background work; these routes
// check the request and forward it to the platform's own /api/v1 routes (see platform.go).

const (
	translationBuildsPathTemplate  = "/api/v1/projects/%s/translations/builds"
	translationImportsPathTemplate = "/api/v1/projects/%s/translations/imports"
	// maxTranslationBuildBodyBytes bounds a build request: lists of locales and source paths.
	maxTranslationBuildBodyBytes = 64 << 10
)

// translationBuildDownloadHeaders are the platform response headers of a build's zip.
var translationBuildDownloadHeaders = []string{"Content-Type", "Content-Disposition", "Content-Length"}

func projectPlatformPath(template, projectID string, rest ...string) string {
	var path strings.Builder
	path.WriteString(fmtProjectPath(template, projectID))
	for _, part := range rest {
		path.WriteString("/" + url.PathEscape(part))
	}
	return path.String()
}

func fmtProjectPath(template, projectID string) string {
	return strings.Replace(template, "%s", url.PathEscape(projectID), 1)
}

func translationBuildForward(method, target string) platformForward {
	return platformForward{
		method:             method,
		target:             target,
		unavailableCode:    "translations_build_unavailable",
		unavailableMessage: "Translation builds are temporarily unavailable",
		headers:            platformJSONHeaders,
		writeTimeout:       platformRequestTimeout + writeTimeout,
	}
}

// translationBuilds starts a build: POST /v1/projects/{projectId}/translations/builds.
func (s apiServer) translationBuilds(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodPost) {
		return
	}
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	if _, ok := s.authenticate(w, r, "files:read"); !ok {
		return
	}
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "application/json" {
		writeError(w, http.StatusUnsupportedMediaType, "unsupported_media_type", "Use Content-Type: application/json")
		return
	}
	raw, ok := readBodyLimit(w, r, maxTranslationBuildBodyBytes)
	if !ok {
		return
	}
	// The platform checks the fields; here the body only has to be one JSON object.
	var object map[string]json.RawMessage
	if len(bytes.TrimSpace(raw)) == 0 {
		raw = []byte("{}")
	}
	if err := json.Unmarshal(raw, &object); err != nil || object == nil {
		writeError(w, http.StatusBadRequest, "invalid_body", "Request body must be a valid JSON object")
		return
	}
	forward := translationBuildForward(http.MethodPost, fmtProjectPath(translationBuildsPathTemplate, projectID))
	forward.body = bytes.NewReader(raw)
	forward.contentLength = int64(len(raw))
	forward.contentType = "application/json"
	s.forwardToPlatform(w, r, forward)
}

// translationBuild reports a build: GET /v1/projects/{projectId}/translations/builds/{buildId}.
func (s apiServer) translationBuild(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	buildID, ok := pathID(w, r, "buildId")
	if !ok {
		return
	}
	if _, ok := s.authenticate(w, r, "files:read"); !ok {
		return
	}
	s.forwardToPlatform(w, r, translationBuildForward(http.MethodGet,
		projectPlatformPath(translationBuildsPathTemplate, projectID, buildID)))
}

// translationBuildDownload streams a finished build's zip:
// GET /v1/projects/{projectId}/translations/builds/{buildId}/download.
func (s apiServer) translationBuildDownload(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	buildID, ok := pathID(w, r, "buildId")
	if !ok {
		return
	}
	if _, ok := s.authenticate(w, r, "files:read"); !ok {
		return
	}
	method := http.MethodGet
	if r.Method == http.MethodHead {
		method = http.MethodHead
	}
	forward := translationBuildForward(method, projectPlatformPath(translationBuildsPathTemplate, projectID, buildID, "download"))
	forward.headers = translationBuildDownloadHeaders
	forward.writeTimeout = fileDownloadWriteTimeout
	forward.attachment = true
	s.forwardToPlatform(w, r, forward)
}

func translationImportForward(method, target string) platformForward {
	return platformForward{
		method:             method,
		target:             target,
		unavailableCode:    "translations_import_unavailable",
		unavailableMessage: "Translation imports are temporarily unavailable",
		headers:            platformJSONHeaders,
		writeTimeout:       platformRequestTimeout + writeTimeout,
	}
}

// uploadBody passes a request body through and remembers whether it went past its limit.
type uploadBody struct {
	body     io.ReadCloser
	mu       sync.Mutex
	tooLarge bool
}

func (b *uploadBody) Read(p []byte) (int, error) {
	n, err := b.body.Read(p)
	var maxErr *http.MaxBytesError
	if err != nil && errors.As(err, &maxErr) {
		b.mu.Lock()
		b.tooLarge = true
		b.mu.Unlock()
	}
	return n, err
}

func (b *uploadBody) exceeded() bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.tooLarge
}

// translationImports uploads a translated file: POST /v1/projects/{projectId}/translations/imports.
// The multipart body streams to the platform, which reads the form and queues the import.
func (s apiServer) translationImports(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodPost) {
		return
	}
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	p, ok := s.authenticate(w, r, "files:write")
	if !ok {
		return
	}
	mediaType, params, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "multipart/form-data" || params["boundary"] == "" {
		writeError(w, http.StatusUnsupportedMediaType, "unsupported_media_type", "Use Content-Type: multipart/form-data")
		return
	}
	tooLarge := func() {
		writeError(w, http.StatusRequestEntityTooLarge, "file_upload_too_large", "The file must be 25 MiB or smaller")
	}
	if r.ContentLength > maxFileUploadBytes {
		tooLarge()
		return
	}
	if s.platform == nil {
		noteRequest(r, "reason", errPlatformNotConfigured.Error())
		writeError(w, http.StatusServiceUnavailable, "translations_import_unavailable", "Translation imports are temporarily unavailable")
		return
	}
	release, ok := s.uploads.acquire(w, r, p.OrganizationID)
	if !ok {
		return
	}
	defer release()
	extendUploadDeadlines(w)
	body := &uploadBody{body: http.MaxBytesReader(w, r.Body, maxFileUploadBytes)}
	forward := translationImportForward(http.MethodPost, fmtProjectPath(translationImportsPathTemplate, projectID))
	forward.body = body
	forward.contentLength = r.ContentLength
	forward.contentType = r.Header.Get("Content-Type")
	forward.writeTimeout = fileUploadTimeout
	forward.bodyErr = func() bool {
		if body.exceeded() {
			tooLarge()
			return true
		}
		return false
	}
	s.forwardToPlatform(w, r, forward)
}

// translationImport reports an import: GET /v1/projects/{projectId}/translations/imports/{importId}.
func (s apiServer) translationImport(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	importID, ok := pathID(w, r, "importId")
	if !ok {
		return
	}
	if _, ok := s.authenticate(w, r, "files:write"); !ok {
		return
	}
	s.forwardToPlatform(w, r, translationImportForward(http.MethodGet,
		projectPlatformPath(translationImportsPathTemplate, projectID, importID)))
}
