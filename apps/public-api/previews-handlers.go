package main

import (
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/previewbundle"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/visualcapture"
)

// projectPreviews stores one HTML preview bundle. The CLI and the browser extension send it
// here in one request, so neither needs to reach object storage.
func (s apiServer) projectPreviews(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodPost) {
		return
	}
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "strings:write")
	if !ok {
		return
	}
	values := r.URL.Query()
	fitHeight, valid := parseOptionalBool(values.Get("fitHeight"))
	instance := strings.TrimSpace(values.Get("sourceInstance"))
	branch := strings.TrimSpace(values.Get("branch"))
	if !valid || len(instance) > visualcapture.MaxIDLen || len(branch) > 256 {
		writeError(w, http.StatusBadRequest, "invalid_query", "Pass fitHeight=true or false, a sourceInstance of at most 512 bytes and a branch name")
		return
	}
	if contentType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || contentType != "application/zip" {
		writeError(w, http.StatusUnsupportedMediaType, "unsupported_media_type", "Send the preview bundle as application/zip")
		return
	}
	release, ok := s.uploads.acquire(w, r, p.OrganizationID)
	if !ok {
		return
	}
	defer release()
	extendUploadDeadlines(w)
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, visualcapture.MaxHTMLBytes))
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		writeError(w, http.StatusRequestEntityTooLarge, "payload_too_large", "A preview bundle is at most 25 MB")
		return
	}
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_body", "The preview bundle could not be read")
		return
	}
	preview, err := s.store.storePreview(r.Context(), p, projectID, branch, visualcapture.PreviewInput{
		Raw: raw, SourceInstance: instance, FitHeight: fitHeight,
	})
	if err != nil {
		writePreviewError(w, err, "store preview")
		return
	}
	status := http.StatusOK
	if preview.Created {
		status = http.StatusCreated
	}
	writeJSON(w, status, struct {
		Preview visualcapture.Preview `json:"preview"`
	}{preview})
}

// projectPreviewsCheck tells a client which previews changed since they were stored.
func (s apiServer) projectPreviewsCheck(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodPost) {
		return
	}
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "strings:write")
	if !ok {
		return
	}
	branch := strings.TrimSpace(r.URL.Query().Get("branch"))
	if len(branch) > 256 {
		writeError(w, http.StatusBadRequest, "invalid_query", "branch is too long")
		return
	}
	var body struct {
		Captures []visualcapture.DigestCheck `json:"captures"`
	}
	if !decodeJSONBody(w, r, &body) {
		return
	}
	captures, err := s.store.checkPreviews(r.Context(), p, projectID, branch, body.Captures)
	if err != nil {
		writePreviewError(w, err, "check previews")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Captures []visualcapture.DigestCheckResult `json:"captures"`
	}{captures})
}

func writePreviewError(w http.ResponseWriter, err error, operation string) {
	var invalid *previewbundle.ValidationError
	if errors.As(err, &invalid) {
		const code = "visual_context_bundle_invalid"
		servicelog.NoteCode(w, code)
		writeJSON(w, http.StatusUnprocessableEntity, struct {
			Error   string `json:"error"`
			Message string `json:"message"`
			Details struct {
				Problems []previewbundle.Problem `json:"problems"`
			} `json:"details"`
		}{Error: code, Message: "The preview bundle is not valid. Fix the listed problems and upload it again.", Details: struct {
			Problems []previewbundle.Problem `json:"problems"`
		}{invalid.Problems}})
		return
	}
	var refusal *visualcapture.Error
	if errors.As(err, &refusal) {
		code := refusal.Code
		if refusal.Status == http.StatusBadRequest {
			code = "invalid_body"
		}
		writeError(w, refusal.Status, code, refusal.Message)
		return
	}
	writeScreenshotError(w, err, operation)
}
