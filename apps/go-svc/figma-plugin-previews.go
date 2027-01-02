package main

import (
	"context"
	"errors"
	"io"
	"mime"
	"net/http"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/previewbundle"
	"github.com/hyperlocalise/hyperlocalise/internal/visualcapture"
)

// The Figma plugin sends a frame's HTML preview bundle in one request. Its window may only
// reach Hyperlocalise's own domains, so it cannot use the signed upload the browser and CLI
// use: go-svc writes the bytes to object storage, then runs the same finalize step.

const (
	figmaPreviewTimeout = 60 * time.Second
	figmaCaptureSource  = "figma"
)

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
	if r.ContentLength > visualcapture.MaxHTMLBytes {
		return nil, tooLarge
	}
	setStoredFileTransferDeadlines(w, visualcapture.MaxHTMLBytes, true)
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, visualcapture.MaxHTMLBytes))
	if isRequestBodyTooLarge(err) {
		return nil, tooLarge
	}
	if err != nil {
		return nil, editorCatFailure(http.StatusBadRequest, "invalid_project_payload", "The preview bundle could not be read")
	}
	return raw, nil
}

// storeFigmaPreview stores the frame, or says why its bundle is refused.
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

	preview, err := api.visualCaptures().StorePreview(r.Context(), visualCaptureScope(actor, project, branch), visualcapture.PreviewInput{
		Raw: raw, SourceType: figmaCaptureSource,
	})
	var invalid *previewbundle.ValidationError
	if errors.As(err, &invalid) {
		return visualContextBundleInvalid(invalid.Problems), http.StatusUnprocessableEntity, nil
	}
	if err != nil {
		return nil, 0, visualCaptureFailure(err)
	}
	if preview.Created {
		return map[string]any{"preview": preview}, http.StatusCreated, nil
	}
	return map[string]any{"preview": preview}, http.StatusOK, nil
}
