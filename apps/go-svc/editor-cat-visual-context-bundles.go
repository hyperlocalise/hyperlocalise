package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/previewbundle"
	"github.com/hyperlocalise/hyperlocalise/internal/visualcapture"
	"github.com/jackc/pgx/v5"
)

// HTML capture revisions are portable preview bundles (`.hlpreview.zip`). Finalize runs
// them through the shared validator: an invalid bundle never becomes ready, so the
// capture keeps showing its previous revision. A valid one is stored a second time,
// sanitized, and only that copy is ever handed out.

// finalizeVisualContextBundle checks and publishes an uploaded bundle.
func (api *editorCatAPI) finalizeVisualContextBundle(ctx context.Context, store objectstore.Store, revision visualcapture.BundleRevision) (any, int, error) {
	finalized, err := api.visualCaptures().FinalizeBundle(ctx, store, revision)
	var invalid *previewbundle.ValidationError
	if errors.As(err, &invalid) {
		return visualContextBundleInvalid(invalid.Problems), http.StatusUnprocessableEntity, nil
	}
	if err != nil {
		return nil, 0, visualCaptureFailure(err)
	}
	return map[string]any{
		"revision": map[string]any{"id": revision.ID, "status": "ready", "digest": finalized.Digest},
		"warnings": finalized.Warnings,
	}, http.StatusOK, nil
}

func visualContextBundleInvalid(problems []previewbundle.Problem) map[string]any {
	return map[string]any{
		"error":   "visual_context_bundle_invalid",
		"message": "The preview bundle is not valid. Fix the listed problems and upload it again.",
		"details": map[string]any{"problems": visualcapture.Problems(problems)},
	}
}

type editorCatVisualContextDigestCheckBody struct {
	Captures []visualcapture.DigestCheck `json:"captures"`
}

// checkVisualContextDigests tells a client which captures it needs to upload.
func (api *editorCatAPI) checkVisualContextDigests(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	if !actor.CanEdit() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	var body editorCatVisualContextDigestCheckBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	branch, err := api.resolveVisualContextBranch(r, actor, project)
	if err != nil {
		return nil, 0, err
	}
	results, err := api.visualCaptures().CheckDigests(r.Context(), visualCaptureScope(actor, project, branch), body.Captures)
	if err != nil {
		return nil, 0, visualCaptureFailure(err)
	}
	return map[string]any{"captures": results}, http.StatusOK, nil
}

type editorCatVisualContextPreview struct {
	RevisionID string          `json:"revisionId"`
	CaptureID  string          `json:"captureId"`
	Revision   int             `json:"revision"`
	Digest     string          `json:"digest"`
	Manifest   json.RawMessage `json:"manifest"`
	// BundleURL is a short-lived signed URL to the sanitized bundle.
	BundleURL string `json:"bundleUrl"`
}

// loadVisualContextPreview returns a ready HTML revision's sanitized bundle to anyone who
// can read the project. Pending and refused uploads are not found.
func (api *editorCatAPI) loadVisualContextPreview(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	revisionID, err := parseEditorCatUUID(r.PathValue("revisionId"))
	if err != nil {
		return nil, 0, editorCatFailure(404, "visual_context_preview_not_found", "Visual context preview not found")
	}
	var preview editorCatVisualContextPreview
	var location, key string
	err = api.Pool.QueryRow(r.Context(), `
        select id::text, capture_id::text, revision, content_digest, preview_manifest, object_location, preview_object_key
        from project_visual_context_asset_revisions
        where id = $1 and organization_id = $2 and project_id = $3
          and media_type = 'html' and status = 'ready' and preview_object_key is not null`,
		revisionID, actor.OrganizationID, project.ID,
	).Scan(&preview.RevisionID, &preview.CaptureID, &preview.Revision, &preview.Digest, &preview.Manifest, &location, &key)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, editorCatFailure(404, "visual_context_preview_not_found", "Visual context preview not found")
	}
	if err != nil {
		return nil, 0, err
	}
	if preview.BundleURL, err = api.signVisualContextDownload(r, location, key); err != nil {
		return nil, 0, err
	}
	return map[string]any{"preview": preview}, http.StatusOK, nil
}
