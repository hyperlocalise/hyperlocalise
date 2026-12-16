package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"os"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
)

// POST /v1/files uploads a source file to a native project. This service stores it and records
// its version itself (source-file-upload-store.go), then asks the web app, server to server, to
// queue the import that turns the file into strings: that workflow runs only there.

const (
	// maxUploadFileBytes is the platform's 25 MiB source file limit.
	maxUploadFileBytes = 25 << 20
	// maxFileUploadBytes leaves room for the form's other fields and part headers.
	maxFileUploadBytes = maxUploadFileBytes + 1<<20
	// fileUploadTimeout covers reading a large body from a slow client and storing it.
	fileUploadTimeout   = 10 * time.Minute
	maxUploadFieldBytes = 4 << 10
	// maxUploadFilenameRunes bounds the file's name, which goes into its blob key and
	// stored_files.filename: a longer one would push the key past the object store's limit.
	maxUploadFilenameRunes = 255

	sourceIngestActionPath = "/api/internal/iris/project-action"
	sourceIngestTimeout    = 30 * time.Second
)

// uploadFieldLimits are the form's text fields and their longest values, as the web app's
// uploadBodySchema allows. sourceLocale and format only matter to projects of another TMS, which
// this route refuses; they are accepted so a request that worked there works here.
var uploadFieldLimits = map[string]int{
	"projectId": 512, "sourcePath": 2048, "branch": 256, "sourceHash": 256, "commitSha": 256,
	"workflowRunId": 256, "keepApproved": 5, "deleteMissingKeys": 5, "sourceLocale": 32, "format": 64,
}

var (
	errUploadTooLarge = errors.New("upload too large")
	errUploadInvalid  = errors.New("invalid upload form")
)

// sourceIngestQueue queues the import of a recorded source file version.
type sourceIngestQueue interface {
	queue(ctx context.Context, actor principal, projectID, versionID string) error
}

func withSourceIngestQueue(queue sourceIngestQueue) handlerOption {
	return func(s *apiServer) { s.ingest = queue }
}

// webSourceIngestQueue calls the web app's internal project action with the service token go-svc
// uses for it.
type webSourceIngestQueue struct {
	baseURL string
	token   string
	http    webhookMintDoer
}

func newSourceIngestQueueFromEnv() sourceIngestQueue {
	baseURL := strings.TrimRight(webAppBaseURLFromEnv(), "/")
	cookiePassword := strings.TrimSpace(os.Getenv("WORKOS_COOKIE_PASSWORD"))
	if baseURL == "" || cookiePassword == "" {
		slog.Warn("source file uploads disabled", "reason", "web app URL or WORKOS_COOKIE_PASSWORD not configured")
		return nil
	}
	return &webSourceIngestQueue{baseURL: baseURL, token: goSvcServiceToken(cookiePassword), http: &http.Client{
		Timeout:       sourceIngestTimeout,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

func (q *webSourceIngestQueue) queue(ctx context.Context, actor principal, projectID, versionID string) error {
	body, err := json.Marshal(map[string]any{
		"action": "queue_source_ingest",
		"payload": map[string]string{
			"organizationId": actor.OrganizationID, "userId": actor.UserID,
			"projectId": projectID, "sourceFileVersionId": versionID,
		},
	})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, q.baseURL+sourceIngestActionPath, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	req.Header.Set(goSvcServiceTokenHeader, q.token)
	resp, err := q.http.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		return fmt.Errorf("queue source ingest: status %d", resp.StatusCode)
	}
	return nil
}

// readSourceUpload reads the multipart form: its text fields and its one non-empty `file` part.
func readSourceUpload(r *http.Request) (sourceUpload, error) {
	reader, err := r.MultipartReader()
	if err != nil {
		return sourceUpload{}, errUploadInvalid
	}
	fields := map[string]string{}
	var upload sourceUpload
	seenFile := false
	for {
		part, err := reader.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return sourceUpload{}, uploadReadError(err)
		}
		name := part.FormName()
		if name == "file" {
			if seenFile {
				return sourceUpload{}, errUploadInvalid
			}
			seenFile = true
			content, err := io.ReadAll(io.LimitReader(part, maxUploadFileBytes+1))
			if err != nil {
				return sourceUpload{}, uploadReadError(err)
			}
			if len(content) > maxUploadFileBytes {
				return sourceUpload{}, errUploadTooLarge
			}
			upload.Content, upload.Filename, upload.ContentType = content, part.FileName(), part.Header.Get("Content-Type")
			continue
		}
		limit, known := uploadFieldLimits[name]
		if _, repeated := fields[name]; !known || repeated || part.FileName() != "" {
			return sourceUpload{}, errUploadInvalid
		}
		value, err := io.ReadAll(io.LimitReader(part, maxUploadFieldBytes+1))
		if err != nil {
			return sourceUpload{}, uploadReadError(err)
		}
		if len(value) > maxUploadFieldBytes || !utf8.Valid(value) {
			return sourceUpload{}, errUploadInvalid
		}
		text := strings.TrimSpace(string(value))
		if utf8.RuneCountInString(text) > limit {
			return sourceUpload{}, errUploadInvalid
		}
		fields[name] = text
	}
	upload.ProjectID = normalizeJobProjectID(fields["projectId"])
	upload.SourcePath = fields["sourcePath"]
	upload.Branch = fields["branch"]
	upload.SourceHash = fields["sourceHash"]
	upload.CommitSHA = fields["commitSha"]
	upload.WorkflowRunID = fields["workflowRunId"]
	switch fields["keepApproved"] {
	case "", "false":
	case "true":
		upload.KeepApproved = true
	default:
		return sourceUpload{}, errUploadInvalid
	}
	switch fields["deleteMissingKeys"] {
	case "", "false":
	case "true":
		upload.DeleteMissingKeys = true
	default:
		return sourceUpload{}, errUploadInvalid
	}
	if upload.ProjectID == "" || len(upload.ProjectID) > 128 || upload.SourcePath == "" || len(upload.Content) == 0 {
		return sourceUpload{}, errUploadInvalid
	}
	if upload.Filename = strings.TrimSpace(upload.Filename); upload.Filename == "" {
		upload.Filename = upload.SourcePath[strings.LastIndex(upload.SourcePath, "/")+1:]
	}
	if !utf8.ValidString(upload.Filename) || utf8.RuneCountInString(upload.Filename) > maxUploadFilenameRunes {
		return sourceUpload{}, errUploadInvalid
	}
	if upload.ContentType == "" {
		upload.ContentType = "application/octet-stream"
	}
	return upload, nil
}

func uploadReadError(err error) error {
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		return errUploadTooLarge
	}
	return errUploadInvalid
}

// extendUploadDeadlines gives a large request body fileUploadTimeout to arrive and be answered:
// the server's read and write timeouts count from the request, and a 25 MiB body takes longer.
// Call it before reading the body.
func extendUploadDeadlines(w http.ResponseWriter) {
	controller := http.NewResponseController(w)
	deadline := time.Now().Add(fileUploadTimeout)
	if err := controller.SetReadDeadline(deadline); err != nil && !errors.Is(err, http.ErrNotSupported) {
		slog.Warn("extend upload read deadline failed", "error", err)
	}
	extendWriteDeadline(w, fileUploadTimeout)
}

// extendWriteDeadline gives the handler timeout from now to finish its response, past the
// server's write timeout, which counts from the request.
func extendWriteDeadline(w http.ResponseWriter, timeout time.Duration) {
	err := http.NewResponseController(w).SetWriteDeadline(time.Now().Add(timeout))
	if err != nil && !errors.Is(err, http.ErrNotSupported) {
		slog.Warn("extend write deadline failed", "error", err)
	}
}

func (s apiServer) fileUpload(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodPost) {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "files:write")
	if !ok {
		return
	}
	var idempotencyKey string
	if keys := r.Header.Values("Idempotency-Key"); len(keys) > 0 {
		if len(keys) != 1 || !validIdempotencyKey(keys[0]) {
			writeError(w, http.StatusBadRequest, "invalid_idempotency_key", "Idempotency-Key must be 1 to 255 printable ASCII characters")
			return
		}
		idempotencyKey = keys[0]
	}
	release, ok := s.uploads.acquire(w, r, p.OrganizationID)
	if !ok {
		return
	}
	defer release()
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
	if s.ingest == nil {
		noteRequest(r, "reason", "web app URL or WORKOS_COOKIE_PASSWORD not configured")
		writeError(w, http.StatusServiceUnavailable, "file_upload_unavailable", "File uploads are temporarily unavailable")
		return
	}
	extendUploadDeadlines(w)
	r.Body = http.MaxBytesReader(w, r.Body, maxFileUploadBytes)
	upload, err := readSourceUpload(r)
	switch {
	case errors.Is(err, errUploadTooLarge):
		tooLarge()
		return
	case err != nil:
		writeError(w, http.StatusBadRequest, "invalid_file_payload", "Send projectId, sourcePath, and one non-empty file")
		return
	}
	if _, supported := nativejob.FileFormatOf(upload.SourcePath); !supported {
		writeError(w, http.StatusBadRequest, "unsupported_file", "Unsupported source file format")
		return
	}
	if idempotencyKey != "" {
		upload.Idempotency = &uploadIdempotency{Key: idempotencyKey, RequestHash: uploadRequestHash(upload)}
	}

	uploaded, err := s.store.uploadSourceFile(r.Context(), p, upload)
	switch {
	case errors.Is(err, errIdempotencyKeyReused):
		writeError(w, http.StatusUnprocessableEntity, "idempotency_key_reused", "Idempotency-Key was already used with a different upload")
		return
	case errors.Is(err, errProjectNotFound):
		writeError(w, http.StatusNotFound, "project_not_found", "Project not found")
		return
	case errors.Is(err, errProjectNotNative):
		writeError(w, http.StatusConflict, "project_not_native", "Uploads through the API are for native projects")
		return
	case errors.Is(err, errSourceUploadsUnavailable):
		logRequestFailure(w, "store_request_failed", "upload source file", err)
		writeError(w, http.StatusServiceUnavailable, "file_upload_unavailable", "File uploads are temporarily unavailable")
		return
	case err != nil:
		writeBranchStoreError(w, err, "upload source file")
		return
	}
	if uploaded.Replayed {
		// The first request queued the import; the web app's sweep queues a lost one again.
		w.Header().Set("Idempotent-Replayed", "true")
		writeUploadedSourceFile(w, http.StatusOK, uploaded)
		return
	}
	// The upload is recorded either way. As in the web app, a failed queue is logged and the
	// response stays 201; uploading the file again queues its import again.
	queueCtx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), sourceIngestTimeout)
	defer cancel()
	if err := s.ingest.queue(queueCtx, p, upload.ProjectID, uploaded.SourceFileVersionID); err != nil {
		slog.Warn("queue source file import failed", "error", err, "source_file_version_id", uploaded.SourceFileVersionID)
	}
	writeUploadedSourceFile(w, http.StatusCreated, uploaded)
}

func writeUploadedSourceFile(w http.ResponseWriter, status int, uploaded uploadedSourceFile) {
	writeJSON(w, status, struct {
		File struct {
			uploadedSourceFile
			Destination string `json:"destination"`
		} `json:"file"`
	}{File: struct {
		uploadedSourceFile
		Destination string `json:"destination"`
	}{uploaded, "native"}})
}
