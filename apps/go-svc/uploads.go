package main

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
)

// A user upload is two steps. POST /v1/orgs/{slug}/uploads checks the caller may upload for a
// purpose and returns a signed PUT to object storage, plus an uploadId. The feature that uses
// the file then claims the uploadId: go-svc checks the object, moves it to its stored file
// key and records it. The uploadId is a signed token, so no row tracks a pending upload.
// Objects under stagedUploadPrefix that are never claimed expire by a bucket lifecycle rule
// that each bucket must have (README.md, "Staged uploads").

const (
	stagedUploadPrefix = "staged/"
	// uploadSignedPutTTL is how long the browser has to start its PUT.
	uploadSignedPutTTL = 15 * time.Minute
	// uploadClaimTTL is how long an uploadId can be claimed after it was issued.
	uploadClaimTTL = 2 * time.Hour
	// uploadTokenVersion changes when the token payload changes shape.
	uploadTokenVersion      = 1
	uploadTokenKeyMessage   = "go-svc-file-upload"
	uploadMaxFilenameLength = 255
)

const (
	uploadPurposeProjectSource     = "project_source"
	uploadPurposeTranslationImport = "translation_import"
	uploadPurposeBilingualImport   = "bilingual_import"
	uploadPurposeConversation      = "conversation_attachment"
	uploadPurposeEditorImage       = "editor_image"
	uploadPurposeAutomationFile    = "automation_file"
	uploadPurposeJobReference      = "job_reference"
	// uploadPurposeWebChatImage is an image from a public web chat visitor, who is not signed
	// in. The web app checks the visitor and starts the upload for them.
	uploadPurposeWebChatImage = "web_chat_image"
)

var (
	errUploadInvalid        = errors.New("invalid upload")
	errUploadNotFound       = errors.New("upload not found")
	errUploadAlreadyClaimed = errors.New("upload already claimed")
	errUploadSizeMismatch   = errors.New("upload size does not match")
)

// uploadPurposeRule says who may upload for a purpose, whether it belongs to a project, and how
// large a file may be. The feature that claims the upload checks its own permissions again.
type uploadPurposeRule struct {
	maxBytes int64
	// largeStringFiles lets the file types of largeStringFileExtensions go up to
	// largeStringFileMaxBytes.
	largeStringFiles bool
	requiresProject  bool
	// contentTypes, when set, lists the only content types accepted.
	contentTypes []string
	allow        func(projectActor) bool
}

var uploadPurposeRules = map[string]uploadPurposeRule{
	uploadPurposeProjectSource: {
		maxBytes: projectFileUploadMaxBytes, largeStringFiles: true, requiresProject: true,
		allow: func(a projectActor) bool { return a.canMutateProjects() || canWriteBackTranslation(a) },
	},
	uploadPurposeTranslationImport: {maxBytes: projectFileUploadMaxBytes, largeStringFiles: true, requiresProject: true, allow: canImportTranslations},
	uploadPurposeBilingualImport:   {maxBytes: projectFileUploadMaxBytes, requiresProject: true, allow: canImportTranslations},
	uploadPurposeJobReference: {
		maxBytes: projectFileUploadMaxBytes, requiresProject: true,
		allow: func(a projectActor) bool { return !a.isVendor() && a.canWriteJobs() },
	},
	uploadPurposeConversation: {maxBytes: 25 << 20, allow: func(a projectActor) bool { return !a.isVendor() }},
	uploadPurposeEditorImage: {
		maxBytes: 10 << 20, contentTypes: []string{"image/png", "image/jpeg", "image/webp"},
		allow: func(a projectActor) bool { return !a.isVendor() },
	},
	uploadPurposeAutomationFile: {maxBytes: 25 << 20, allow: func(a projectActor) bool { return !a.isVendor() }},
	uploadPurposeWebChatImage: {
		maxBytes: 10 << 20, contentTypes: []string{"image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"},
		// Only POST /internal/uploads starts these.
		allow: func(projectActor) bool { return false },
	},
}

// largeStringFileExtensions are the string files that stay cheap to read and write at
// largeStringFileMaxBytes. YAML is left out because writing one of that size needs about 1 GB of
// memory, more than the 0.9 GB planned per file. Documents, images and videos are left out because
// later steps have their own 25 MB limits.
var largeStringFileExtensions = map[string]struct{}{
	".json": {}, ".jsonc": {}, ".arb": {},
	".xlf": {}, ".xlif": {}, ".xliff": {},
	".po": {}, ".pot": {},
	".csv": {}, ".tsv": {},
	".strings": {}, ".xcstrings": {}, ".xml": {}, ".resx": {}, ".resw": {},
	".properties": {}, ".toml": {}, ".ini": {}, ".php": {}, ".ftl": {},
}

// maxBytesFor returns the limit for a file with this name.
func (rule uploadPurposeRule) maxBytesFor(filename string) int64 {
	if rule.largeStringFiles {
		if _, ok := largeStringFileExtensions[strings.ToLower(path.Ext(filename))]; ok {
			return largeStringFileMaxBytes
		}
	}
	return rule.maxBytes
}

// canImportTranslations reports whether the actor may import a translated or bilingual file into a
// project. Translators may not: they change only the strings of their tasks, in the editor.
func canImportTranslations(a projectActor) bool {
	return !a.isVendor() && authz.HasCapability(a.role, "translations:import")
}

func canWriteBackTranslation(a projectActor) bool {
	return !a.isVendor() && authz.HasCapability(a.role, "write_back:translation")
}

// uploadToken is the signed content of an uploadId.
type uploadToken struct {
	Version        int    `json:"v"`
	Nonce          string `json:"n"`
	OrganizationID string `json:"o"`
	UserID         string `json:"u"`
	// VisitorHash stands in for UserID when the upload is a visitor's.
	VisitorHash string `json:"vh,omitempty"`
	Purpose     string `json:"p"`
	ProjectID   string `json:"pr,omitempty"`
	LocationID  string `json:"l"`
	Key         string `json:"k"`
	Size        int64  `json:"s"`
	ContentType string `json:"ct"`
	Filename    string `json:"f"`
	ExpiresAt   int64  `json:"e"`
}

type uploadStartRequest struct {
	Purpose     string  `json:"purpose"`
	Filename    string  `json:"filename"`
	ContentType string  `json:"contentType"`
	ByteSize    int64   `json:"byteSize"`
	ProjectID   *string `json:"projectId"`
	// StorageProvider is s3 or vercel_blob. Empty means the configured default.
	StorageProvider string `json:"storageProvider"`
}

type uploadStartResponse struct {
	UploadID string                    `json:"uploadId"`
	Upload   objectstore.SignedRequest `json:"upload"`
}

// uploadExpectation is what the feature claiming an upload knows about it.
type uploadExpectation struct {
	OrganizationID string
	UserID         string
	// Visitor is set instead of UserID for a visitor's upload.
	Visitor   string
	Purpose   string
	ProjectID string
}

// claimedUpload is a staged upload that has been checked and may be stored.
type claimedUpload struct {
	token uploadToken
}

func (c claimedUpload) Filename() string    { return c.token.Filename }
func (c claimedUpload) ContentType() string { return c.token.ContentType }

// startUploadHandler is POST /v1/orgs/{organizationSlug}/uploads.
func (api *projectAPI) startUploadHandler(r *http.Request, actor projectActor) (any, int, error) {
	if api.storedFiles == nil || api.storedFiles.objects == nil {
		return nil, 0, projectFailure(http.StatusServiceUnavailable, "object_storage_unavailable", "Object storage is unavailable")
	}
	var req uploadStartRequest
	if err := decodeProjectBody(r, &req); err != nil {
		return nil, 0, err
	}
	rule, ok := uploadPurposeRules[strings.TrimSpace(req.Purpose)]
	if !ok {
		return nil, 0, projectFailure(http.StatusBadRequest, "invalid_upload_purpose", "Unknown upload purpose")
	}
	if !rule.allow(actor) {
		return nil, 0, projectForbidden()
	}
	filename, contentType, err := checkUploadFile(rule, req.Filename, req.ContentType, req.ByteSize)
	if err != nil {
		return nil, 0, err
	}
	projectID := ""
	if req.ProjectID != nil {
		projectID = strings.TrimSpace(*req.ProjectID)
	}
	if rule.requiresProject && projectID == "" {
		return nil, 0, projectFailure(http.StatusBadRequest, "invalid_upload_payload", "projectId is required")
	}
	if projectID != "" {
		if err := api.requireAccessibleNativeProject(r.Context(), actor, projectID); err != nil {
			return nil, 0, err
		}
	}

	started, err := api.storedFiles.signUpload(r.Context(), req.StorageProvider, uploadToken{
		OrganizationID: actor.organizationID,
		UserID:         actor.userID,
		Purpose:        req.Purpose,
		ProjectID:      projectID,
		Size:           req.ByteSize,
		ContentType:    contentType,
		Filename:       filename,
	})
	if err != nil {
		return nil, 0, err
	}
	return started, http.StatusCreated, nil
}

// checkUploadFile checks a file against its purpose's rule and returns the filename and content
// type to sign.
func checkUploadFile(rule uploadPurposeRule, rawFilename, rawContentType string, size int64) (string, string, error) {
	filename := uploadFilename(rawFilename)
	if filename == "" {
		return "", "", projectFailure(http.StatusBadRequest, "invalid_upload_payload", "A filename is required")
	}
	// A size of 0 cannot be signed, so its URL would accept a file of any size.
	if size < 1 {
		return "", "", projectFailure(http.StatusBadRequest, "invalid_upload_payload", "The file is empty")
	}
	if size > rule.maxBytesFor(filename) {
		return "", "", projectFailure(http.StatusRequestEntityTooLarge, "file_upload_too_large", "File upload is too large")
	}
	contentType := strings.TrimSpace(rawContentType)
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	if len(rule.contentTypes) > 0 && !containsFold(rule.contentTypes, contentType) {
		return "", "", projectFailure(http.StatusBadRequest, "unsupported_upload_type", "This file type is not supported here")
	}
	return filename, contentType, nil
}

// signUpload signs a PUT to the requested provider (see writeLocation) and the uploadId that claims it. The caller has
// checked the upload and sets who it is for and what it is.
func (s *storedFileService) signUpload(ctx context.Context, provider string, token uploadToken) (uploadStartResponse, error) {
	location, err := s.writeLocation(provider)
	if err != nil {
		return uploadStartResponse{}, err
	}
	signer, err := s.objects.Presigner(location)
	if err != nil {
		return uploadStartResponse{}, projectFailure(http.StatusServiceUnavailable, "object_storage_signing_unavailable", "Object storage signing is unavailable")
	}
	token.Version = uploadTokenVersion
	token.Nonce = uuid.NewString()
	token.LocationID = location
	token.Key = stagedUploadKey(token.OrganizationID, token.Nonce, token.Filename)
	token.ExpiresAt = time.Now().Add(uploadClaimTTL).Unix()
	uploadID, err := signUploadToken(token)
	if err != nil {
		return uploadStartResponse{}, err
	}
	signed, err := signer.PresignUpload(ctx, objectstore.Upload{
		Key: token.Key, ContentType: token.ContentType, ContentLength: token.Size, IfAbsent: true,
	}, uploadSignedPutTTL)
	if err != nil {
		return uploadStartResponse{}, err
	}
	return uploadStartResponse{UploadID: uploadID, Upload: signed}, nil
}

// uploadVisitorHash names a visitor in an uploadId, whose payload the browser can read, without
// giving away the identity the web app uses.
func uploadVisitorHash(visitor string) string {
	visitor = strings.TrimSpace(visitor)
	if visitor == "" {
		return ""
	}
	sum := sha256.Sum256([]byte(visitor))
	return hex.EncodeToString(sum[:])
}

// claimUpload checks an uploadId against what the claiming feature expects and that its object
// arrived with the size that was signed.
func (s *storedFileService) claimUpload(ctx context.Context, uploadID string, expect uploadExpectation) (claimedUpload, error) {
	token, err := verifyUploadToken(uploadID, time.Now())
	if err != nil {
		return claimedUpload{}, err
	}
	if token.OrganizationID != expect.OrganizationID || token.UserID != expect.UserID ||
		token.VisitorHash != uploadVisitorHash(expect.Visitor) || (token.UserID == "") == (token.VisitorHash == "") ||
		token.Purpose != expect.Purpose || token.ProjectID != strings.TrimSpace(expect.ProjectID) {
		return claimedUpload{}, errUploadInvalid
	}
	if s.objects == nil {
		return claimedUpload{}, errStoredFileStorageUnavailable
	}
	store, err := s.objects.Resolve(token.LocationID)
	if err != nil {
		return claimedUpload{}, fmt.Errorf("%w: %s", errStoredFileStorageUnavailable, token.LocationID)
	}
	info, err := store.Stat(ctx, token.Key)
	if errors.Is(err, objectstore.ErrNotFound) {
		return claimedUpload{}, errUploadNotFound
	}
	if err != nil {
		return claimedUpload{}, err
	}
	if info.Size != token.Size {
		return claimedUpload{}, errUploadSizeMismatch
	}
	return claimedUpload{token: token}, nil
}

// storeClaimedUpload moves a claimed upload to its stored file key and records it. The stored
// file id comes from the upload, so a second claim of the same upload fails instead of making
// a second file.
func (s *storedFileService) storeClaimedUpload(ctx context.Context, upload claimedUpload, input storedFileCreateInput) (storedFileRecord, error) {
	store, err := s.objects.Resolve(upload.token.LocationID)
	if err != nil {
		return storedFileRecord{}, fmt.Errorf("%w: %s", errStoredFileStorageUnavailable, upload.token.LocationID)
	}
	body, _, err := store.Get(ctx, upload.token.Key)
	if errors.Is(err, objectstore.ErrNotFound) {
		return storedFileRecord{}, errUploadNotFound
	}
	if err != nil {
		return storedFileRecord{}, err
	}
	defer func() { _ = body.Close() }()

	// The file stays with the provider it was uploaded to.
	input.LocationID = upload.token.LocationID
	input.ID = "file_" + upload.token.Nonce
	input.OrganizationID = upload.token.OrganizationID
	if upload.token.ProjectID != "" {
		projectID := upload.token.ProjectID
		input.ProjectID = &projectID
	}
	if input.CreatedByUserID == nil && upload.token.UserID != "" {
		userID := upload.token.UserID
		input.CreatedByUserID = &userID
	}
	if strings.TrimSpace(input.Filename) == "" {
		input.Filename = upload.token.Filename
	}
	if strings.TrimSpace(input.ContentType) == "" {
		input.ContentType = upload.token.ContentType
	}
	input.Body = io.LimitReader(body, upload.token.Size)
	input.Size = upload.token.Size

	record, err := s.Create(ctx, input)
	if isUniqueViolation(err) {
		return storedFileRecord{}, errUploadAlreadyClaimed
	}
	if err != nil {
		return storedFileRecord{}, err
	}
	// The staged copy is no longer needed. A lifecycle rule removes it if this fails.
	_ = store.Delete(ctx, upload.token.Key)
	return record, nil
}

func stagedUploadKey(organizationID, nonce, filename string) string {
	return stagedUploadPrefix + strings.Join([]string{
		"organizations", storedFilePathPart(organizationID), "uploads", nonce, storedFilePathPart(filename),
	}, "/")
}

// uploadFilename keeps the name a person sees, without directories or control characters.
func uploadFilename(raw string) string {
	name := strings.TrimSpace(path.Base(strings.ReplaceAll(raw, "\\", "/")))
	if name == "." || name == "/" || strings.ContainsAny(name, "\x00\r\n") {
		return ""
	}
	if len(name) > uploadMaxFilenameLength {
		// Keep the end (it holds the extension), starting on a character boundary so the
		// result stays valid UTF-8.
		start := len(name) - uploadMaxFilenameLength
		for start < len(name) && !utf8.RuneStart(name[start]) {
			start++
		}
		name = name[start:]
	}
	return strings.ToValidUTF8(name, "")
}

func containsFold(values []string, value string) bool {
	for _, candidate := range values {
		if strings.EqualFold(candidate, value) {
			return true
		}
	}
	return false
}

func uploadTokenKey() ([]byte, error) {
	secret := os.Getenv("WORKOS_COOKIE_PASSWORD")
	if secret == "" {
		return nil, fmt.Errorf("%w: upload signing is not configured", errStoredFileStorageUnavailable)
	}
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(uploadTokenKeyMessage))
	return mac.Sum(nil), nil
}

func signUploadToken(token uploadToken) (string, error) {
	key, err := uploadTokenKey()
	if err != nil {
		return "", err
	}
	payload, err := json.Marshal(token)
	if err != nil {
		return "", err
	}
	encoded := base64.RawURLEncoding.EncodeToString(payload)
	mac := hmac.New(sha256.New, key)
	_, _ = mac.Write([]byte(encoded))
	return encoded + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil)), nil
}

func verifyUploadToken(raw string, now time.Time) (uploadToken, error) {
	encoded, signature, ok := strings.Cut(strings.TrimSpace(raw), ".")
	if !ok || encoded == "" || signature == "" {
		return uploadToken{}, errUploadInvalid
	}
	key, err := uploadTokenKey()
	if err != nil {
		return uploadToken{}, err
	}
	mac := hmac.New(sha256.New, key)
	_, _ = mac.Write([]byte(encoded))
	provided, err := base64.RawURLEncoding.DecodeString(signature)
	if err != nil || !hmac.Equal(provided, mac.Sum(nil)) {
		return uploadToken{}, errUploadInvalid
	}
	payload, err := base64.RawURLEncoding.DecodeString(encoded)
	if err != nil {
		return uploadToken{}, errUploadInvalid
	}
	var token uploadToken
	if err := json.Unmarshal(payload, &token); err != nil || token.Version != uploadTokenVersion {
		return uploadToken{}, errUploadInvalid
	}
	if now.Unix() > token.ExpiresAt {
		return uploadToken{}, errUploadNotFound
	}
	return token, nil
}

// uploadClaimFailure turns a claim error into the project error a person sees.
func uploadClaimFailure(err error) error {
	switch {
	case errors.Is(err, errUploadInvalid):
		return projectFailure(http.StatusBadRequest, "invalid_upload", "The upload is not valid here")
	case errors.Is(err, errUploadNotFound):
		return projectFailure(http.StatusBadRequest, "upload_not_found", "The upload expired or never finished")
	case errors.Is(err, errUploadAlreadyClaimed):
		return projectFailure(http.StatusConflict, "upload_already_used", "The upload was already used")
	case errors.Is(err, errUploadSizeMismatch):
		return projectFailure(http.StatusBadRequest, "upload_size_mismatch", "The uploaded file is not the expected size")
	case errors.Is(err, errStoredFileStorageUnavailable):
		return projectFailure(http.StatusServiceUnavailable, "object_storage_unavailable", "Object storage is unavailable")
	default:
		return err
	}
}
