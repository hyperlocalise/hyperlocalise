package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"mime"
	"net/http"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/previewbundle"
	"github.com/jackc/pgx/v5"
)

// The Figma plugin sends a frame's HTML preview bundle in one request. Its window may only
// reach Hyperlocalise's own domains, so it cannot use the signed upload the browser and CLI
// use: go-svc writes the bytes to object storage, then runs the same finalize step.

const (
	figmaPreviewTimeout = 60 * time.Second
	// figmaCaptureSource is the capture source, and the source instance of a frame no capture
	// on the branch shows yet.
	figmaCaptureSource = "figma"
)

type figmaPluginPreview struct {
	CaptureID  string                                `json:"captureId"`
	RevisionID string                                `json:"revisionId"`
	Unresolved []editorCatVisualContextUnresolvedKey `json:"unresolved"`
	Warnings   []previewbundle.Problem               `json:"warnings"`
}

func (api *editorCatAPI) registerFigmaPlugin(mux *http.ServeMux) {
	mux.HandleFunc("POST "+figmaPluginRoutePrefix+"projects/{projectId}/visual-context/previews", api.handleFigmaPreview)
}

func (api *editorCatAPI) handleFigmaPreview(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if api.Pool == nil {
		writeEditorCatError(w, r, "availability", editorCatFailure(503, "editor_unavailable", "Editor service unavailable"))
		return
	}
	authCtx, cancelAuth := context.WithTimeout(r.Context(), figmaPluginAuthTimeout)
	actor, err := api.figmaPluginActor(r.WithContext(authCtx))
	cancelAuth()
	if err != nil {
		writeEditorCatError(w, r, "resolve_actor", err)
		return
	}
	noteRequest(r, "role", actor.Role, "user_id", actor.UserID)
	// The bundle is read before the project checks: closing the connection on a browser that is
	// still sending can lose the answer, and the plugin acts on the error code.
	raw, err := readFigmaPreviewBundle(w, r)
	if err != nil {
		writeEditorCatError(w, r, "read_body", err)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), figmaPreviewTimeout)
	defer cancel()
	r = r.WithContext(ctx)
	project, err := api.OwnedProject(ctx, actor, r.PathValue("projectId"))
	if err != nil {
		writeEditorCatError(w, r, "resolve_project", err)
		return
	}
	if !project.ViaTeam && !actor.HasOrgWideProjectAccess() {
		if actor.GrantScope, err = loadProjectGrantScope(ctx, api.Pool, actor.OrganizationID, actor.UserID, project.ID, actor.Role); err != nil {
			writeEditorCatError(w, r, "resolve_grant_scope", err)
			return
		}
	}
	value, status, err := api.storeFigmaPreview(r, actor, project, raw)
	if err != nil {
		writeEditorCatError(w, r, "handle", err)
		return
	}
	editorJSON(ctx, w, status, value)
}

func readFigmaPreviewBundle(w http.ResponseWriter, r *http.Request) ([]byte, error) {
	if contentType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || contentType != "application/zip" {
		return nil, editorCatFailure(http.StatusUnsupportedMediaType, "visual_context_asset_unsupported_type", "Send the preview bundle as application/zip")
	}
	tooLarge := editorCatFailure(http.StatusRequestEntityTooLarge, "visual_context_upload_too_large", "The preview bundle is larger than 25 MB")
	if r.ContentLength > visualContextAssetMaxHTMLBytes {
		return nil, tooLarge
	}
	setStoredFileTransferDeadlines(w, visualContextAssetMaxHTMLBytes, true)
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, visualContextAssetMaxHTMLBytes))
	if isRequestBodyTooLarge(err) {
		return nil, tooLarge
	}
	if err != nil {
		return nil, editorCatFailure(http.StatusBadRequest, "invalid_project_payload", "The preview bundle could not be read")
	}
	return raw, nil
}

// storeFigmaPreview registers the frame as a capture revision, stores the bundle and finalizes
// it. A bundle with a readable manifest is registered even when it is invalid, so the
// Screenshots library shows why it was refused next to the last working preview.
func (api *editorCatAPI) storeFigmaPreview(r *http.Request, actor editorCatActor, project editorCatProject, raw []byte) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	if !actor.CanEdit() {
		return nil, 0, editorCatFailure(http.StatusForbidden, "project_edit_forbidden", "You cannot edit this project")
	}
	if api.objects.ObjectStorage() == nil {
		return nil, 0, editorCatFailure(503, "object_storage_unavailable", "Visual context object storage is unavailable")
	}
	branch, err := api.resolveVisualContextBranch(r, actor, project)
	if err != nil {
		return nil, 0, err
	}
	if err := api.rejectProtectedBranchQuery(r, project.ID); err != nil {
		return nil, 0, err
	}

	manifest, err := previewbundle.ReadManifest(raw, visualContextBundleLimits())
	var invalid *previewbundle.ValidationError
	if errors.As(err, &invalid) {
		return visualContextBundleInvalid(invalid.Problems), http.StatusUnprocessableEntity, nil
	}
	if err != nil {
		return nil, 0, err
	}
	if manifest.Source.Type != figmaCaptureSource {
		return visualContextBundleInvalid([]previewbundle.Problem{{
			Code: previewbundle.CodeManifestInvalid, Path: previewbundle.ManifestPath,
			Message: `source.type must be "figma"`,
		}}), http.StatusUnprocessableEntity, nil
	}

	sum := sha256.Sum256(raw)
	body, err := api.figmaPreviewRevisionBody(r, actor, project, branch, manifest)
	if err != nil {
		return nil, 0, err
	}
	body.Asset = editorCatVisualContextAssetBody{
		MediaType: visualContextMediaHTML, ContentType: "application/zip",
		ContentSHA256: hex.EncodeToString(sum[:]), ByteSize: int64(len(raw)),
	}
	objectName, err := normalizeVisualContextRevisionBody(&body)
	if err != nil {
		return nil, 0, err
	}
	recorded, err := api.recordVisualContextRevision(r, actor, project, branch, objectName, body)
	if err != nil {
		return nil, 0, err
	}
	preview := figmaPluginPreview{
		CaptureID: recorded.capture.ID, RevisionID: recorded.revision.ID,
		Unresolved: recorded.unresolved, Warnings: []previewbundle.Problem{},
	}
	if recorded.revision.Status != "upload_pending" {
		// Warnings are not stored. These are the bytes the revision was made from, so checking
		// them again finds the same ones, for a plugin that lost the first answer.
		result, err := previewbundle.Validate(raw, visualContextBundleLimits())
		if err != nil && !errors.As(err, &invalid) {
			return nil, 0, err
		}
		if err == nil {
			preview.Warnings = visualContextProblems(result.Warnings)
		}
		return map[string]any{"preview": preview}, http.StatusOK, nil
	}

	store, err := api.objects.Resolve(recorded.location)
	if err != nil {
		return nil, 0, editorCatFailure(503, "object_storage_unavailable", "Visual context object storage is unavailable")
	}
	if _, err := store.Put(r.Context(), objectstore.PutInput{
		Key: recorded.objectKey, Body: bytes.NewReader(raw), Size: int64(len(raw)), ContentType: body.Asset.ContentType,
	}); err != nil {
		return nil, 0, err
	}
	value, status, err := api.finalizeVisualContextBundle(r, store, visualContextBundleRevision{
		id: recorded.revision.ID, location: recorded.location, key: recorded.objectKey,
		sha: body.Asset.ContentSHA256, byteSize: body.Asset.ByteSize,
		screenID: body.ScreenID, locale: body.Locale, variant: *body.Variant,
		width: body.Viewport.Width, height: body.Viewport.Height,
	})
	if err != nil || status != http.StatusOK {
		return value, status, err
	}
	if finalized, ok := value.(map[string]any); ok {
		if warnings, ok := finalized["warnings"].([]previewbundle.Problem); ok {
			preview.Warnings = warnings
		}
	}
	if recorded.created {
		return map[string]any{"preview": preview}, http.StatusCreated, nil
	}
	return map[string]any{"preview": preview}, http.StatusOK, nil
}

// figmaPreviewRevisionBody describes the bundle's screen and strings as a capture revision.
func (api *editorCatAPI) figmaPreviewRevisionBody(
	r *http.Request, actor editorCatActor, project editorCatProject, branch visualContextBranch, manifest previewbundle.Manifest,
) (editorCatVisualContextRevisionBody, error) {
	body := editorCatVisualContextRevisionBody{
		Source: figmaCaptureSource, ScreenID: manifest.Source.ScreenID, Locale: manifest.Locale,
		Viewport:    editorCatVisualContextViewport{Width: manifest.Viewport.Width, Height: manifest.Viewport.Height},
		Variant:     &manifest.Source.Variant,
		Occurrences: make([]editorCatVisualContextOccurrenceInput, len(manifest.Nodes)),
	}
	if manifest.Source.Title != "" {
		body.Title = &manifest.Source.Title
	}
	for i := range manifest.Nodes {
		node := &manifest.Nodes[i]
		body.Occurrences[i] = editorCatVisualContextOccurrenceInput{Key: node.Key, NodeID: &node.ID}
		if node.SourcePath != "" {
			body.Occurrences[i].SourcePath = &node.SourcePath
		}
	}

	// A frame uploaded by hand has another source instance. When one capture on the branch shows
	// this screen, the export updates it instead of adding a second one.
	rows, err := api.Pool.Query(r.Context(), `
        select distinct source_instance
        from project_visual_context_captures
        where organization_id = $1 and project_id = $2 and branch_id is not distinct from $3::uuid
          and screen_id = $4 and locale = $5 and viewport_width = $6 and viewport_height = $7 and variant = $8
        limit 2`,
		actor.OrganizationID, project.ID, branch.id, body.ScreenID, body.Locale,
		body.Viewport.Width, body.Viewport.Height, manifest.Source.Variant)
	if err != nil {
		return body, err
	}
	instances, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return body, err
	}
	body.SourceInstance = figmaCaptureSource
	if len(instances) == 1 {
		body.SourceInstance = instances[0]
	}
	return body, nil
}
