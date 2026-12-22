package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"path"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/previewbundle"
	"github.com/jackc/pgx/v5"
)

// HTML capture revisions are portable preview bundles (`.hlpreview.zip`). Finalize runs
// them through the shared validator: an invalid bundle never becomes ready, so the
// capture keeps showing its previous revision. A valid one is stored a second time,
// sanitized, and only that copy is ever handed out.

const (
	visualContextBundleMaxDigestChecks = 500
	visualContextPreviewObjectName     = "preview.zip"
	visualContextThumbnailObjectName   = "thumbnail"

	// Problem codes for a bundle that is valid on its own but does not fit its revision.
	visualContextBundleCaptureMismatch = "capture_mismatch"
	visualContextBundleNodeUnmapped    = "occurrence_node_missing"
	visualContextBundleKeyMismatch     = "occurrence_key_mismatch"
	visualContextBundleFileMismatch    = "occurrence_file_mismatch"

	visualContextDigestUnchanged = "unchanged"
	visualContextDigestChanged   = "changed"
	visualContextDigestNew       = "new"
)

func visualContextBundleLimits() previewbundle.Limits {
	limits := previewbundle.DefaultLimits()
	limits.MaxArchiveBytes = visualContextAssetMaxHTMLBytes
	return limits
}

// visualContextPreviewKey stores the sanitized bundle next to the upload.
func visualContextPreviewKey(objectKey string) string {
	return visualContextSiblingKey(objectKey, visualContextPreviewObjectName)
}

// visualContextSiblingKey names an object in the same folder as the upload.
func visualContextSiblingKey(objectKey, name string) string {
	if i := strings.LastIndexByte(objectKey, '/'); i >= 0 {
		return objectKey[:i+1] + name
	}
	return objectKey + "." + name
}

// visualContextBundleRevision is what finalize needs to check a bundle against the
// revision it was registered for.
type visualContextBundleRevision struct {
	id, location, key, sha string
	byteSize               int64
	screenID, locale       string
	variant                string
	width, height          int
}

// finalizeVisualContextBundle checks the uploaded bundle's size and SHA-256, validates
// and sanitizes it, checks it shows the registered capture and occurrences, stores the
// sanitized copy and marks the revision ready. Any failure deletes the upload, so the
// client can send a fixed bundle with a fresh URL from the register call.
func (api *editorCatAPI) finalizeVisualContextBundle(r *http.Request, store objectstore.Store, revision visualContextBundleRevision) (any, int, error) {
	raw, err := readVisualContextObject(r, store, revision.key, revision.byteSize)
	if errors.Is(err, objectstore.ErrNotFound) {
		return nil, 0, editorCatFailure(409, "visual_context_upload_missing", "The asset upload has not completed")
	}
	if err != nil {
		return nil, 0, err
	}
	sum := sha256.Sum256(raw)
	if int64(len(raw)) != revision.byteSize || hex.EncodeToString(sum[:]) != revision.sha {
		api.deleteVisualContextObject(r, revision.location, revision.key)
		return nil, 0, editorCatFailure(422, "visual_context_asset_content_mismatch", "The uploaded asset does not match its registered size and SHA-256")
	}
	result, err := previewbundle.Validate(raw, visualContextBundleLimits())
	var invalid *previewbundle.ValidationError
	if errors.As(err, &invalid) {
		return api.refuseVisualContextBundle(r, revision, invalid.Problems)
	}
	if err != nil {
		return nil, 0, err
	}
	problems, err := api.checkVisualContextBundleFits(r, revision, result.Manifest)
	if err != nil {
		return nil, 0, err
	}
	if len(problems) > 0 {
		return api.refuseVisualContextBundle(r, revision, problems)
	}

	archive, err := result.Archive()
	if err != nil {
		return nil, 0, err
	}
	previewKey := visualContextPreviewKey(revision.key)
	if _, err = store.Put(r.Context(), objectstore.PutInput{
		Key: previewKey, Body: bytes.NewReader(archive), Size: int64(len(archive)), ContentType: "application/zip",
	}); err != nil {
		return nil, 0, err
	}
	thumbnailKey, err := storeVisualContextBundleThumbnail(r, store, revision.key, result)
	if err != nil {
		return nil, 0, err
	}
	manifest, err := json.Marshal(result.Manifest)
	if err != nil {
		return nil, 0, err
	}
	tag, err := api.pool.Exec(r.Context(), `
        update project_visual_context_asset_revisions
        set status = 'ready', content_digest = $2, preview_object_key = $3, preview_manifest = $4,
            thumbnail_object_key = $5, validation_problems = null, updated_at = now()
        where id = $1 and status = 'upload_pending'`, revision.id, result.Digest, previewKey, manifest, thumbnailKey)
	if err != nil {
		return nil, 0, err
	}
	if tag.RowsAffected() == 0 {
		// Another finalize of the same revision won the race and stored the same content.
		return map[string]any{"revision": map[string]any{"id": revision.id, "status": "ready", "digest": result.Digest}}, http.StatusOK, nil
	}
	return map[string]any{
		"revision": map[string]any{"id": revision.id, "status": "ready", "digest": result.Digest},
		"warnings": visualContextProblems(result.Warnings),
	}, http.StatusOK, nil
}

// refuseVisualContextBundle deletes the refused upload and records why on the pending
// revision, so the Screenshots library can show the failure next to the capture's last
// working revision.
func (api *editorCatAPI) refuseVisualContextBundle(r *http.Request, revision visualContextBundleRevision, problems []previewbundle.Problem) (any, int, error) {
	api.deleteVisualContextObject(r, revision.location, revision.key)
	if err := api.recordVisualContextProblems(r, revision.id, problems); err != nil {
		return nil, 0, err
	}
	return visualContextBundleInvalid(problems), http.StatusUnprocessableEntity, nil
}

func (api *editorCatAPI) recordVisualContextProblems(r *http.Request, revisionID string, problems []previewbundle.Problem) error {
	recorded, err := json.Marshal(visualContextProblems(problems))
	if err != nil {
		return err
	}
	_, err = api.pool.Exec(r.Context(), `
        update project_visual_context_asset_revisions
        set validation_problems = $2, updated_at = now()
        where id = $1 and status = 'upload_pending'`, revisionID, recorded)
	return err
}

// visualContextThumbnailTypes maps a bundle screenshot's extension to its content type.
var visualContextThumbnailTypes = map[string]string{
	".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
	".gif": "image/gif", ".avif": "image/avif",
}

// storeVisualContextBundleThumbnail copies the bundle's fallback screenshot out of the
// archive, next to the upload, so the library can show it without opening the zip. It
// returns nil when the manifest names no screenshot.
func storeVisualContextBundleThumbnail(r *http.Request, store objectstore.Store, objectKey string, result *previewbundle.Result) (*string, error) {
	screenshot := result.Manifest.Screenshot
	data, ok := result.Files[screenshot]
	if screenshot == "" || !ok {
		return nil, nil
	}
	ext := strings.ToLower(path.Ext(screenshot))
	contentType, ok := visualContextThumbnailTypes[ext]
	if !ok {
		return nil, nil
	}
	key := visualContextSiblingKey(objectKey, visualContextThumbnailObjectName+ext)
	if _, err := store.Put(r.Context(), objectstore.PutInput{
		Key: key, Body: bytes.NewReader(data), Size: int64(len(data)), ContentType: contentType,
	}); err != nil {
		return nil, err
	}
	return &key, nil
}

func visualContextBundleInvalid(problems []previewbundle.Problem) map[string]any {
	return map[string]any{
		"error":   "visual_context_bundle_invalid",
		"message": "The preview bundle is not valid. Fix the listed problems and upload it again.",
		"details": map[string]any{"problems": visualContextProblems(problems)},
	}
}

func visualContextProblems(problems []previewbundle.Problem) []previewbundle.Problem {
	if problems == nil {
		return []previewbundle.Problem{}
	}
	return problems
}

// readVisualContextObject reads at most limit+1 bytes, so an oversized upload shows by its
// size without being read whole.
func readVisualContextObject(r *http.Request, store objectstore.Store, key string, limit int64) ([]byte, error) {
	body, _, err := store.Get(r.Context(), key)
	if err != nil {
		return nil, err
	}
	defer func() { _ = body.Close() }()
	return io.ReadAll(io.LimitReader(body, limit+1))
}

// checkVisualContextBundleFits checks the bundle shows the capture it was registered for
// and maps every node the revision's occurrences name to the same string. Occurrences
// that carry a person's choice are checked against the node key the choice was made for.
func (api *editorCatAPI) checkVisualContextBundleFits(r *http.Request, revision visualContextBundleRevision, manifest previewbundle.Manifest) ([]previewbundle.Problem, error) {
	var problems []previewbundle.Problem
	mismatch := func(field, got, want string) {
		problems = append(problems, previewbundle.Problem{
			Code: visualContextBundleCaptureMismatch, Path: previewbundle.ManifestPath,
			Message: fmt.Sprintf("%s is %q but the revision was registered for %q", field, got, want),
		})
	}
	if manifest.Source.ScreenID != revision.screenID {
		mismatch("source.screenId", manifest.Source.ScreenID, revision.screenID)
	}
	if manifest.Source.Variant != revision.variant {
		mismatch("source.variant", manifest.Source.Variant, revision.variant)
	}
	if manifest.Locale != revision.locale {
		mismatch("locale", manifest.Locale, revision.locale)
	}
	if manifest.Viewport.Width != revision.width || manifest.Viewport.Height != revision.height {
		mismatch("viewport",
			fmt.Sprintf("%dx%d", manifest.Viewport.Width, manifest.Viewport.Height),
			fmt.Sprintf("%dx%d", revision.width, revision.height))
	}

	nodes := make(map[string]previewbundle.Node, len(manifest.Nodes))
	for _, node := range manifest.Nodes {
		nodes[node.ID] = node
	}
	rows, err := api.pool.Query(r.Context(), `
        select o.node_id, k.key, f.source_path, o.chosen_for_key
        from project_visual_context_occurrences o
        join project_translation_keys k on k.id = o.translation_key_id
        left join repository_source_files f on f.id = k.repository_source_file_id
        where o.revision_id = $1
        order by o.position`, revision.id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var nodeID, key string
		var sourcePath, chosenFor *string
		if err := rows.Scan(&nodeID, &key, &sourcePath, &chosenFor); err != nil {
			return nil, err
		}
		node, ok := nodes[nodeID]
		switch {
		case !ok:
			problems = append(problems, previewbundle.Problem{
				Code: visualContextBundleNodeUnmapped, Path: previewbundle.ManifestPath,
				Message: fmt.Sprintf("the revision binds %q to node %q, which the manifest does not map", key, nodeID),
			})
		// A person's choice, carried from the previous revision, can name a string with
		// another key, such as for a node whose own key is not on the branch. The node must
		// still show the key the choice was made for.
		case chosenFor != nil && node.Key != *chosenFor:
			problems = append(problems, previewbundle.Problem{
				Code: visualContextBundleKeyMismatch, Path: previewbundle.ManifestPath,
				Message: fmt.Sprintf("node %q shows %q in the manifest but the revision was registered for %q", nodeID, node.Key, *chosenFor),
			})
		case chosenFor == nil && node.Key != key:
			problems = append(problems, previewbundle.Problem{
				Code: visualContextBundleKeyMismatch, Path: previewbundle.ManifestPath,
				Message: fmt.Sprintf("node %q shows %q in the manifest but the revision binds it to %q", nodeID, node.Key, key),
			})
		// A node that names its file must be bound to the string in that file, unless a
		// person chose another one.
		case chosenFor == nil && node.SourcePath != "" && (sourcePath == nil || *sourcePath != node.SourcePath):
			bound := ""
			if sourcePath != nil {
				bound = *sourcePath
			}
			problems = append(problems, previewbundle.Problem{
				Code: visualContextBundleFileMismatch, Path: previewbundle.ManifestPath,
				Message: fmt.Sprintf("node %q names %q in the manifest but the revision binds it to %q in %q", nodeID, node.SourcePath, key, bound),
			})
		}
	}
	return problems, rows.Err()
}

type editorCatVisualContextDigestCheckBody struct {
	Captures []editorCatVisualContextDigestCheckInput `json:"captures"`
}

type editorCatVisualContextDigestCheckInput struct {
	SourceInstance string                         `json:"sourceInstance"`
	ScreenID       string                         `json:"screenId"`
	Locale         string                         `json:"locale"`
	Viewport       editorCatVisualContextViewport `json:"viewport"`
	Variant        *string                        `json:"variant"`
	Digest         string                         `json:"digest"`
}

type editorCatVisualContextDigestCheckResult struct {
	Index      int     `json:"index"`
	Status     string  `json:"status"`
	CaptureID  *string `json:"captureId"`
	RevisionID *string `json:"revisionId"`
	Revision   *int    `json:"revision"`
}

// checkVisualContextDigests tells a client which captures it needs to upload. For each
// capture identity on the branch it compares the digest the client computed with the
// latest ready revision's: `unchanged` needs no upload, `changed` and `new` do.
func (api *editorCatAPI) checkVisualContextDigests(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	if !actor.canEdit() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	var body editorCatVisualContextDigestCheckBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	if len(body.Captures) == 0 || len(body.Captures) > visualContextBundleMaxDigestChecks {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Send 1 to 500 captures")
	}
	n := len(body.Captures)
	instances, screens, locales, variants := make([]string, n), make([]string, n), make([]string, n), make([]string, n)
	widths, heights := make([]int32, n), make([]int32, n)
	for i := range body.Captures {
		capture := &body.Captures[i]
		if err := normalizeVisualContextDigestCheck(capture); err != nil {
			return nil, 0, err
		}
		instances[i], screens[i], locales[i], variants[i] = capture.SourceInstance, capture.ScreenID, capture.Locale, *capture.Variant
		widths[i], heights[i] = int32(capture.Viewport.Width), int32(capture.Viewport.Height)
	}
	branch, err := api.resolveVisualContextBranch(r, actor, project)
	if err != nil {
		return nil, 0, err
	}
	rows, err := api.pool.Query(r.Context(), `
        select w.idx::int - 1, c.id::text, v.id::text, v.revision, v.content_digest
        from unnest($4::text[], $5::text[], $6::text[], $7::int[], $8::int[], $9::text[])
            with ordinality as w(source_instance, screen_id, locale, width, height, variant, idx)
        left join project_visual_context_captures c
            on c.organization_id = $1 and c.project_id = $2 and c.branch_id is not distinct from $3::uuid
           and c.source_instance = w.source_instance and c.screen_id = w.screen_id
           and c.locale = w.locale and c.viewport_width = w.width and c.viewport_height = w.height
           and c.variant = w.variant
        left join lateral (
            select r.id, r.revision, r.content_digest
            from project_visual_context_asset_revisions r
            where r.capture_id = c.id and r.status = 'ready'
            order by r.revision desc
            limit 1
        ) v on true
        order by w.idx`,
		actor.organizationID, project.ID, branch.id, instances, screens, locales, widths, heights, variants,
	)
	if err != nil {
		return nil, 0, err
	}
	results, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (editorCatVisualContextDigestCheckResult, error) {
		var result editorCatVisualContextDigestCheckResult
		var digest *string
		if err := row.Scan(&result.Index, &result.CaptureID, &result.RevisionID, &result.Revision, &digest); err != nil {
			return result, err
		}
		switch {
		case result.RevisionID == nil:
			result.Status = visualContextDigestNew
		case digest != nil && *digest == body.Captures[result.Index].Digest:
			result.Status = visualContextDigestUnchanged
		default:
			result.Status = visualContextDigestChanged
		}
		return result, nil
	})
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"captures": results}, http.StatusOK, nil
}

func normalizeVisualContextDigestCheck(capture *editorCatVisualContextDigestCheckInput) error {
	invalid := func(message string) error {
		return editorCatFailure(400, "invalid_project_payload", message)
	}
	capture.SourceInstance = trimEditorCat(capture.SourceInstance)
	capture.ScreenID = trimEditorCat(capture.ScreenID)
	capture.Locale = trimEditorCat(capture.Locale)
	if capture.SourceInstance == "" || len(capture.SourceInstance) > visualContextAssetMaxIDLen ||
		capture.ScreenID == "" || len(capture.ScreenID) > visualContextAssetMaxIDLen {
		return invalid("A capture needs a sourceInstance and screenId of at most 512 bytes")
	}
	if capture.Locale == "" || len(capture.Locale) > visualContextAssetMaxLocaleLen {
		return invalid("A capture needs a locale")
	}
	if capture.Viewport.Width < 1 || capture.Viewport.Width > visualContextAssetMaxViewport ||
		capture.Viewport.Height < 1 || capture.Viewport.Height > visualContextAssetMaxViewport {
		return invalid("Viewport width and height must be between 1 and 10000")
	}
	variant := previewbundle.DefaultVariant
	if capture.Variant != nil {
		if trimmed := trimEditorCat(*capture.Variant); trimmed != "" {
			variant = trimmed
		}
	}
	if len(variant) > visualContextAssetMaxIDLen {
		return invalid("Variant must be at most 512 bytes")
	}
	capture.Variant = &variant
	capture.Digest = strings.ToLower(trimEditorCat(capture.Digest))
	if !previewbundle.IsDigest(capture.Digest) {
		return invalid(`Each capture needs a digest of the form "sha256:<64 hex digits>"`)
	}
	return nil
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
	err = api.pool.QueryRow(r.Context(), `
        select id::text, capture_id::text, revision, content_digest, preview_manifest, object_location, preview_object_key
        from project_visual_context_asset_revisions
        where id = $1 and organization_id = $2 and project_id = $3
          and media_type = 'html' and status = 'ready' and preview_object_key is not null`,
		revisionID, actor.organizationID, project.ID,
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
