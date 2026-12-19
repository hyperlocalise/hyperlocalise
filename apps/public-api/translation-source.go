package main

import (
	"bytes"
	"net/http"
	"net/url"
	"strings"

	"github.com/google/uuid"
)

const (
	translationSourcePathTemplate = "/api/v1/projects/%s/files/translation-source"
	maxTranslationSourceBodyBytes = 1 << 20
)

var translationSourceHeaders = []string{"Content-Type"}

// projectTranslationSource sends a file's approved translations as a source file to another
// native project (Use translation as source). It checks the request and forwards it to the
// platform's POST /api/v1/projects/{projectId}/files/translation-source route.
func (s apiServer) projectTranslationSource(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodPost) {
		return
	}
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	if _, ok := s.authenticate(w, r, "files:write"); !ok {
		return
	}
	raw, ok := readBodyLimit(w, r, maxTranslationSourceBodyBytes)
	if !ok {
		return
	}
	var body struct {
		SourcePath           *string `json:"sourcePath"`
		DestinationProjectID *string `json:"destinationProjectId"`
		ReplaceVersionID     *string `json:"replaceVersionId"`
	}
	if !decodeJSONBodyLimit(w, r, &body, maxTranslationSourceBodyBytes) {
		return
	}
	if body.SourcePath == nil || body.DestinationProjectID == nil {
		writeError(w, http.StatusBadRequest, "invalid_translation_as_source_payload", "sourcePath and destinationProjectId are required")
		return
	}
	sourcePath := strings.TrimSpace(*body.SourcePath)
	destinationID := strings.TrimSpace(*body.DestinationProjectID)
	if sourcePath == "" || len(sourcePath) > 2048 || destinationID == "" || len(destinationID) > 128 {
		writeError(w, http.StatusBadRequest, "invalid_translation_as_source_payload", "Invalid request body")
		return
	}
	if body.ReplaceVersionID != nil {
		if _, err := uuid.Parse(strings.TrimSpace(*body.ReplaceVersionID)); err != nil {
			writeError(w, http.StatusBadRequest, "invalid_translation_as_source_payload", "replaceVersionId must be a valid UUID")
			return
		}
	}
	s.forwardToPlatform(w, r, platformForward{
		method:             http.MethodPost,
		target:             strings.Replace(translationSourcePathTemplate, "%s", url.PathEscape(projectID), 1),
		body:               bytes.NewReader(raw),
		contentLength:      int64(len(raw)),
		contentType:        "application/json",
		unavailableCode:    "translation_source_unavailable",
		unavailableMessage: "Translation source delivery is temporarily unavailable",
		headers:            translationSourceHeaders,
		writeTimeout:       platformRequestTimeout + writeTimeout,
	})
}
