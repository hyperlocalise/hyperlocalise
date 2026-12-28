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
	"mime/multipart"
	"net/http"
	"net/url"
	"path"
	"strings"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/jackc/pgx/v5"
)

const (
	orgEditorImageUploadMaxBytes   = 10 << 20
	orgEditorImageUploadMaxRequest = orgEditorImageUploadMaxBytes + (64 << 10)
)

var orgEditorImageContentTypes = map[string]struct{}{
	"image/png":  {},
	"image/jpeg": {},
	"image/webp": {},
}

// Editor images embedded in markdown documents (web and Iris).
func (api *editorCatAPI) registerOrgEditorFiles(mux *http.ServeMux, verifier SessionVerifier) {
	postPattern := "POST " + orgRoutePrefix + "/files"
	getPattern := "GET " + orgRoutePrefix + "/files/{fileId}"
	registerAuthenticated(mux, verifier, postPattern, http.HandlerFunc(api.postOrgEditorFile))
	registerAuthenticated(mux, verifier, getPattern, http.HandlerFunc(api.serveOrgEditorFile))
}

func orgEditorFilePath(organizationSlug, fileID string) string {
	return "/api/orgs/" + url.PathEscape(organizationSlug) + "/files/" + url.PathEscape(fileID)
}

func (api *editorCatAPI) postOrgEditorFile(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if denyBrowserMutation(r) {
		writeEditorCatError(w, r, "origin_guard", editorCatFailure(403, "forbidden", "Cross-origin request denied"))
		return
	}
	if api.Pool == nil || api.objects.ObjectStorage() == nil {
		writeEditorCatError(w, r, "availability", editorCatFailure(503, "editor_unavailable", "Editor service unavailable"))
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), editorCatRequestTimeout)
	defer cancel()
	r = r.WithContext(ctx)

	claims, ok := ctx.Value(authContextKey{}).(AuthClaims)
	if !ok {
		writeEditorCatError(w, r, "auth", editorCatFailure(401, "unauthorized", "Authentication required"))
		return
	}

	slug := r.PathValue("organizationSlug")
	actor, err := api.actorFor(ctx, claims, slug, false)
	if err != nil {
		writeEditorCatError(w, r, "resolve_actor", err)
		return
	}
	if !actor.CanRead() {
		writeEditorCatError(w, r, "forbidden", editorCatFailure(403, "forbidden", "Insufficient permissions"))
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, orgEditorImageUploadMaxRequest)
	if err := r.ParseMultipartForm(orgEditorImageUploadMaxRequest); err != nil {
		if errors.Is(err, multipart.ErrMessageTooLarge) || strings.Contains(err.Error(), "too large") {
			writeEditorCatError(w, r, "size", editorCatFailure(413, "file_upload_too_large", "File upload is too large"))
			return
		}
		writeEditorCatError(w, r, "multipart", editorCatFailure(400, "invalid_upload_payload", "Invalid upload payload"))
		return
	}

	fileHeaders := r.MultipartForm.File["file"]
	if len(fileHeaders) == 0 {
		writeEditorCatError(w, r, "file", editorCatFailure(400, "file_required", "An image file is required."))
		return
	}
	content, filename, contentType, err := readOrgEditorImageUpload(fileHeaders[0])
	if err != nil {
		writeEditorCatError(w, r, "upload", err)
		return
	}

	var projectID *string
	if raw := strings.TrimSpace(editorCatFormValue(r.MultipartForm.Value, "projectId")); raw != "" {
		project, err := api.OwnedProject(ctx, actor, raw)
		if err != nil {
			writeEditorCatError(w, r, "project", err)
			return
		}
		projectID = &project.ID
	}

	storedID, _, err := api.insertOrgEditorStoredFile(ctx, actor, projectID, filename, content, contentType, map[string]any{"uploadSurface": "markdown_editor"})
	if err != nil {
		writeEditorCatError(w, r, "store", err)
		return
	}

	editorJSON(ctx, w, http.StatusCreated, orgEditorFileResponse(actor, storedID, filename, contentType, len(content)))
}

func orgEditorFileResponse(actor editorCatActor, storedID, filename, contentType string, byteSize int) map[string]any {
	return map[string]any{
		"file": map[string]any{
			"id":          storedID,
			"url":         orgEditorFilePath(actor.OrganizationSlug, storedID),
			"filename":    filename,
			"contentType": contentType,
			"byteSize":    byteSize,
		},
	}
}

func readOrgEditorImageUpload(header *multipart.FileHeader) (content []byte, filename, contentType string, err error) {
	file, err := header.Open()
	if err != nil {
		return nil, "", "", err
	}
	defer func() { _ = file.Close() }()
	content, err = io.ReadAll(io.LimitReader(file, orgEditorImageUploadMaxBytes+1))
	if err != nil {
		return nil, "", "", err
	}
	if len(content) == 0 || len(content) > orgEditorImageUploadMaxBytes {
		return nil, "", "", editorCatFailure(413, "file_upload_too_large", "File upload is too large")
	}
	filename = strings.TrimSpace(header.Filename)
	if filename == "" {
		filename = "image.png"
	}
	contentType = strings.ToLower(strings.TrimSpace(strings.Split(header.Header.Get("Content-Type"), ";")[0]))
	if contentType == "" || !strings.HasPrefix(contentType, "image/") {
		contentType = editorCatImageContentType(filename, "")
	}
	if _, ok := orgEditorImageContentTypes[contentType]; !ok {
		return nil, "", "", editorCatFailure(415, "unsupported_image_type", "Only PNG, JPEG, and WebP images are supported.")
	}
	return content, filename, contentType, nil
}

func (api *editorCatAPI) insertOrgEditorStoredFile(
	ctx context.Context,
	actor editorCatActor,
	projectID *string,
	filename string,
	content []byte,
	contentType string,
	metadata map[string]any,
) (string, string, error) {
	storedID := "file_" + uuid.NewString()
	objectKey := fmt.Sprintf(
		"editor-uploads/%s/%s/%s",
		actor.OrganizationID,
		storedID,
		path.Base(filename),
	)
	ref, _, err := api.objects.ObjectStorage().Put(ctx, objectstore.PutInput{
		Key:         objectKey,
		Body:        bytes.NewReader(content),
		Size:        int64(len(content)),
		ContentType: contentType,
	})
	if err != nil {
		return "", "", err
	}
	sum := sha256.Sum256(content)
	metaJSON, err := json.Marshal(metadata)
	if err != nil {
		return "", "", err
	}
	storageURL := fmt.Sprintf("object://%s/%s", ref.LocationID, ref.Key)
	var projectValue any
	if projectID != nil {
		projectValue = *projectID
	}
	_, err = api.Pool.Exec(ctx, `
        insert into stored_files (
            id, organization_id, project_id, created_by_user_id, role, source_kind,
            storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256, metadata
        ) values ($1,$2,$3,$4,'asset','editor_upload',$5,$6,$7,$8,$9,$10,$11,$12::jsonb)`,
		storedID, actor.OrganizationID, projectValue, actor.UserID,
		ref.LocationID, ref.Key, storageURL, filename, contentType, len(content), hex.EncodeToString(sum[:]), string(metaJSON),
	)
	if err != nil {
		return "", "", err
	}
	return storedID, storageURL, nil
}

func (api *editorCatAPI) serveOrgEditorFile(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if api.Pool == nil {
		writeEditorCatError(w, r, "availability", editorCatFailure(503, "editor_unavailable", "Editor service unavailable"))
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), editorCatRequestTimeout)
	defer cancel()
	r = r.WithContext(ctx)

	claims, ok := ctx.Value(authContextKey{}).(AuthClaims)
	if !ok {
		writeEditorCatError(w, r, "auth", editorCatFailure(401, "unauthorized", "Authentication required"))
		return
	}

	fileID := strings.TrimSpace(r.PathValue("fileId"))
	if fileID == "" {
		writeEditorCatError(w, r, "param", editorCatFailure(404, "file_not_found", "File not found"))
		return
	}

	slug := r.PathValue("organizationSlug")
	// A vendor opens the pictures in the comments and glossary terms of their open tasks, and
	// nothing else here.
	actor, err := api.actorFor(ctx, claims, slug, true)
	if err != nil {
		writeEditorCatError(w, r, "resolve_actor", err)
		return
	}

	ok, err = api.mayReadOrgEditorFile(ctx, actor, fileID)
	if err != nil {
		writeEditorCatError(w, r, "access", err)
		return
	}
	if !ok {
		writeEditorCatError(w, r, "missing", editorCatFailure(404, "file_not_found", "File not found"))
		return
	}

	body, contentType, filename, err := api.readEditorCatStoredFile(ctx, actor.OrganizationID, fileID)
	if err != nil {
		writeEditorCatError(w, r, "read", err)
		return
	}

	isImage := strings.HasPrefix(strings.ToLower(contentType), "image/")
	w.Header().Set("Content-Type", contentType)
	disposition := "attachment"
	if isImage {
		disposition = "inline"
	}
	w.Header().Set("Content-Disposition", disposition+`; filename*=UTF-8''`+url.PathEscape(filename))
	w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox;")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if !isImage {
		w.Header().Set("X-Download-Options", "noopen")
	}
	if isImage {
		w.Header().Set("Cache-Control", "private, max-age=60")
	} else {
		w.Header().Set("Cache-Control", "no-store")
	}
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(body)
}

func (api *editorCatAPI) mayReadOrgEditorFile(ctx context.Context, actor editorCatActor, fileID string) (bool, error) {
	var createdBy *string
	var projectID *string
	var role string
	var commentImage commentImagePlace
	var pictureGlossaryID string
	err := api.Pool.QueryRow(ctx, `
        select created_by_user_id, project_id, role, `+commentImagePlaceSQL+`, `+glossaryPictureSQL+`
        from stored_files
        where id=$1 and organization_id=$2
        limit 1`, fileID, actor.OrganizationID,
	).Scan(&createdBy, &projectID, &role, &commentImage.sourcePath, &commentImage.targetLocale, &pictureGlossaryID)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if role != "asset" {
		return false, nil
	}
	if commentImage.targetLocale != "" && projectID != nil {
		return api.mayReadCommentImage(ctx, actor, *projectID, commentImage)
	}
	if pictureGlossaryID != "" {
		return api.mayReadGlossaryPicture(ctx, actor, pictureGlossaryID)
	}
	if !actor.CanRead() {
		return false, nil
	}
	if projectID == nil || strings.TrimSpace(*projectID) == "" {
		// Mirrors Hono canAccessStoredFile: a workspace-scoped upload is for its uploader and for
		// people with org-wide project access (admin, localization manager). A row with no
		// uploader predates uploader tracking and stays readable to the workspace.
		if createdBy == nil {
			return true, nil
		}
		return *createdBy == actor.UserID || actor.HasOrgWideProjectAccess(), nil
	}
	_, err = api.OwnedProject(ctx, actor, *projectID)
	if err != nil {
		var failure *editorCatError
		if errors.As(err, &failure) && failure.Status == http.StatusNotFound {
			return false, nil
		}
		return false, err
	}
	return true, nil
}
