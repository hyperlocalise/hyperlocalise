package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"path"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/guidelines"
	guidelinepg "github.com/hyperlocalise/hyperlocalise/internal/guidelines/postgres"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/publicnet"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	editorCatImageBodyLimit    = 32 << 20
	editorCatMaxImageFetchSize = 25 << 20
)

type editorCatImageRegenerateBody struct {
	SourcePath       string  `json:"sourcePath"`
	TargetLocale     string  `json:"targetLocale"`
	ExternalStringID *string `json:"externalStringId"`
	Instructions     *string `json:"instructions"`
	Force            *bool   `json:"force"`
}

func editorCatVariantBoundToOtherSourceFile(boundFileID, requestedFileID string) bool {
	bound := strings.TrimSpace(boundFileID)
	requested := strings.TrimSpace(requestedFileID)
	return bound != "" && requested != "" && bound != requested
}

// rejectApprovedEditorCatFile refuses to replace an approved file or image without force, and for
// someone who cannot approve in its locale even with it.
func rejectApprovedEditorCatFile(actor editorCatActor, targetLocale, status string, force bool) error {
	if status == "approved" && !force {
		return editorCatFailure(400, "approved_locked", "Approved variants cannot be changed without force")
	}
	return rejectEditorCatApproved(actor, &editorCatTranslationSnapshot{Status: status}, targetLocale)
}

func editorCatVariantBranchConflict() error {
	return editorCatFailure(http.StatusConflict, "variant_branch_conflict", "This localized file belongs to another version branch.")
}

// editorCatBaseFileID is the stored file the person's editor showed when they started: "" when
// it showed none, and nil when the client does not say, which replaces whatever is stored.
func editorCatBaseFileID(values map[string][]string) *string {
	if len(values["baseFileId"]) == 0 {
		return nil
	}
	base := trimEditorCat(values["baseFileId"][0])
	return &base
}

func editorCatStaleFile(actor editorCatActor, project editorCatProject, storedFileID string) error {
	var asset *string
	if storedFileID != "" {
		path := editorCatAssetPath(actor.OrganizationSlug, project.ID, storedFileID)
		asset = &path
	}
	return &editorCatError{
		Status: http.StatusConflict, Code: "stale_base", Message: "File changed",
		Details: map[string]any{"targetAssetUrl": asset},
	}
}

// sameEditorCatStoredContent reports whether the stored file holds exactly content.
func (api *editorCatAPI) sameEditorCatStoredContent(ctx context.Context, organizationID, storedFileID string, content []byte) (bool, error) {
	if storedFileID == "" {
		return false, nil
	}
	var stored *string
	err := api.Pool.QueryRow(ctx, `select sha256 from stored_files where organization_id=$1 and id=$2`, organizationID, storedFileID).Scan(&stored)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	sum := sha256.Sum256(content)
	return stored != nil && *stored == hex.EncodeToString(sum[:]), nil
}

func fileBackedCatSegmentIDs(sourceFileID, sourcePath string) []string {
	ids := []string{"binary:" + sourcePath, "image:" + sourcePath, "video:" + sourcePath}
	if sourceFileID != "" {
		ids = append([]string{sourceFileID}, ids...)
	}
	return ids
}

func (api *editorCatAPI) regenerateImage(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	if !actor.CanEditAnyLocale() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := api.ensureEditorCatImageAI(r.Context(), actor.OrganizationID, project.ID); err != nil {
		return nil, 0, err
	}
	var body editorCatImageRegenerateBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	sourcePath := trimEditorCat(body.SourcePath)
	targetLocale := trimEditorCat(body.TargetLocale)
	if sourcePath == "" || len(sourcePath) > 2048 || targetLocale == "" || len(targetLocale) > 32 {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if !actor.CanEditLocale(targetLocale) {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if body.Instructions != nil && len(*body.Instructions) > 16_384 {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if err := api.rejectProtectedBranchQuery(r, project.ID); err != nil {
		return nil, 0, err
	}
	force := body.Force != nil && *body.Force
	externalID := ""
	if body.ExternalStringID != nil {
		externalID = trimEditorCat(*body.ExternalStringID)
	}
	sourceFileID, _ := api.sourceFileID(r, actor, project, sourcePath)
	// A URL-backed image is a string: its lock is on the key id.
	if err := api.RejectIfLocked(r, actor, project, targetLocale, append(fileBackedCatSegmentIDs(sourceFileID, sourcePath), externalID)); err != nil {
		return nil, 0, err
	}
	kind := editorCatSourceKind(sourcePath)
	switch kind {
	case editorCatKindImage:
		return api.regenerateFileBackedImageVariant(r, actor, project, sourcePath, targetLocale, sourceFileID, body.Instructions, force)
	case editorCatKindVideo, editorCatKindOffice, editorCatKindDocument:
		return nil, 0, editorCatFailure(400, "localization_failed", "File regeneration is not supported in go-svc for this file type")
	}
	if externalID == "" {
		return nil, 0, editorCatFailure(400, "external_string_id_required", "externalStringId is required for URL-backed image regeneration")
	}
	return api.regenerateImageUrlTranslation(r, actor, project, sourcePath, targetLocale, externalID, body.Instructions, force)
}

func (api *editorCatAPI) uploadImage(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	if !actor.CanEditAnyLocale() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := api.rejectProtectedBranchQuery(r, project.ID); err != nil {
		return nil, 0, err
	}
	form, err := api.readEditorCatMultipartForm(r)
	if err != nil {
		return nil, 0, err
	}
	sourcePath := trimEditorCat(editorCatFormValue(form.Value, "sourcePath"))
	targetLocale := trimEditorCat(editorCatFormValue(form.Value, "targetLocale"))
	externalID := trimEditorCat(editorCatFormValue(form.Value, "externalStringId"))
	force := editorCatFormTruthy(editorCatFormValue(form.Value, "force"))
	if sourcePath == "" || targetLocale == "" {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if !actor.CanEditLocale(targetLocale) {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	sourceFileID, _ := api.sourceFileID(r, actor, project, sourcePath)
	// A URL-backed image is a string: its lock is on the key id.
	if err := api.RejectIfLocked(r, actor, project, targetLocale, append(fileBackedCatSegmentIDs(sourceFileID, sourcePath), externalID)); err != nil {
		return nil, 0, err
	}
	fileHeaders := form.File["file"]
	if len(fileHeaders) == 0 {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	upload, err := fileHeaders[0].Open()
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = upload.Close() }()
	content, err := io.ReadAll(io.LimitReader(upload, editorCatImageBodyLimit+1))
	if err != nil {
		return nil, 0, err
	}
	if len(content) == 0 || len(content) > editorCatImageBodyLimit {
		return nil, 0, editorCatFailure(413, "file_upload_too_large", "File upload is too large")
	}
	filename := fileHeaders[0].Filename
	contentType := fileHeaders[0].Header.Get("Content-Type")
	kind := editorCatSourceKind(sourcePath)
	baseFileID := editorCatBaseFileID(form.Value)
	if isEditorCatWholeFile(sourcePath) {
		if sourceFileID == "" {
			return nil, 0, editorCatFailure(400, "source_file_not_found", "Source file not found for the given path")
		}
		switch kind {
		case editorCatKindImage:
			if contentType == "" || !strings.HasPrefix(contentType, "image/") {
				contentType = editorCatImageContentType(filename, sourcePath)
			}
			if !strings.HasPrefix(contentType, "image/") {
				return nil, 0, editorCatFailure(415, "unsupported_image_response", "Edits must be images")
			}
			return api.replaceImageVariantBytes(r, actor, project, sourcePath, targetLocale, sourceFileID, content, contentType, filename, force, baseFileID)
		case editorCatKindVideo:
			if contentType == "" {
				contentType = "video/mp4"
			}
			if contentType != "video/mp4" {
				return nil, 0, editorCatFailure(400, "unsupported_video_type", "Unsupported video type")
			}
			return api.replaceVideoVariantBytes(r, actor, project, sourcePath, targetLocale, sourceFileID, content, contentType, filename, force, baseFileID)
		case editorCatKindOffice, editorCatKindDocument:
			if contentType == "" {
				contentType = editorCatSourceContentType(filename, sourcePath)
			}
			return api.replaceImageVariantBytes(r, actor, project, sourcePath, targetLocale, sourceFileID, content, contentType, filename, force, baseFileID)
		default:
			return nil, 0, editorCatFailure(400, "unsupported_image_response", "File upload failed")
		}
	}
	if contentType == "" || !strings.HasPrefix(contentType, "image/") {
		contentType = editorCatImageContentType(filename, sourcePath)
	}
	if !strings.HasPrefix(contentType, "image/") {
		return nil, 0, editorCatFailure(415, "unsupported_image_response", "Edits must be images")
	}
	if externalID == "" {
		return nil, 0, editorCatFailure(400, "external_string_id_required", "externalStringId is required for URL-backed image upload")
	}
	return api.replaceImageUrlTranslationBytes(r, actor, project, targetLocale, externalID, content, contentType, filename, force)
}

func (api *editorCatAPI) editImage(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	if !actor.CanEditAnyLocale() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := api.ensureEditorCatImageAI(r.Context(), actor.OrganizationID, project.ID); err != nil {
		return nil, 0, err
	}
	if err := api.rejectProtectedBranchQuery(r, project.ID); err != nil {
		return nil, 0, err
	}
	form, err := api.readEditorCatMultipartForm(r)
	if err != nil {
		return nil, 0, err
	}
	sourcePath := trimEditorCat(editorCatFormValue(form.Value, "sourcePath"))
	targetLocale := trimEditorCat(editorCatFormValue(form.Value, "targetLocale"))
	externalID := trimEditorCat(editorCatFormValue(form.Value, "externalStringId"))
	force := editorCatFormTruthy(editorCatFormValue(form.Value, "force"))
	if sourcePath == "" || targetLocale == "" {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if !actor.CanEditLocale(targetLocale) {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if editorCatSourceKind(sourcePath) != editorCatKindImage {
		return nil, 0, editorCatFailure(400, "image_edit_unsupported", "Image editing is only available for image files.")
	}
	sourceFileID, err := api.sourceFileID(r, actor, project, sourcePath)
	if err != nil || sourceFileID == "" {
		return nil, 0, editorCatFailure(400, "source_file_not_found", "Source file not found for the given path")
	}
	if err := api.RejectIfLocked(r, actor, project, targetLocale, fileBackedCatSegmentIDs(sourceFileID, sourcePath)); err != nil {
		return nil, 0, err
	}
	request := editorCatImageEditRequest{
		Kind:           trimEditorCat(editorCatFormValue(form.Value, "kind")),
		Instruction:    strings.TrimSpace(editorCatFormValue(form.Value, "instruction")),
		Notes:          editorCatFormStrings(form.Value["notes"]),
		NoteReferences: editorCatFormInts(form.Value["noteReferences"]),
	}
	if err := validateEditorCatImageEditRequest(request); err != nil {
		return nil, 0, err
	}
	imageHeaders := form.File["image"]
	if len(imageHeaders) == 0 {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	imageBytes, imageType, err := editorCatReadImageUpload(imageHeaders[0])
	if err != nil {
		return nil, 0, err
	}
	var maskBytes []byte
	if editorCatImageEditUsesMask(request.Kind) {
		maskHeaders := form.File["mask"]
		if len(maskHeaders) == 0 {
			return nil, 0, editorCatFailure(400, "image_edit_mask_required", "This edit needs a mask")
		}
		maskBytes, _, err = editorCatReadImageUpload(maskHeaders[0])
		if err != nil {
			return nil, 0, err
		}
	}
	referenceHeaders := form.File["references"]
	if editorCatImageEditReferenceCount(request) != len(referenceHeaders) {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	references := make([][]byte, 0, len(referenceHeaders))
	for _, header := range referenceHeaders {
		refBytes, _, readErr := editorCatReadImageUpload(header)
		if readErr != nil {
			return nil, 0, readErr
		}
		references = append(references, refBytes)
	}
	_ = externalID
	variantStatus, storedFileID, boundFileID, err := api.editorCatImageVariantState(r, actor, project, sourcePath, targetLocale)
	if err != nil {
		return nil, 0, err
	}
	if storedFileID == "" {
		return nil, 0, editorCatFailure(400, "variant_not_found", "File variant not found")
	}
	if editorCatVariantBoundToOtherSourceFile(boundFileID, sourceFileID) {
		return nil, 0, editorCatVariantBranchConflict()
	}
	// Checked before the approval, which is about an image the person has not seen.
	if baseFileID := editorCatBaseFileID(form.Value); baseFileID != nil && *baseFileID != storedFileID {
		return nil, 0, editorCatStaleFile(actor, project, storedFileID)
	}
	if err := rejectApprovedEditorCatFile(actor, targetLocale, variantStatus, force); err != nil {
		return nil, 0, err
	}
	edited, usage, err := api.runEditorCatImageEdit(r, actor, project, sourcePath, targetLocale, request, imageBytes, imageType, maskBytes, references)
	if err != nil {
		return nil, 0, err
	}
	return api.storeEditorCatImageVariantOutput(r, actor, project, sourcePath, targetLocale, sourceFileID, storedFileID, edited, request.Kind, "agent", force, usage)
}

func (api *editorCatAPI) ensureEditorCatImageAI(ctx context.Context, organizationID, projectID string) error {
	if api.ai == nil || api.ai.provider == nil {
		return editorCatFailure(503, "provider_unavailable", "Image AI is not configured (set AI_GATEWAY_API_KEY or OPENAI_API_KEY)")
	}
	if status, code, message, ok := api.ai.ensureAIAllowed(ctx, organizationID, projectID); !ok {
		return editorCatFailure(status, code, message)
	}
	return nil
}

func (api *editorCatAPI) readEditorCatMultipartForm(r *http.Request) (*multipart.Form, error) {
	if err := r.ParseMultipartForm(editorCatImageBodyLimit); err != nil {
		if errors.Is(err, multipart.ErrMessageTooLarge) || strings.Contains(err.Error(), "too large") {
			return nil, editorCatFailure(413, "file_upload_too_large", "File upload is too large")
		}
		return nil, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	return r.MultipartForm, nil
}

func editorCatFormValue(values map[string][]string, key string) string {
	if values == nil {
		return ""
	}
	entries := values[key]
	if len(entries) == 0 {
		return ""
	}
	return entries[0]
}

func editorCatFormTruthy(raw string) bool {
	raw = strings.TrimSpace(strings.ToLower(raw))
	return raw == "true" || raw == "1"
}

func editorCatFormStrings(values []string) []string {
	if len(values) > editorCatMaxImageEditNotes {
		values = values[:editorCatMaxImageEditNotes]
	}
	out := make([]string, 0, len(values))
	for _, value := range values {
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

func editorCatFormInts(values []string) []int {
	if len(values) > editorCatMaxImageEditNotes {
		values = values[:editorCatMaxImageEditNotes]
	}
	out := make([]int, 0, len(values))
	for _, value := range values {
		var parsed int
		if _, err := fmt.Sscanf(strings.TrimSpace(value), "%d", &parsed); err == nil {
			out = append(out, editorCatClampInt(parsed, 0, editorCatMaxImageEditReferences))
		}
	}
	return out
}

func editorCatReadImageUpload(header *multipart.FileHeader) ([]byte, string, error) {
	file, err := header.Open()
	if err != nil {
		return nil, "", err
	}
	defer func() { _ = file.Close() }()
	content, err := io.ReadAll(io.LimitReader(file, editorCatImageBodyLimit+1))
	if err != nil {
		return nil, "", err
	}
	if len(content) == 0 || len(content) > editorCatImageBodyLimit {
		return nil, "", editorCatFailure(413, "file_upload_too_large", "File upload is too large")
	}
	contentType := header.Header.Get("Content-Type")
	if contentType == "" || !strings.HasPrefix(contentType, "image/") {
		contentType = editorCatImageContentType(header.Filename, "")
	}
	if !strings.HasPrefix(contentType, "image/") {
		return nil, "", editorCatFailure(415, "unsupported_image_response", "Edits must be images")
	}
	return content, contentType, nil
}

func editorCatImageContentType(filename, sourcePath string) string {
	name := filename
	if name == "" {
		name = sourcePath
	}
	switch strings.ToLower(path.Ext(name)) {
	case ".png":
		return "image/png"
	case ".webp":
		return "image/webp"
	case ".jpg", ".jpeg":
		return "image/jpeg"
	default:
		return "image/png"
	}
}

func editorCatSourceContentType(filename, sourcePath string) string {
	name := filename
	if name == "" {
		name = sourcePath
	}
	if byType := mime.TypeByExtension(strings.ToLower(path.Ext(name))); byType != "" {
		return byType
	}
	return "application/octet-stream"
}

func (api *editorCatAPI) replaceVideoVariantBytes(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, targetLocale, sourceFileID string,
	content []byte,
	contentType, filename string,
	force bool,
	baseFileID *string,
) (any, int, error) {
	if api.objects.ObjectStorage() == nil {
		return nil, 0, editorCatFailure(503, "object_storage_unavailable", "Object storage is unavailable")
	}
	status, currentFileID, boundFileID, err := api.editorCatVideoVariantState(r, actor, project, sourcePath, targetLocale)
	if err != nil {
		return nil, 0, err
	}
	if editorCatVariantBoundToOtherSourceFile(boundFileID, sourceFileID) {
		return nil, 0, editorCatVariantBranchConflict()
	}
	if err := rejectApprovedEditorCatFile(actor, targetLocale, status, force); err != nil {
		return nil, 0, err
	}
	if baseFileID != nil && *baseFileID != currentFileID {
		same, err := api.sameEditorCatStoredContent(r.Context(), actor.OrganizationID, currentFileID, content)
		if err != nil {
			return nil, 0, err
		}
		if !same {
			return nil, 0, editorCatStaleFile(actor, project, currentFileID)
		}
		baseFileID = &currentFileID
	}
	if err := api.ensureEditorCatVideoVariant(r, actor, project, sourcePath, targetLocale, sourceFileID); err != nil {
		return nil, 0, err
	}
	storedID, _, err := api.insertEditorCatStoredOutput(r, actor, project, filename, content, contentType, map[string]any{
		"videoLocalizationManualUpload": true,
		"sourcePath":                    sourcePath,
		"targetLocale":                  targetLocale,
	})
	if err != nil {
		return nil, 0, err
	}
	return api.updateEditorCatVideoVariantStored(r, actor, project, sourcePath, targetLocale, sourceFileID, storedID, "needs_review", "manual", force, baseFileID)
}

func (api *editorCatAPI) regenerateFileBackedImageVariant(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, targetLocale, sourceFileID string,
	instructions *string,
	force bool,
) (any, int, error) {
	if sourceFileID == "" {
		return nil, 0, editorCatFailure(400, "source_file_not_found", "Source file not found for the given path")
	}
	status, _, boundFileID, err := api.editorCatImageVariantState(r, actor, project, sourcePath, targetLocale)
	if err != nil {
		return nil, 0, err
	}
	if editorCatVariantBoundToOtherSourceFile(boundFileID, sourceFileID) {
		return nil, 0, editorCatVariantBranchConflict()
	}
	if err := rejectApprovedEditorCatFile(actor, targetLocale, status, force); err != nil {
		return nil, 0, err
	}
	sourceBytes, sourceType, sourceName, err := api.loadEditorCatRepositoryImageBytes(r, actor, project, sourceFileID)
	if err != nil {
		return nil, 0, err
	}
	promptExtra := ""
	if instructions != nil {
		promptExtra = strings.TrimSpace(*instructions)
	}
	output, usage, err := api.runEditorCatImageLocalise(r, actor, project, sourcePath, targetLocale, sourceBytes, sourceType, promptExtra)
	if err != nil {
		return nil, 0, err
	}
	filename := editorCatLocalizedImageFilename(sourceName, targetLocale, output.contentType)
	return api.persistEditorCatImageVariant(r, actor, project, sourcePath, targetLocale, sourceFileID, filename, output.bytes, output.contentType, "agent", force, usage)
}

func (api *editorCatAPI) regenerateImageUrlTranslation(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	_, targetLocale, translationKeyID string,
	instructions *string,
	force bool,
) (any, int, error) {
	var sourceText string
	var metadata []byte
	err := api.Pool.QueryRow(r.Context(), `
        select source_text, metadata from project_translation_keys
        where id=$1 and organization_id=$2 and project_id=$3`,
		translationKeyID, actor.OrganizationID, project.ID,
	).Scan(&sourceText, &metadata)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, editorCatFailure(400, "translation_key_not_found", "Translation key not found")
	}
	if err != nil {
		return nil, 0, err
	}
	if err := requireTranslatorTaskKeys(r.Context(), api.Pool, actor, project.ID, targetLocale, []string{translationKeyID}); err != nil {
		return nil, 0, err
	}
	var existingStatus string
	err = api.Pool.QueryRow(r.Context(), `
        select status from project_translations
        where translation_key_id=$1 and target_locale=$2 limit 1`,
		translationKeyID, targetLocale,
	).Scan(&existingStatus)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, err
	}
	if err := rejectApprovedEditorCatFile(actor, targetLocale, existingStatus, force); err != nil {
		return nil, 0, err
	}
	imageBytes, contentType, filename, err := editorCatFetchImageURL(r.Context(), strings.TrimSpace(sourceText))
	if err != nil {
		return nil, 0, err
	}
	promptExtra := ""
	if instructions != nil {
		promptExtra = strings.TrimSpace(*instructions)
	}
	output, usage, err := api.runEditorCatImageLocalise(r, actor, project, translationKeyID, targetLocale, imageBytes, contentType, promptExtra)
	if err != nil {
		return nil, 0, err
	}
	outputFilename := editorCatLocalizedImageFilename(filename, targetLocale, output.contentType)
	storedID, assetURL, err := api.insertEditorCatStoredOutput(r, actor, project, outputFilename, output.bytes, output.contentType, map[string]any{
		"imageLocalizationOutput": true,
		"contentKind":             "image_url",
		"translationKeyId":        translationKeyID,
		"sourceUrl":               strings.TrimSpace(sourceText),
		"targetLocale":            targetLocale,
	})
	if err != nil {
		return nil, 0, err
	}
	api.chargeEditorCatImageURLTranslation(r, actor, project, targetLocale, output.metered, usage)
	translationID, status, err := api.upsertImageUrlTranslation(r, actor, project, translationKeyID, targetLocale, assetURL, storedID, metadata)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{
		"translation": map[string]any{
			"text":                  assetURL,
			"externalTranslationId": translationID,
			"isApproved":            status == "approved",
			"contentKind":           "image_url",
			"targetAssetUrl":        assetURL,
			"status":                status,
		},
	}, http.StatusOK, nil
}

func (api *editorCatAPI) replaceImageVariantBytes(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, targetLocale, sourceFileID string,
	content []byte,
	contentType, filename string,
	force bool,
	baseFileID *string,
) (any, int, error) {
	if api.objects.ObjectStorage() == nil {
		return nil, 0, editorCatFailure(503, "object_storage_unavailable", "Object storage is unavailable")
	}
	status, currentFileID, boundFileID, err := api.editorCatImageVariantState(r, actor, project, sourcePath, targetLocale)
	if err != nil {
		return nil, 0, err
	}
	if editorCatVariantBoundToOtherSourceFile(boundFileID, sourceFileID) {
		return nil, 0, editorCatVariantBranchConflict()
	}
	if err := rejectApprovedEditorCatFile(actor, targetLocale, status, force); err != nil {
		return nil, 0, err
	}
	if baseFileID != nil && *baseFileID != currentFileID {
		same, err := api.sameEditorCatStoredContent(r.Context(), actor.OrganizationID, currentFileID, content)
		if err != nil {
			return nil, 0, err
		}
		if !same {
			return nil, 0, editorCatStaleFile(actor, project, currentFileID)
		}
		baseFileID = &currentFileID
	}
	if err := api.ensureEditorCatImageVariant(r, actor, project, sourcePath, targetLocale, sourceFileID); err != nil {
		return nil, 0, err
	}
	storedID, _, err := api.insertEditorCatStoredOutput(r, actor, project, filename, content, contentType, map[string]any{
		"imageLocalizationManualUpload": true,
		"sourcePath":                    sourcePath,
		"targetLocale":                  targetLocale,
	})
	if err != nil {
		return nil, 0, err
	}
	return api.updateEditorCatImageVariantStored(r, actor, project, sourcePath, targetLocale, sourceFileID, storedID, "needs_review", "manual", force, baseFileID)
}

func (api *editorCatAPI) replaceImageUrlTranslationBytes(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	targetLocale, translationKeyID string,
	content []byte,
	contentType, filename string,
	force bool,
) (any, int, error) {
	if api.objects.ObjectStorage() == nil {
		return nil, 0, editorCatFailure(503, "object_storage_unavailable", "Object storage is unavailable")
	}
	var metadata []byte
	err := api.Pool.QueryRow(r.Context(), `
        select metadata from project_translation_keys
        where id=$1 and organization_id=$2 and project_id=$3`,
		translationKeyID, actor.OrganizationID, project.ID,
	).Scan(&metadata)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, editorCatFailure(400, "translation_key_not_found", "Translation key not found")
	}
	if err != nil {
		return nil, 0, err
	}
	if err := requireTranslatorTaskKeys(r.Context(), api.Pool, actor, project.ID, targetLocale, []string{translationKeyID}); err != nil {
		return nil, 0, err
	}
	var existingStatus string
	err = api.Pool.QueryRow(r.Context(), `
        select status from project_translations
        where translation_key_id=$1 and target_locale=$2 limit 1`,
		translationKeyID, targetLocale,
	).Scan(&existingStatus)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, err
	}
	if err := rejectApprovedEditorCatFile(actor, targetLocale, existingStatus, force); err != nil {
		return nil, 0, err
	}
	storedID, assetURL, err := api.insertEditorCatStoredOutput(r, actor, project, filename, content, contentType, map[string]any{
		"imageLocalizationManualUpload": true,
		"contentKind":                   "image_url",
		"translationKeyId":              translationKeyID,
		"targetLocale":                  targetLocale,
	})
	if err != nil {
		return nil, 0, err
	}
	translationID, status, err := api.upsertImageUrlTranslation(r, actor, project, translationKeyID, targetLocale, assetURL, storedID, metadata)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{
		"translation": map[string]any{
			"text":                  assetURL,
			"externalTranslationId": translationID,
			"isApproved":            status == "approved",
			"contentKind":           "image_url",
			"targetAssetUrl":        assetURL,
			"status":                status,
		},
	}, http.StatusOK, nil
}

type editorCatImageOutput struct {
	bytes       []byte
	contentType string
	// metered is whether the new billing was on when the model call was charged.
	metered bool
}

const (
	editorCatImageGlossaryLimit       = 50
	editorCatImageGuidelinesCharLimit = 8_000
)

type editorCatImageGlossaryEntry struct {
	sourceTerm   string
	targetTerm   string
	targetLocale string
	forbidden    bool
	note         string
}

func (api *editorCatAPI) buildEditorCatImageLocalisePrompt(
	ctx context.Context,
	actor editorCatActor,
	project editorCatProject,
	targetLocale, instructions string,
) string {
	var projectName, projectContext, sourceLocale string
	if api.Pool != nil {
		_ = api.Pool.QueryRow(ctx, `
            select name, coalesce(translation_context, ''), coalesce(source_locale, '')
            from projects
            where id = $1 and organization_id = $2`,
			project.ID, actor.OrganizationID,
		).Scan(&projectName, &projectContext, &sourceLocale)
	}
	projectName = strings.TrimSpace(projectName)
	projectContext = strings.TrimSpace(projectContext)
	sourceLocale = strings.TrimSpace(sourceLocale)
	instructions = strings.TrimSpace(instructions)

	var guidelineText string
	if pool, ok := api.Pool.(*pgxpool.Pool); ok && pool != nil {
		if docs, err := guidelinepg.NewWithPool(pool).Current(ctx, guidelines.Scope{
			OrganizationID: actor.OrganizationID,
			ProjectID:      project.ID,
			Locale:         targetLocale,
		}); err == nil && len(docs) > 0 {
			parts := make([]string, 0, len(docs))
			total := 0
			for _, doc := range docs {
				text := strings.TrimSpace(doc.Content)
				if text == "" {
					continue
				}
				if remaining := editorCatImageGuidelinesCharLimit - total; remaining <= 0 {
					break
				} else if len(text) > remaining {
					text = strings.TrimSpace(text[:remaining])
				}
				parts = append(parts, text)
				total += len(text)
			}
			guidelineText = strings.Join(parts, "\n\n")
		}
	}

	glossaryTerms := api.loadEditorCatImageGlossaryTerms(ctx, actor.OrganizationID, project.ID, sourceLocale, targetLocale)

	lines := make([]string, 0, 8+len(glossaryTerms))
	if projectContext != "" || guidelineText != "" || len(glossaryTerms) > 0 {
		lines = append(lines, "Project context, workspace guidelines, and glossary rules below are guidance for the text rendered in the image. Never render them as text in the image.")
	}
	if projectName != "" {
		lines = append(lines, "Project: "+projectName)
	}
	if projectContext != "" {
		lines = append(lines, "Project translation context: "+projectContext)
	}
	if guidelineText != "" {
		lines = append(lines, "Workspace guidelines (style guide): "+guidelineText)
	}
	if instructions != "" {
		lines = append(lines, "Project instructions: "+instructions)
	}
	if len(glossaryTerms) > 0 {
		lines = append(lines, "Glossary terms: when the source text contains a source term, render the target term exactly. Never render a forbidden term.")
		for _, term := range glossaryTerms {
			parts := []string{fmt.Sprintf("- %s -> %s (%s)", term.sourceTerm, term.targetTerm, term.targetLocale)}
			if term.forbidden {
				parts = append(parts, "forbidden")
			}
			if term.note != "" {
				parts = append(parts, "note: "+term.note)
			}
			lines = append(lines, strings.Join(parts, "; "))
		}
	}
	return strings.Join(lines, "\n")
}

func (api *editorCatAPI) loadEditorCatImageGlossaryTerms(
	ctx context.Context,
	organizationID, projectID, sourceLocale, targetLocale string,
) []editorCatImageGlossaryEntry {
	if api.Pool == nil || sourceLocale == "" || targetLocale == "" {
		return nil
	}
	rows, err := api.Pool.Query(ctx, `
        select st.term, tt.term, tt.locale, coalesce(tt.forbidden, false),
               coalesce(nullif(tt.note, ''), nullif(tt.description, ''), nullif(st.note, ''), nullif(c.definition, ''), '')
        from project_glossaries pg
        join glossaries g on g.id = pg.glossary_id
        join glossary_terms st on st.glossary_id = g.id
            and st.archived_at is null
            and st.review_status = 'approved'
            and coalesce(st.forbidden, false) = false
            and lower(replace(st.locale, '_', '-')) in (lower($3), lower($4))
        join glossary_concepts c on c.id = st.concept_id and c.archived_at is null
        join glossary_terms tt on tt.glossary_id = g.id
            and tt.concept_id = st.concept_id
            and tt.archived_at is null
            and tt.review_status = 'approved'
            and lower(replace(tt.locale, '_', '-')) in (lower($5), lower($6))
        where pg.project_id = $2
          and g.organization_id = $1
          and g.status = 'active'
          and g.source = 'native'
          and st.term <> ''
          and tt.term <> ''
        order by pg.priority,
                 (lower(replace(st.locale, '_', '-')) = lower($3)) desc,
                 (lower(replace(tt.locale, '_', '-')) = lower($5)) desc,
                 st.term,
                 tt.term
        limit $7`,
		organizationID, projectID,
		sourceLocale, irisLanguage(sourceLocale),
		targetLocale, irisLanguage(targetLocale),
		editorCatImageGlossaryLimit,
	)
	if err != nil {
		return nil
	}
	defer rows.Close()
	terms := make([]editorCatImageGlossaryEntry, 0)
	seen := make(map[string]struct{})
	for rows.Next() {
		var entry editorCatImageGlossaryEntry
		if err := rows.Scan(&entry.sourceTerm, &entry.targetTerm, &entry.targetLocale, &entry.forbidden, &entry.note); err != nil {
			continue
		}
		entry.sourceTerm = strings.TrimSpace(entry.sourceTerm)
		entry.targetTerm = strings.TrimSpace(entry.targetTerm)
		entry.note = strings.TrimSpace(entry.note)
		if entry.sourceTerm == "" || entry.targetTerm == "" {
			continue
		}
		dedupKey := strings.ToLower(entry.sourceTerm) + "\x00" + strings.ToLower(entry.targetTerm)
		if _, ok := seen[dedupKey]; ok {
			continue
		}
		seen[dedupKey] = struct{}{}
		terms = append(terms, entry)
	}
	return terms
}

func (api *editorCatAPI) runEditorCatImageLocalise(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, targetLocale string,
	sourceBytes []byte,
	sourceType, instructions string,
) (editorCatImageOutput, []irisTokenUsage, error) {
	model, ok := irisModelByID("image-localise")
	if !ok {
		return editorCatImageOutput{}, nil, editorCatFailure(503, "provider_unavailable", "Image AI is not configured")
	}
	prompt := api.buildEditorCatImageLocalisePrompt(r.Context(), actor, project, targetLocale, instructions)
	fields := irisGenerateRequest{"targetLocale": targetLocale}
	request := irisProviderRequest{
		Model:  model,
		Prompt: prompt,
		Inputs: []irisProviderInput{{Role: "image", Bytes: sourceBytes, ContentType: sourceType}},
		Fields: fields,
	}
	outputs, err := api.ai.provider.Generate(r.Context(), request)
	if err != nil {
		return editorCatImageOutput{}, nil, editorCatFailure(400, "localization_failed", "Image regeneration failed")
	}
	if len(outputs) == 0 || len(outputs[0].Bytes) == 0 {
		return editorCatImageOutput{}, nil, editorCatFailure(400, "localization_failed", "Image regeneration failed")
	}
	out := outputs[0]
	contentType := out.ContentType
	if contentType == "" {
		contentType = "image/png"
	}
	usage := out.Usage
	metered := api.ai.metered(r.Context(), actor.OrganizationID)
	api.chargeEditorCatImageVariant(r, actor, project, targetLocale, "project_image_variant", metered, usage, map[string]any{
		"channel": "project", "project_id": project.ID, "target_locale": targetLocale, "source_path": sourcePath,
	}, meterForProject(project.ID, "", "", irisGenerationRecords(request, outputs)))
	return editorCatImageOutput{bytes: out.Bytes, contentType: contentType, metered: metered}, usage, nil
}

func (api *editorCatAPI) runEditorCatImageEdit(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, targetLocale string,
	request editorCatImageEditRequest,
	imageBytes []byte,
	imageType string,
	maskBytes []byte,
	references [][]byte,
) (editorCatImageOutput, []irisTokenUsage, error) {
	model, ok := irisModelByID("image-edit")
	if !ok {
		return editorCatImageOutput{}, nil, editorCatFailure(503, "provider_unavailable", "Image AI is not configured")
	}
	inputs := []irisProviderInput{{Role: "image", Bytes: imageBytes, ContentType: imageType}}
	if len(maskBytes) > 0 {
		inputs = append(inputs, irisProviderInput{Role: "mask", Bytes: maskBytes, ContentType: "image/png"})
	}
	for _, ref := range references {
		inputs = append(inputs, irisProviderInput{Role: "image", Bytes: ref, ContentType: "image/png"})
	}
	generation := irisProviderRequest{
		Model:  model,
		Prompt: editorCatImageEditPrompt(request),
		Inputs: inputs,
	}
	outputs, err := api.ai.provider.Generate(r.Context(), generation)
	if err != nil {
		return editorCatImageOutput{}, nil, editorCatFailure(400, "localization_failed", "Image edit failed")
	}
	if len(outputs) == 0 || len(outputs[0].Bytes) == 0 {
		return editorCatImageOutput{}, nil, editorCatFailure(400, "localization_failed", "Image edit failed")
	}
	out := outputs[0]
	contentType := out.ContentType
	if contentType == "" {
		contentType = "image/png"
	}
	usage := out.Usage
	metered := api.ai.metered(r.Context(), actor.OrganizationID)
	api.chargeEditorCatImageVariant(r, actor, project, targetLocale, "project_image_variant", metered, usage, map[string]any{
		"channel": "project", "project_id": project.ID, "target_locale": targetLocale,
		"source_path": sourcePath, "image_edit_kind": request.Kind,
	}, meterForProject(project.ID, "", "", irisGenerationRecords(generation, outputs)))
	return editorCatImageOutput{bytes: out.Bytes, contentType: contentType, metered: metered}, usage, nil
}

func (api *editorCatAPI) persistEditorCatImageVariant(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, targetLocale, sourceFileID, filename string,
	content []byte,
	contentType, provenance string,
	force bool,
	_ []irisTokenUsage,
) (any, int, error) {
	if err := api.ensureEditorCatImageVariant(r, actor, project, sourcePath, targetLocale, sourceFileID); err != nil {
		return nil, 0, err
	}
	storedID, _, err := api.insertEditorCatStoredOutput(r, actor, project, filename, content, contentType, map[string]any{
		"imageLocalizationOutput": true,
		"sourcePath":              sourcePath,
		"targetLocale":            targetLocale,
	})
	if err != nil {
		return nil, 0, err
	}
	return api.updateEditorCatImageVariantStored(r, actor, project, sourcePath, targetLocale, sourceFileID, storedID, "needs_review", provenance, force, nil)
}

func (api *editorCatAPI) storeEditorCatImageVariantOutput(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, targetLocale, sourceFileID, previousStoredID string,
	edited editorCatImageOutput,
	editKind, provenance string,
	force bool,
	_ []irisTokenUsage,
) (any, int, error) {
	filename := editorCatLocalizedImageFilename(path.Base(sourcePath), targetLocale, edited.contentType)
	storedID, _, err := api.insertEditorCatStoredOutput(r, actor, project, filename, edited.bytes, edited.contentType, map[string]any{
		"imageLocalizationOutput": true,
		"imageEdit":               editKind,
		"previousStoredFileId":    previousStoredID,
		"sourcePath":              sourcePath,
		"targetLocale":            targetLocale,
	})
	if err != nil {
		return nil, 0, err
	}
	// The edit took a while: it never replaces an image someone saved meanwhile.
	return api.updateEditorCatImageVariantStored(r, actor, project, sourcePath, targetLocale, sourceFileID, storedID, "needs_review", provenance, force, &previousStoredID)
}

func (api *editorCatAPI) updateEditorCatImageVariantStored(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, targetLocale, sourceFileID, storedFileID, status, provenance string,
	force bool,
	baseFileID *string,
) (any, int, error) {
	var id, variantStatus string
	err := api.Pool.QueryRow(r.Context(), `
        update project_image_variants
        set stored_file_id=$5, status=$6, provenance=$7, reviewed_at=null, reviewed_by_user_id=null, updated_at=now()
        where organization_id=$1 and project_id=$2 and source_path=$3 and target_locale=$4
          and (
            $8 = ''
            or repository_source_file_id is null
            or repository_source_file_id = nullif($8, '')::uuid
          )
          and ($9::text is null or stored_file_id is not distinct from nullif($9::text, ''))
          and ($10::boolean or status <> 'approved')
        returning id, status`,
		actor.OrganizationID, project.ID, sourcePath, targetLocale, storedFileID, status, provenance, strings.TrimSpace(sourceFileID), baseFileID, force && actor.CanApproveLocale(targetLocale),
	).Scan(&id, &variantStatus)
	if errors.Is(err, pgx.ErrNoRows) {
		// Someone else's save or approval landed after this one was checked.
		currentStatus, currentFileID, _, stateErr := api.editorCatImageVariantState(r, actor, project, sourcePath, targetLocale)
		if stateErr != nil {
			return nil, 0, stateErr
		}
		if baseFileID != nil && currentFileID != *baseFileID {
			return nil, 0, editorCatStaleFile(actor, project, currentFileID)
		}
		if err := rejectApprovedEditorCatFile(actor, targetLocale, currentStatus, force); err != nil {
			return nil, 0, err
		}
		return nil, 0, editorCatFailure(400, "variant_not_found", "File variant not found")
	}
	if err != nil {
		return nil, 0, err
	}
	return editorCatImageVariantResponse(actor, project, id, variantStatus, storedFileID), http.StatusOK, nil
}

func editorCatImageVariantResponse(actor editorCatActor, project editorCatProject, id, status, storedFileID string) map[string]any {
	asset := editorCatAssetPath(actor.OrganizationSlug, project.ID, storedFileID)
	return map[string]any{
		"imageVariant": map[string]any{
			"id":             id,
			"status":         status,
			"targetAssetUrl": asset,
			"storedFileId":   storedFileID,
		},
	}
}

func (api *editorCatAPI) editorCatImageVariantState(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, targetLocale string,
) (status string, storedFileID string, boundSourceFileID string, err error) {
	var stored, bound *string
	err = api.Pool.QueryRow(r.Context(), `
        select status, stored_file_id, repository_source_file_id::text from project_image_variants
        where organization_id=$1 and project_id=$2 and source_path=$3 and target_locale=$4`,
		actor.OrganizationID, project.ID, sourcePath, targetLocale,
	).Scan(&status, &stored, &bound)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", "", nil
	}
	if err != nil {
		return "", "", "", err
	}
	if stored != nil {
		storedFileID = *stored
	}
	if bound != nil {
		boundSourceFileID = *bound
	}
	return status, storedFileID, boundSourceFileID, nil
}

func (api *editorCatAPI) updateEditorCatVideoVariantStored(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, targetLocale, sourceFileID, storedFileID, status, provenance string,
	force bool,
	baseFileID *string,
) (any, int, error) {
	var id, variantStatus string
	err := api.Pool.QueryRow(r.Context(), `
        update project_video_variants
        set stored_file_id=$5, status=$6, provenance=$7, reviewed_at=null, reviewed_by_user_id=null, updated_at=now()
        where organization_id=$1 and project_id=$2 and source_path=$3 and target_locale=$4
          and (
            $8 = ''
            or repository_source_file_id is null
            or repository_source_file_id = nullif($8, '')::uuid
          )
          and ($9::text is null or stored_file_id is not distinct from nullif($9::text, ''))
          and ($10::boolean or status <> 'approved')
        returning id, status`,
		actor.OrganizationID, project.ID, sourcePath, targetLocale, storedFileID, status, provenance, strings.TrimSpace(sourceFileID), baseFileID, force && actor.CanApproveLocale(targetLocale),
	).Scan(&id, &variantStatus)
	if errors.Is(err, pgx.ErrNoRows) {
		// Someone else's save or approval landed after this one was checked.
		currentStatus, currentFileID, _, stateErr := api.editorCatVideoVariantState(r, actor, project, sourcePath, targetLocale)
		if stateErr != nil {
			return nil, 0, stateErr
		}
		if baseFileID != nil && currentFileID != *baseFileID {
			return nil, 0, editorCatStaleFile(actor, project, currentFileID)
		}
		if err := rejectApprovedEditorCatFile(actor, targetLocale, currentStatus, force); err != nil {
			return nil, 0, err
		}
		return nil, 0, editorCatFailure(400, "variant_not_found", "File variant not found")
	}
	if err != nil {
		return nil, 0, err
	}
	return editorCatVideoVariantResponse(actor, project, id, variantStatus, storedFileID), http.StatusOK, nil
}

func editorCatVideoVariantResponse(actor editorCatActor, project editorCatProject, id, status, storedFileID string) map[string]any {
	asset := editorCatAssetPath(actor.OrganizationSlug, project.ID, storedFileID)
	return map[string]any{
		"imageVariant": map[string]any{
			"id":             id,
			"status":         status,
			"targetAssetUrl": asset,
			"storedFileId":   storedFileID,
		},
	}
}

func (api *editorCatAPI) editorCatVideoVariantState(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, targetLocale string,
) (status, storedFileID, boundSourceFileID string, err error) {
	var statusValue, stored, bound *string
	err = api.Pool.QueryRow(r.Context(), `
        select status, stored_file_id, repository_source_file_id::text
        from project_video_variants
        where organization_id=$1 and project_id=$2 and source_path=$3 and target_locale=$4
        limit 1`, actor.OrganizationID, project.ID, sourcePath, targetLocale,
	).Scan(&statusValue, &stored, &bound)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", "", nil
	}
	if err != nil {
		return "", "", "", err
	}
	if statusValue != nil {
		status = *statusValue
	}
	if stored != nil {
		storedFileID = *stored
	}
	if bound != nil {
		boundSourceFileID = *bound
	}
	return status, storedFileID, boundSourceFileID, nil
}

func (api *editorCatAPI) ensureEditorCatVideoVariant(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, targetLocale, sourceFileID string,
) error {
	_, err := api.Pool.Exec(r.Context(), `
        insert into project_video_variants (
            organization_id, project_id, repository_source_file_id, source_path, target_locale, status, provenance
        ) values ($1,$2,$3,$4,$5,'draft','manual')
        on conflict (project_id, source_path, target_locale) do update
        set repository_source_file_id=coalesce(project_video_variants.repository_source_file_id, excluded.repository_source_file_id),
            updated_at=now()`,
		actor.OrganizationID, project.ID, sourceFileID, sourcePath, targetLocale,
	)
	return err
}

func (api *editorCatAPI) ensureEditorCatImageVariant(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, targetLocale, sourceFileID string,
) error {
	_, err := api.Pool.Exec(r.Context(), `
        insert into project_image_variants (
            organization_id, project_id, repository_source_file_id, source_path, target_locale, status, provenance
        ) values ($1,$2,$3,$4,$5,'draft','manual')
        on conflict (project_id, source_path, target_locale) do update
        set repository_source_file_id=coalesce(project_image_variants.repository_source_file_id, excluded.repository_source_file_id),
            updated_at=now()`,
		actor.OrganizationID, project.ID, sourceFileID, sourcePath, targetLocale,
	)
	return err
}

func (api *editorCatAPI) loadEditorCatRepositoryImageBytes(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	sourceFileID string,
) ([]byte, string, string, error) {
	var storedFileID string
	err := api.Pool.QueryRow(r.Context(), `
        select v.stored_file_id
        from repository_source_file_versions v
        where v.organization_id=$1 and v.project_id=$2 and v.repository_source_file_id=$3
        order by v.created_at desc, v.id desc limit 1`,
		actor.OrganizationID, project.ID, sourceFileID,
	).Scan(&storedFileID)
	if errors.Is(err, pgx.ErrNoRows) || strings.TrimSpace(storedFileID) == "" {
		return nil, "", "", editorCatFailure(400, "source_bytes_missing", "Source image bytes are missing")
	}
	if err != nil {
		return nil, "", "", err
	}
	return api.readEditorCatStoredFile(r.Context(), actor.OrganizationID, storedFileID)
}

func (api *editorCatAPI) readEditorCatStoredFile(ctx context.Context, organizationID, storedFileID string) ([]byte, string, string, error) {
	var location, key, filename, contentType string
	err := api.Pool.QueryRow(ctx, `
        select storage_provider, storage_key, filename, content_type
        from stored_files where id=$1 and organization_id=$2`,
		storedFileID, organizationID,
	).Scan(&location, &key, &filename, &contentType)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, "", "", editorCatFailure(400, "source_bytes_missing", "Source image bytes are missing")
		}
		return nil, "", "", err
	}
	store, err := api.resolveStoredFileStore(location)
	if err != nil {
		return nil, "", "", err
	}
	body, _, err := store.Get(ctx, key)
	if errors.Is(err, objectstore.ErrNotFound) {
		return nil, "", "", editorCatFailure(404, "file_not_found", "File not found")
	}
	if err != nil {
		return nil, "", "", editorCatFailure(400, "source_bytes_missing", "Source image bytes are missing")
	}
	defer func() { _ = body.Close() }()
	bytes, err := io.ReadAll(io.LimitReader(body, editorCatImageBodyLimit+1))
	if err != nil {
		return nil, "", "", err
	}
	if len(bytes) == 0 {
		return nil, "", "", editorCatFailure(400, "source_bytes_missing", "Source image bytes are missing")
	}
	if contentType == "" {
		contentType = editorCatImageContentType(filename, "")
	}
	return bytes, contentType, filename, nil
}

func (api *editorCatAPI) insertEditorCatStoredOutput(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	filename string,
	content []byte,
	contentType string,
	metadata map[string]any,
) (string, string, error) {
	if api.objects.ObjectStorage() == nil {
		return "", "", editorCatFailure(503, "object_storage_unavailable", "Object storage is unavailable")
	}
	if contentType == "" {
		contentType = "image/png"
	}
	if filename == "" {
		filename = "image.png"
	}
	storedID := "file_" + uuid.NewString()
	location := api.objects.ObjectStorage().DefaultLocationID()
	objectKey := fmt.Sprintf("editor-cat-images/%s/%s/%s/%s", actor.OrganizationID, project.ID, storedID, path.Base(filename))
	ref, _, err := api.objects.ObjectStorage().Put(r.Context(), objectstore.PutInput{
		Key:         objectKey,
		Body:        bytes.NewReader(content),
		Size:        int64(len(content)),
		ContentType: contentType,
	})
	if err != nil {
		return "", "", err
	}
	sum := sha256.Sum256(content)
	metaJSON, _ := json.Marshal(metadata)
	storageURL := fmt.Sprintf("object://%s/%s", ref.LocationID, ref.Key)
	_, err = api.Pool.Exec(r.Context(), `
        insert into stored_files (
            id, organization_id, project_id, created_by_user_id, role, source_kind,
            storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256, metadata
        ) values ($1,$2,$3,$4,'output','job_output',$5,$6,$7,$8,$9,$10,$11,$12::jsonb)`,
		storedID, actor.OrganizationID, project.ID, actor.UserID,
		ref.LocationID, ref.Key, storageURL, filename, contentType, len(content), hex.EncodeToString(sum[:]), string(metaJSON),
	)
	if err != nil {
		return "", "", err
	}
	assetURL := editorCatAssetPath(actor.OrganizationSlug, project.ID, storedID)
	_ = location
	return storedID, assetURL, nil
}

func (api *editorCatAPI) upsertImageUrlTranslation(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	translationKeyID, targetLocale, assetURL, storedFileID string,
	keyMetadata []byte,
) (translationID, status string, err error) {
	metadata := map[string]any{}
	_ = json.Unmarshal(keyMetadata, &metadata)
	metadata["contentKind"] = "image_url"
	keyMetaJSON, _ := json.Marshal(metadata)
	translationMeta, _ := json.Marshal(map[string]any{
		"contentKind":  "image_url",
		"storedFileId": storedFileID,
	})
	err = synctag.InTx(r.Context(), api.Pool, synctag.UserOrSystem(actor.UserID), func(tx pgx.Tx) error {
		// Locks the key, then reads the segment lock, as every translation writer does. The route
		// checked the lock before the AI call; a lock set since then still refuses the write.
		before, err := lockEditorCatTranslation(r.Context(), tx, actor.OrganizationID, translationKeyID, targetLocale)
		if err != nil {
			return err
		}
		locked, err := editorCatLockedKeyIDs(r, tx, actor, project, targetLocale, []string{translationKeyID})
		if err != nil {
			return err
		}
		if locked[canonicalEditorCatID(translationKeyID)] {
			return editorCatFailure(409, "cat_segment_locked", "This string is locked")
		}
		if err := rejectEditorCatApproved(actor, before, targetLocale); err != nil {
			return err
		}
		if _, err := tx.Exec(r.Context(), `
            update project_translation_keys set metadata=$4::jsonb, updated_at=now()
            where id=$1 and organization_id=$2 and project_id=$3`,
			translationKeyID, actor.OrganizationID, project.ID, string(keyMetaJSON),
		); err != nil {
			return err
		}
		if err := tx.QueryRow(r.Context(), `
            insert into project_translations (
                organization_id, project_id, translation_key_id, target_locale, text, status, provenance, origin, metadata
            ) values ($1,$2,$3,$4,$5,'needs_review','manual','human',$6::jsonb)
            on conflict (translation_key_id, target_locale) do update
            set text=excluded.text, status='needs_review', provenance='manual', origin='human',
                reviewed_at=null, reviewed_by_user_id=null, metadata=excluded.metadata, updated_at=now()
            returning id, status`,
			actor.OrganizationID, project.ID, translationKeyID, targetLocale, assetURL, string(translationMeta),
		).Scan(&translationID, &status); err != nil {
			return err
		}
		_, err = recordEditorCatRevision(r.Context(), tx, actor.OrganizationID, editorCatRevisionWrite{
			TranslationID: translationID,
			Before:        before,
			AfterText:     assetURL,
			AfterStatus:   status,
			ActorUserID:   actor.UserID,
		})
		return err
	})
	return translationID, status, err
}

const (
	editorCatImageFetchTimeout      = 30 * time.Second
	editorCatImageFetchMaxRedirects = 3
)

// editorCatImageFetchClient fetches user-supplied image URLs. Source strings are
// editable by org members, so every hop must resolve to a public address:
// CheckRedirect re-validates each redirect target and publicnet.DialContext pins the
// connection to a routable IP (blocks loopback, link-local metadata, and VPC).
var editorCatImageFetchClient = editorCatPublicImageFetchClient()

func editorCatPublicImageFetchClient() *http.Client {
	return &http.Client{
		Timeout: editorCatImageFetchTimeout,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= editorCatImageFetchMaxRedirects {
				return fmt.Errorf("too many redirects")
			}
			return validatePublicHTTPURL(req.URL)
		},
		Transport: &http.Transport{
			Proxy:       nil,
			DialContext: publicnet.DialContext,
		},
	}
}

func editorCatFetchImageURL(ctx context.Context, raw string) ([]byte, string, string, error) {
	return editorCatFetchImageURLWithClient(ctx, editorCatImageFetchClient, raw)
}

func editorCatFetchImageURLWithClient(ctx context.Context, client *http.Client, raw string) ([]byte, string, string, error) {
	raw = strings.TrimSpace(raw)
	if !looksLikeEditorCatImageURL(raw) {
		return nil, "", "", editorCatFailure(400, "fetch_failed", "image fetch failed")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, raw, nil)
	if err != nil {
		return nil, "", "", editorCatFailure(400, "fetch_failed", "image fetch failed")
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, "", "", editorCatFailure(400, "fetch_failed", "image fetch failed")
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= 400 {
		return nil, "", "", editorCatFailure(400, "fetch_failed", "image fetch failed")
	}
	content, err := io.ReadAll(io.LimitReader(resp.Body, editorCatMaxImageFetchSize+1))
	if err != nil || len(content) == 0 || len(content) > editorCatMaxImageFetchSize {
		return nil, "", "", editorCatFailure(400, "unsupported_image_response", "Edits must be images")
	}
	contentType := resp.Header.Get("Content-Type")
	if contentType == "" || !strings.HasPrefix(contentType, "image/") {
		return nil, "", "", editorCatFailure(400, "unsupported_image_response", "Edits must be images")
	}
	filename := path.Base(raw)
	if filename == "." || filename == "/" {
		filename = "image.png"
	}
	return content, contentType, filename, nil
}

var editorCatLocaleFilenamePattern = regexp.MustCompile(`[^a-z0-9._-]+`)

func editorCatLocalizedImageFilename(filename, targetLocale, contentType string) string {
	suffix := "-localized"
	if trimmed := strings.TrimSpace(targetLocale); trimmed != "" {
		suffix = "-" + strings.ToLower(editorCatLocaleFilenamePattern.ReplaceAllString(trimmed, "-"))
	}
	ext := editorCatImageOutputExt(contentType)
	if filename == "" {
		return "image" + suffix + "." + ext
	}
	dot := strings.LastIndex(filename, ".")
	if dot <= 0 {
		return filename + suffix + "." + ext
	}
	return filename[:dot] + suffix + "." + ext
}

func editorCatImageOutputExt(contentType string) string {
	switch {
	case strings.Contains(contentType, "webp"):
		return "webp"
	case strings.Contains(contentType, "jpeg"), strings.Contains(contentType, "jpg"):
		return "jpg"
	default:
		return "png"
	}
}

// chargeEditorCatImageURLTranslation is a second charge for a model call that
// runEditorCatImageLocalise charged already, as project_image_variant. The usage meter counts the
// call once, so this charge ends with the new billing. metered is what the first charge used: reading
// the flag again could give another answer, and charge the call both ways.
func (api *editorCatAPI) chargeEditorCatImageURLTranslation(r *http.Request, actor editorCatActor, project editorCatProject, targetLocale string, metered bool, usage []irisTokenUsage) {
	if metered {
		return
	}
	api.chargeEditorCatImageVariant(r, actor, project, targetLocale, "project_image_url_translation", metered, usage, map[string]any{
		"channel": "project", "project_id": project.ID, "target_locale": targetLocale,
	}, nil)
}

func (api *editorCatAPI) chargeEditorCatImageVariant(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	targetLocale, source string,
	metered bool,
	usage []irisTokenUsage,
	dimensions map[string]any,
	records []*billingv1.RecordRequest,
) {
	if api.ai == nil || api.ai.meter == nil {
		return
	}
	scope := irisOrgScope{OrganizationID: actor.OrganizationID, UserID: actor.UserID, Role: actor.Role}
	charger := usageCharger{meter: api.ai.meter, pool: api.ai.pool, metered: metered}
	if len(usage) > 0 {
		for i, entry := range usage {
			if i > 0 {
				records = nil
			}
			charger.charge(r.Context(), scope, irisCharge{
				OperationKey: irisOperationKey("editor-cat-image") + fmt.Sprintf(":%d", i),
				Source:       source,
				Track: autumn.TrackTokensRequest{
					ModelID:      entry.Model,
					InputTokens:  entry.InputTokens,
					OutputTokens: entry.OutputTokens,
					Properties:   map[string]any{"feature": source, "user_id": actor.UserID, "project_id": project.ID, "target_locale": targetLocale},
				},
				Dimensions: dimensions,
				Records:    records,
			})
		}
		return
	}
	model, ok := irisModelByID("image-localise")
	if !ok {
		return
	}
	credits := api.ai.creditModels()
	tokens, ok := irisSyntheticCredit(irisJobRecord{Model: model.ID, OrgID: actor.OrganizationID}, credits)
	if !ok {
		return
	}
	charger.charge(r.Context(), scope, irisCharge{
		OperationKey: irisOperationKey("editor-cat-image"),
		Source:       source,
		Track:        tokens,
		Units:        true,
		Dimensions:   dimensions,
		Records:      records,
	})
}
