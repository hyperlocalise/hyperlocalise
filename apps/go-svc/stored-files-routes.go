package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"mime/multipart"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
)

const (
	// maxStoredFileCreateBytes bounds one file a server caller stores through go-svc.
	maxStoredFileCreateBytes = 512 << 20
	// maxStoredFileCreateMetadataBytes bounds the JSON part that describes the file.
	maxStoredFileCreateMetadataBytes = 64 << 10
	// storedFileTransferBaseTimeout is the deadline a stored file transfer gets before its size
	// is counted. It matches the server-wide read and write timeouts.
	storedFileTransferBaseTimeout = 75 * time.Second
	// storedFileTransferMinBytesPerSecond is the slowest client a stored file transfer allows
	// for: 64 KiB/s, so a 25 MB download gets about 7 minutes on top of the base.
	storedFileTransferMinBytesPerSecond = 64 << 10
	// storedFileTransferMaxTimeout caps the deadline for the largest files.
	storedFileTransferMaxTimeout = 2 * time.Hour
)

// storedFileTransferTimeout sizes a read or write deadline to the bytes a stored file moves,
// because the server-wide 75s deadlines cut off large files sent to slow clients.
func storedFileTransferTimeout(byteSize int64) time.Duration {
	if byteSize <= 0 {
		return storedFileTransferBaseTimeout
	}
	extra := time.Duration(byteSize/storedFileTransferMinBytesPerSecond) * time.Second
	return min(storedFileTransferBaseTimeout+extra, storedFileTransferMaxTimeout)
}

func setStoredFileTransferDeadlines(w http.ResponseWriter, byteSize int64, read bool) {
	deadline := time.Now().Add(storedFileTransferTimeout(byteSize))
	controller := http.NewResponseController(w)
	if read {
		if err := controller.SetReadDeadline(deadline); err != nil && !errors.Is(err, http.ErrNotSupported) {
			slog.Warn("stored_file_read_deadline_failed", "error", err)
		}
	}
	if err := controller.SetWriteDeadline(deadline); err != nil && !errors.Is(err, http.ErrNotSupported) {
		slog.Warn("stored_file_write_deadline_failed", "error", err)
	}
}

// storedFileRefRequest names one stored file. The web app sends it on service-token calls,
// where the organization comes from the caller instead of a session.
type storedFileRefRequest struct {
	OrganizationID   string `json:"organizationId"`
	StoredFileID     string `json:"storedFileId"`
	ExpiresInSeconds int64  `json:"expiresInSeconds,omitempty"`
}

// storedFileCreateMetadata is the "metadata" part of a create request. It comes before the
// "file" part so the file can stream straight to storage with its size known.
type storedFileCreateMetadata struct {
	ID                  string         `json:"id,omitempty"`
	OrganizationID      string         `json:"organizationId"`
	ProjectID           *string        `json:"projectId,omitempty"`
	CreatedByUserID     *string        `json:"createdByUserId,omitempty"`
	SourceInteractionID *string        `json:"sourceInteractionId,omitempty"`
	SourceJobID         *string        `json:"sourceJobId,omitempty"`
	Role                string         `json:"role"`
	SourceKind          string         `json:"sourceKind"`
	Filename            string         `json:"filename"`
	ContentType         string         `json:"contentType,omitempty"`
	ByteSize            int64          `json:"byteSize"`
	Metadata            map[string]any `json:"metadata,omitempty"`
	// StorageProvider is s3 or vercel_blob. Empty means the configured default.
	StorageProvider string `json:"storageProvider,omitempty"`
}

// registerStoredFileRoutes adds the service-token routes the web app uses to read, delete,
// link to and create stored files, whichever store holds them.
func registerStoredFileRoutes(mux *http.ServeMux, h *handler) {
	internal := func(pattern string, fn http.HandlerFunc) {
		mux.HandleFunc(pattern, func(w http.ResponseWriter, r *http.Request) {
			if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
				writeUnauthorized(w, "service authentication unavailable")
				return
			}
			if !requireServerCallToken(w, r) {
				return
			}
			w.Header().Set("Cache-Control", "no-store")
			if h.storedFiles == nil || h.storedFiles.pool == nil {
				writeStoredFileError(w, r, errStoredFileStorageUnavailable)
				return
			}
			fn(w, r)
		})
	}
	internal("POST /internal/stored-files/read", h.readStoredFile)
	internal("POST /internal/stored-files/delete", h.deleteStoredFile)
	internal("POST /internal/stored-files/download-url", h.storedFileDownloadURL)
	internal("POST /internal/stored-files", h.createStoredFile)
	internal("POST /internal/uploads", h.startVisitorUpload)
	internal("POST /internal/uploads/claim", h.claimUploadForServer)
}

// visitorUploadStartRequest is the web app starting an upload for a web chat visitor it has
// checked. Visitor is the web app's own name for them; the claim must repeat it.
type visitorUploadStartRequest struct {
	OrganizationID string `json:"organizationId"`
	Visitor        string `json:"visitor"`
	Purpose        string `json:"purpose"`
	Filename       string `json:"filename"`
	ContentType    string `json:"contentType"`
	ByteSize       int64  `json:"byteSize"`
	// StorageProvider is s3 or vercel_blob. Empty means the configured default.
	StorageProvider string `json:"storageProvider,omitempty"`
}

func (h *handler) startVisitorUpload(w http.ResponseWriter, r *http.Request) {
	var req visitorUploadStartRequest
	if !decodeProviderRequest(w, r, &req) {
		return
	}
	organizationID := strings.TrimSpace(req.OrganizationID)
	visitorHash := uploadVisitorHash(req.Visitor)
	if organizationID == "" || visitorHash == "" {
		writeBadRequest(w, r, "organizationId and visitor are required")
		return
	}
	if req.Purpose != uploadPurposeWebChatImage {
		writeBadRequest(w, r, "unknown visitor upload purpose")
		return
	}
	if h.storedFiles.objects == nil {
		writeStoredFileError(w, r, errStoredFileStorageUnavailable)
		return
	}
	filename, contentType, err := checkUploadFile(uploadPurposeRules[req.Purpose], req.Filename, req.ContentType, req.ByteSize)
	if err != nil {
		writeUploadClaimError(w, r, err)
		return
	}
	started, err := h.storedFiles.signUpload(r.Context(), req.StorageProvider, uploadToken{
		OrganizationID: organizationID,
		VisitorHash:    visitorHash,
		Purpose:        req.Purpose,
		Size:           req.ByteSize,
		ContentType:    contentType,
		Filename:       filename,
	})
	if err != nil {
		writeUploadClaimError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, started)
}

// uploadClaimRequest is a web server route claiming an upload, for a feature that still runs in
// the web app. It names the signed-in person or the visitor who made the upload.
type uploadClaimRequest struct {
	UploadID            string         `json:"uploadId"`
	OrganizationID      string         `json:"organizationId"`
	UserID              string         `json:"userId,omitempty"`
	Visitor             string         `json:"visitor,omitempty"`
	Purpose             string         `json:"purpose"`
	ProjectID           *string        `json:"projectId,omitempty"`
	Role                string         `json:"role"`
	SourceKind          string         `json:"sourceKind"`
	SourceInteractionID *string        `json:"sourceInteractionId,omitempty"`
	SourceJobID         *string        `json:"sourceJobId,omitempty"`
	Metadata            map[string]any `json:"metadata,omitempty"`
}

func (h *handler) claimUploadForServer(w http.ResponseWriter, r *http.Request) {
	var req uploadClaimRequest
	if !decodeProviderRequest(w, r, &req) {
		return
	}
	projectID := ""
	if req.ProjectID != nil {
		projectID = strings.TrimSpace(*req.ProjectID)
	}
	upload, err := h.storedFiles.claimUpload(r.Context(), req.UploadID, uploadExpectation{
		OrganizationID: strings.TrimSpace(req.OrganizationID),
		UserID:         strings.TrimSpace(req.UserID),
		Visitor:        req.Visitor,
		Purpose:        strings.TrimSpace(req.Purpose),
		ProjectID:      projectID,
	})
	if err != nil {
		writeUploadClaimError(w, r, err)
		return
	}
	record, err := h.storedFiles.storeClaimedUpload(r.Context(), upload, storedFileCreateInput{
		SourceInteractionID: trimmedOptional(req.SourceInteractionID),
		SourceJobID:         trimmedOptional(req.SourceJobID),
		Role:                req.Role,
		SourceKind:          req.SourceKind,
		Metadata:            req.Metadata,
	})
	if err != nil {
		writeUploadClaimError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"file": storedFileResponse(record)})
}

func writeUploadClaimError(w http.ResponseWriter, r *http.Request, err error) {
	var failure *projectError
	if errors.As(uploadClaimFailure(err), &failure) {
		noteRequest(r, "code", failure.code)
		writeJSON(w, failure.status, map[string]string{"error": failure.code, "message": failure.message})
		return
	}
	writeStoredFileError(w, r, err)
}

func (h *handler) loadStoredFileFromRequest(w http.ResponseWriter, r *http.Request) (storedFileRecord, storedFileRefRequest, bool) {
	var req storedFileRefRequest
	if !decodeProviderRequest(w, r, &req) {
		return storedFileRecord{}, req, false
	}
	record, err := h.storedFiles.Load(r.Context(), strings.TrimSpace(req.OrganizationID), strings.TrimSpace(req.StoredFileID))
	if err != nil {
		writeStoredFileError(w, r, err)
		return storedFileRecord{}, req, false
	}
	return record, req, true
}

func (h *handler) readStoredFile(w http.ResponseWriter, r *http.Request) {
	record, _, ok := h.loadStoredFileFromRequest(w, r)
	if !ok {
		return
	}
	body, info, err := h.storedFiles.Open(r.Context(), record)
	if err != nil {
		writeStoredFileError(w, r, err)
		return
	}
	defer func() { _ = body.Close() }()
	contentType := strings.TrimSpace(info.ContentType)
	if contentType == "" {
		contentType = strings.TrimSpace(record.ContentType)
	}
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if info.ETag != "" {
		w.Header().Set("ETag", info.ETag)
	}
	if info.Size > 0 {
		w.Header().Set("Content-Length", strconv.FormatInt(info.Size, 10))
	}
	size := info.Size
	if size <= 0 {
		size = record.ByteSize
	}
	setStoredFileTransferDeadlines(w, size, false)
	// Stream failures cannot be converted into JSON after headers are sent.
	if _, err := io.Copy(w, body); err != nil {
		panic(http.ErrAbortHandler)
	}
}

// storedFileObjectRequest names a stored file's object rather than its row, so a caller can
// remove the bytes after it has removed the row.
type storedFileObjectRequest struct {
	OrganizationID  string `json:"organizationId"`
	StorageProvider string `json:"storageProvider"`
	StorageKey      string `json:"storageKey"`
}

func (h *handler) deleteStoredFile(w http.ResponseWriter, r *http.Request) {
	var req storedFileObjectRequest
	if !decodeProviderRequest(w, r, &req) {
		return
	}
	organizationID := strings.TrimSpace(req.OrganizationID)
	key := strings.TrimSpace(req.StorageKey)
	// Every stored file key starts with its organization, so a caller cannot reach another's.
	if organizationID == "" || strings.TrimSpace(req.StorageProvider) == "" ||
		!strings.HasPrefix(key, "organizations/"+storedFilePathPart(organizationID)+"/") ||
		strings.Contains(key, "..") {
		writeStoredFileError(w, r, fmt.Errorf("%w: a stored file object in this organization is required", errStoredFileInvalidInput))
		return
	}
	record := storedFileRecord{OrganizationID: organizationID, StorageProvider: strings.TrimSpace(req.StorageProvider), StorageKey: key}
	if err := h.storedFiles.Delete(r.Context(), record); err != nil {
		writeStoredFileError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *handler) storedFileDownloadURL(w http.ResponseWriter, r *http.Request) {
	record, req, ok := h.loadStoredFileFromRequest(w, r)
	if !ok {
		return
	}
	ttl, valid := storedFileDownloadTTLFromSeconds(req.ExpiresInSeconds)
	if !valid {
		writeBadRequest(w, r, "expiresInSeconds must be between 1 and 3600")
		return
	}
	link, err := h.storedFiles.DownloadURL(r.Context(), record, ttl)
	if err != nil {
		writeStoredFileError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, link)
}

// createStoredFile stores a server caller's file in object storage and records it. The body
// is multipart: a "metadata" JSON part, then a "file" part of exactly metadata.byteSize bytes.
func (h *handler) createStoredFile(w http.ResponseWriter, r *http.Request) {
	if h.storedFiles.objects == nil {
		writeStoredFileError(w, r, errStoredFileStorageUnavailable)
		return
	}
	if r.ContentLength > maxStoredFileCreateBytes+maxStoredFileCreateMetadataBytes+(64<<10) {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "file_too_large"})
		return
	}
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "multipart/form-data" {
		writeBadRequest(w, r, "expected multipart/form-data")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxStoredFileCreateBytes+maxStoredFileCreateMetadataBytes+(64<<10))
	reader, err := r.MultipartReader()
	if err != nil {
		writeBadRequest(w, r, "expected multipart/form-data")
		return
	}
	metadata, ok := readStoredFileCreateMetadata(w, r, reader)
	if !ok {
		return
	}
	setStoredFileTransferDeadlines(w, metadata.ByteSize, true)
	location, err := h.storedFiles.writeLocation(metadata.StorageProvider)
	if err != nil {
		writeUploadClaimError(w, r, err)
		return
	}
	part, err := reader.NextPart()
	if err != nil || part.FormName() != "file" {
		writeBadRequest(w, r, "expected a file part after metadata")
		return
	}
	defer func() { _ = part.Close() }()
	record, err := h.storedFiles.Create(r.Context(), storedFileCreateInput{
		ID:                  metadata.ID,
		OrganizationID:      strings.TrimSpace(metadata.OrganizationID),
		ProjectID:           trimmedOptional(metadata.ProjectID),
		CreatedByUserID:     trimmedOptional(metadata.CreatedByUserID),
		SourceInteractionID: trimmedOptional(metadata.SourceInteractionID),
		SourceJobID:         trimmedOptional(metadata.SourceJobID),
		Role:                metadata.Role,
		SourceKind:          metadata.SourceKind,
		Filename:            metadata.Filename,
		ContentType:         metadata.ContentType,
		Body:                part,
		Size:                metadata.ByteSize,
		Metadata:            metadata.Metadata,
		LocationID:          location,
	})
	if err != nil {
		writeStoredFileError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"file": storedFileResponse(record)})
}

func readStoredFileCreateMetadata(w http.ResponseWriter, r *http.Request, reader *multipart.Reader) (storedFileCreateMetadata, bool) {
	var metadata storedFileCreateMetadata
	part, err := reader.NextPart()
	if err != nil || part.FormName() != "metadata" {
		writeBadRequest(w, r, "expected a metadata part first")
		return metadata, false
	}
	defer func() { _ = part.Close() }()
	decoder := json.NewDecoder(io.LimitReader(part, maxStoredFileCreateMetadataBytes))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&metadata); err != nil {
		writeBadRequest(w, r, "invalid stored file metadata")
		return metadata, false
	}
	if metadata.ByteSize < 0 || metadata.ByteSize > maxStoredFileCreateBytes {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "file_too_large"})
		return metadata, false
	}
	return metadata, true
}

// storedFileResponse is a stored file as service callers see it. It leaves out the
// deprecated provider URLs.
func storedFileResponse(record storedFileRecord) map[string]any {
	return map[string]any{
		"id":              record.ID,
		"organizationId":  record.OrganizationID,
		"projectId":       record.ProjectID,
		"storageProvider": record.StorageProvider,
		"storageKey":      record.StorageKey,
		"filename":        record.Filename,
		"contentType":     record.ContentType,
		"byteSize":        record.ByteSize,
		"sha256":          record.SHA256,
	}
}

func trimmedOptional(value *string) *string {
	if value == nil || strings.TrimSpace(*value) == "" {
		return nil
	}
	trimmed := strings.TrimSpace(*value)
	return &trimmed
}

// storedFileDownloadTTLFromSeconds reads an optional expiry. Zero means the default.
func storedFileDownloadTTLFromSeconds(seconds int64) (time.Duration, bool) {
	if seconds == 0 {
		return 0, true
	}
	if seconds < 1 || seconds > int64(storedFileDownloadMaxTTL/time.Second) {
		return 0, false
	}
	return time.Duration(seconds) * time.Second, true
}

func writeStoredFileError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, errStoredFileNotFound):
		noteRequest(r, "code", "stored_file_not_found")
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "stored_file_not_found"})
	case errors.Is(err, errStoredFileStorageUnavailable):
		noteRequest(r, "code", "object_storage_unavailable")
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "object_storage_unavailable"})
	case errors.Is(err, errStoredFileInvalidInput):
		writeBadRequest(w, r, "invalid stored file")
	default:
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "file_too_large"})
			return
		}
		writeProviderError(w, r, err)
	}
}

// storedFileDownloadURLHandler gives a signed-in member a short-lived link to a stored file
// they may see: GET /v1/orgs/{organizationSlug}/files/{fileId}/download-url.
func (api *projectAPI) storedFileDownloadURLHandler(r *http.Request, actor projectActor) (any, int, error) {
	if api.storedFiles == nil {
		return nil, 0, projectFailure(http.StatusServiceUnavailable, "object_storage_unavailable", "Object storage is unavailable")
	}
	ttl, valid := storedFileDownloadTTLFromQuery(r.URL.Query().Get("expiresInSeconds"))
	if !valid {
		return nil, 0, projectFailure(http.StatusBadRequest, "invalid_expiry", "expiresInSeconds must be between 1 and 3600")
	}
	record, err := api.storedFiles.Load(r.Context(), actor.organizationID, strings.TrimSpace(r.PathValue("fileId")))
	if errors.Is(err, errStoredFileNotFound) {
		return nil, 0, storedFileNotFound()
	}
	if err != nil {
		return nil, 0, err
	}
	if err := api.requireStoredFileAccess(r, actor, record); err != nil {
		return nil, 0, err
	}
	return api.storedFileLink(r.Context(), record, ttl)
}

// storedFileLink answers with a short-lived link to a file the caller has checked.
func (api *projectAPI) storedFileLink(ctx context.Context, record storedFileRecord, ttl time.Duration) (any, int, error) {
	link, err := api.storedFiles.DownloadURL(ctx, record, ttl)
	if errors.Is(err, errStoredFileStorageUnavailable) {
		return nil, 0, projectFailure(http.StatusServiceUnavailable, "object_storage_unavailable", "Object storage is unavailable")
	}
	if errors.Is(err, objectstore.ErrNotFound) {
		return nil, 0, storedFileNotFound()
	}
	if err != nil {
		return nil, 0, err
	}
	return link, http.StatusOK, nil
}

// requireStoredFileAccess matches the web app's canAccessStoredFile: a file that came from a
// conversation follows that conversation (stored-files-conversation-access.go); a project file needs
// access to its project, whatever the project's source (native or external TMS); a workspace
// file is open to org-wide roles, to its uploader, and to everyone when it has no uploader.
// A file the actor may not see reads as not found.
func (api *projectAPI) requireStoredFileAccess(r *http.Request, actor projectActor, record storedFileRecord) error {
	if actor.isVendor() {
		return storedFileNotFound()
	}
	conversation, err := api.storedFileConversationAccess(r.Context(), actor, record)
	if err != nil {
		return err
	}
	switch conversation {
	case storedFileConversationOpen:
		return nil
	case storedFileConversationHidden:
		return storedFileNotFound()
	case storedFileConversationNone:
	}
	if record.ProjectID != nil && strings.TrimSpace(*record.ProjectID) != "" {
		reachable, err := api.canAccessStoredFileProject(r.Context(), actor, *record.ProjectID)
		if err != nil {
			return err
		}
		if !reachable {
			return storedFileNotFound()
		}
		return nil
	}
	if actor.canReadAllTeams() || record.CreatedByUserID == nil || *record.CreatedByUserID == actor.userID {
		return nil
	}
	return storedFileNotFound()
}

// canAccessStoredFileProject reports whether the actor can reach a stored file's project.
// Unlike the job routes it accepts any project source: files from jobs on external-TMS
// projects are stored with that project's id and stay downloadable.
func (api *projectAPI) canAccessStoredFileProject(ctx context.Context, actor projectActor, projectID string) (bool, error) {
	var exists bool
	if err := api.pool.QueryRow(ctx, `
        select exists(
            select 1 from projects p
            where p.id = $1 and p.organization_id = $2 and `+formatQaProjectTeamAccessSQL(3, 4, 2)+`
        )`,
		strings.TrimSpace(projectID), actor.organizationID, actor.canReadAllTeams(), actor.userID,
	).Scan(&exists); err != nil {
		return false, fmt.Errorf("check stored file project: %w", err)
	}
	return exists, nil
}

func storedFileDownloadTTLFromQuery(raw string) (time.Duration, bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return 0, true
	}
	seconds, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || seconds == 0 {
		return 0, false
	}
	return storedFileDownloadTTLFromSeconds(seconds)
}

func storedFileNotFound() error {
	return projectFailure(http.StatusNotFound, "file_not_found", "File not found")
}
