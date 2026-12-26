package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/visualcapture"
	"github.com/jackc/pgx/v5"
)

// Visual context assets are versioned captures of a screen: an image, a portable HTML
// bundle or a video. A capture is identified by project, branch, source instance, screen
// ID, locale, viewport and variant; each new content is a new immutable revision. Strings
// are bound to a revision through occurrences. Screenshots and their bindings are a
// separate, older model and keep working unchanged.

// The capture model and its writes live in internal/visualcapture, which public-api uses too.
type (
	editorCatVisualContextViewport        = visualcapture.Viewport
	editorCatVisualContextAssetBody       = visualcapture.Asset
	editorCatVisualContextOccurrenceInput = visualcapture.Occurrence
	editorCatVisualContextRevisionBody    = visualcapture.RevisionInput
	editorCatVisualContextCapture         = visualcapture.Capture
)

const (
	visualContextMediaImage = visualcapture.MediaImage
	visualContextMediaHTML  = visualcapture.MediaHTML
	visualContextMediaVideo = visualcapture.MediaVideo
)

func (api *editorCatAPI) visualCaptures() visualcapture.Store {
	return visualcapture.Store{Pool: api.Pool, Objects: api.objects}
}

func visualCaptureScope(actor editorCatActor, project editorCatProject, branch visualContextBranch) visualcapture.Scope {
	return visualcapture.Scope{
		OrganizationID: actor.OrganizationID, ProjectID: project.ID, UserID: actor.UserID,
		BranchID: branch.id, Branch: branch.name,
	}
}

// visualCaptureFailure turns a refusal of internal/visualcapture into the editor's own error.
func visualCaptureFailure(err error) error {
	var refusal *visualcapture.Error
	if errors.As(err, &refusal) {
		return editorCatFailure(refusal.Status, refusal.Code, refusal.Message)
	}
	return err
}

type editorCatVisualContextOccurrence struct {
	Kind    string                        `json:"kind"`
	Region  *editorCatVisualContextMarker `json:"region,omitempty"`
	NodeID  *string                       `json:"nodeId,omitempty"`
	StartMs *int                          `json:"startMs,omitempty"`
	EndMs   *int                          `json:"endMs,omitempty"`
}

// editorCatVisualContextAsset is one capture's latest ready revision, with where the
// requested string appears in it.
type editorCatVisualContextAsset struct {
	CaptureID        string                         `json:"captureId"`
	RevisionID       string                         `json:"revisionId"`
	Revision         int                            `json:"revision"`
	MediaType        string                         `json:"mediaType"`
	Source           string                         `json:"source"`
	ScreenID         string                         `json:"screenId"`
	Title            *string                        `json:"title"`
	Locale           string                         `json:"locale"`
	Viewport         editorCatVisualContextViewport `json:"viewport"`
	Variant          string                         `json:"variant"`
	ImageURL         *string                        `json:"imageUrl"`
	FallbackImageURL *string                        `json:"fallbackImageUrl"`
	DurationMs       *int                           `json:"durationMs"`
	// CaptionSourcePath is set on a video whose captions are the string's file. The string
	// then plays as an editable caption, which is separate from Occurrences: those are text
	// recorded in the asset, and can be empty here.
	CaptionSourcePath *string                            `json:"captionSourcePath,omitempty"`
	Occurrences       []editorCatVisualContextOccurrence `json:"occurrences"`
}

// registerVisualContextRevision records a capture revision with its string occurrences and
// returns a signed upload for the bytes. Sending the same content again for the same
// capture returns the existing revision, so retries are safe. Occurrences whose key cannot
// be bound are reported in `unresolved`; the others are stored.
func (api *editorCatAPI) registerVisualContextRevision(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	if !actor.CanEdit() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if api.objects.ObjectStorage() == nil {
		return nil, 0, editorCatFailure(503, "object_storage_unavailable", "Visual context object storage is unavailable")
	}
	var body editorCatVisualContextRevisionBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	objectName, err := visualcapture.NormalizeRevision(&body)
	if err != nil {
		return nil, 0, visualCaptureFailure(err)
	}
	branch, err := api.resolveVisualContextBranch(r, actor, project)
	if err != nil {
		return nil, 0, err
	}
	if body.FallbackScreenshotID != nil {
		if err := api.requireVisualContextFallback(r, actor, project, branch, *body.FallbackScreenshotID); err != nil {
			return nil, 0, err
		}
	}
	objects := api.objects.ObjectStorage()
	if _, err := objects.Presigner(objects.DefaultLocationID()); err != nil {
		return nil, 0, editorCatFailure(503, "object_storage_signing_unavailable", "Visual context object storage signing is unavailable")
	}
	stored, err := api.visualCaptures().RecordRevision(r.Context(), visualCaptureScope(actor, project, branch), objectName, body)
	if err != nil {
		return nil, 0, visualCaptureFailure(err)
	}

	response := map[string]any{
		"capture":    stored.Capture,
		"revision":   stored.Revision,
		"unresolved": stored.Unresolved,
	}
	if stored.Revision.Status == "upload_pending" {
		signer, err := objects.Presigner(stored.Location)
		if err != nil {
			return nil, 0, editorCatFailure(503, "object_storage_signing_unavailable", "Visual context object storage signing is unavailable")
		}
		signed, signErr := signer.PresignUpload(r.Context(), objectstore.Upload{
			Key:           stored.ObjectKey,
			ContentType:   stored.Revision.ContentType,
			ContentLength: body.Asset.ByteSize,
			IfAbsent:      true,
		}, visualContextUploadTTL)
		if signErr != nil {
			return nil, 0, signErr
		}
		response["upload"] = map[string]any{
			"url":       signed.URL,
			"method":    signed.Method,
			"headers":   signed.Headers,
			"expiresAt": signed.ExpiresAt,
		}
	}
	if stored.Created {
		return response, http.StatusCreated, nil
	}
	return response, http.StatusOK, nil
}

// requireVisualContextFallback accepts a ready screenshot on the capture's branch, or on
// the default branch, which every branch can see.
func (api *editorCatAPI) requireVisualContextFallback(r *http.Request, actor editorCatActor, project editorCatProject, branch visualContextBranch, screenshotID string) error {
	id, err := parseEditorCatUUID(screenshotID)
	if err != nil {
		return editorCatFailure(404, "visual_context_screenshot_not_found", "Visual context screenshot not found")
	}
	var ok bool
	err = api.Pool.QueryRow(r.Context(), `
        select exists (
            select 1 from project_visual_context_screenshots
            where id = $1 and organization_id = $2 and project_id = $3 and status = 'ready'
              and (branch_id is null or branch_id = $4::uuid)
        )`, id, actor.OrganizationID, project.ID, branch.id,
	).Scan(&ok)
	if err != nil {
		return err
	}
	if !ok {
		return editorCatFailure(404, "visual_context_screenshot_not_found", "Visual context screenshot not found")
	}
	return nil
}

// finalizeVisualContextRevision checks the uploaded bytes against the registered size and
// SHA-256 and marks the revision ready. Bytes that do not match are deleted, so the client
// can upload again with a fresh URL from the register call. HTML bundles are also
// validated and sanitized (finalizeVisualContextBundle), and videos are checked for a format
// browsers play (finalizeVisualContextVideo).
func (api *editorCatAPI) finalizeVisualContextRevision(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	if !actor.CanEdit() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if api.objects == nil {
		return nil, 0, editorCatFailure(503, "object_storage_unavailable", "Visual context object storage is unavailable")
	}
	revisionID, err := parseEditorCatUUID(r.PathValue("revisionId"))
	if err != nil {
		return nil, 0, err
	}
	var location, key, sha, status, mediaType string
	var byteSize int64
	var durationMs *int
	bundle := visualcapture.BundleRevision{ID: revisionID}
	err = api.Pool.QueryRow(r.Context(), `
        select v.object_location, v.object_key, v.content_sha256, v.byte_size, v.status, v.media_type, v.duration_ms,
               c.screen_id, c.locale, c.variant, c.viewport_width, c.viewport_height
        from project_visual_context_asset_revisions v
        join project_visual_context_captures c on c.id = v.capture_id
        where v.id = $1 and v.organization_id = $2 and v.project_id = $3`,
		revisionID, actor.OrganizationID, project.ID,
	).Scan(&location, &key, &sha, &byteSize, &status, &mediaType, &durationMs,
		&bundle.ScreenID, &bundle.Locale, &bundle.Variant, &bundle.Viewport.Width, &bundle.Viewport.Height)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, editorCatFailure(404, "visual_context_revision_not_found", "Visual context revision not found")
	}
	if err != nil {
		return nil, 0, err
	}
	if status == "ready" {
		return map[string]any{"revision": map[string]any{"id": revisionID, "status": status}}, http.StatusOK, nil
	}
	store, err := api.objects.Resolve(location)
	if err != nil {
		return nil, 0, editorCatFailure(503, "object_storage_unavailable", "Visual context object storage is unavailable")
	}
	if mediaType == visualContextMediaHTML {
		bundle.Location, bundle.Key, bundle.SHA256, bundle.ByteSize = location, key, sha, byteSize
		return api.finalizeVisualContextBundle(r.Context(), store, bundle)
	}
	if mediaType == visualContextMediaVideo && durationMs != nil {
		return api.finalizeVisualContextVideo(r, store, visualContextVideoRevision{
			id: revisionID, location: location, key: key, sha: sha, byteSize: byteSize, durationMs: *durationMs,
		})
	}
	digest, size, err := hashVisualContextObject(r, store, key, byteSize)
	if errors.Is(err, objectstore.ErrNotFound) {
		return nil, 0, editorCatFailure(409, "visual_context_upload_missing", "The asset upload has not completed")
	}
	if err != nil {
		return nil, 0, err
	}
	if size != byteSize || digest != sha {
		api.deleteVisualContextObject(r, location, key)
		return nil, 0, editorCatFailure(422, "visual_context_asset_content_mismatch", "The uploaded asset does not match its registered size and SHA-256")
	}
	if _, err = api.Pool.Exec(r.Context(), `
        update project_visual_context_asset_revisions
        set status = 'ready', updated_at = now()
        where id = $1 and status = 'upload_pending'`, revisionID); err != nil {
		return nil, 0, err
	}
	return map[string]any{"revision": map[string]any{"id": revisionID, "status": "ready"}}, http.StatusOK, nil
}

// hashVisualContextObject reads at most limit+1 bytes, so an oversized upload is reported
// by its size without reading all of it.
func hashVisualContextObject(r *http.Request, store objectstore.Store, key string, limit int64) (string, int64, error) {
	body, _, err := store.Get(r.Context(), key)
	if err != nil {
		return "", 0, err
	}
	defer func() { _ = body.Close() }()
	hash := sha256.New()
	size, err := io.Copy(hash, io.LimitReader(body, limit+1))
	if err != nil {
		return "", 0, err
	}
	return hex.EncodeToString(hash.Sum(nil)), size, nil
}

// deleteVisualContextCapture removes a capture with every revision, its occurrences and
// stored bytes, sanitized previews, thumbnails and scanned video frames included. Fallback screenshots stay in the library.
func (api *editorCatAPI) deleteVisualContextCapture(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	if !actor.CanEdit() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	captureID, err := parseEditorCatUUID(r.PathValue("captureId"))
	if err != nil {
		return nil, 0, err
	}
	tx, err := api.Pool.Begin(r.Context())
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scanFrames, err := nativeproject.DeleteCaptureScans(r.Context(), tx, actor.OrganizationID, project.ID, captureID)
	if err != nil {
		return nil, 0, err
	}
	rows, err := tx.Query(r.Context(), `
        delete from project_visual_context_asset_revisions
        where capture_id = $1 and organization_id = $2 and project_id = $3
        returning object_location, object_key, preview_object_key, thumbnail_object_key`, captureID, actor.OrganizationID, project.ID)
	if err != nil {
		return nil, 0, err
	}
	type storedObject struct {
		location, key            string
		previewKey, thumbnailKey *string
	}
	removed, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (storedObject, error) {
		var object storedObject
		err := row.Scan(&object.location, &object.key, &object.previewKey, &object.thumbnailKey)
		return object, err
	})
	if err != nil {
		return nil, 0, err
	}
	tag, err := tx.Exec(r.Context(), `
        delete from project_visual_context_captures
        where id = $1 and organization_id = $2 and project_id = $3`, captureID, actor.OrganizationID, project.ID)
	if err != nil {
		return nil, 0, err
	}
	if tag.RowsAffected() == 0 {
		return nil, 0, editorCatFailure(404, "visual_context_capture_not_found", "Visual context capture not found")
	}
	if err = tx.Commit(r.Context()); err != nil {
		return nil, 0, err
	}
	for _, frames := range scanFrames {
		api.deleteVisualContextObject(r, frames.Location, frames.Key)
	}
	for _, object := range removed {
		api.deleteVisualContextObject(r, object.location, object.key)
		for _, extra := range []*string{object.previewKey, object.thumbnailKey} {
			if extra != nil {
				api.deleteVisualContextObject(r, object.location, *extra)
			}
		}
	}
	return nil, http.StatusNoContent, nil
}

// listVisualContextAssets returns, for each capture that shows the string, its latest ready
// revision and the string's occurrences in it. As with screenshots, a string on a version
// branch also gets the default branch's captures of the same string, after its own. A video
// whose captions are the string's file is listed too, with or without occurrences. A video's
// fallback image is its linked screenshot, else its poster.
func (api *editorCatAPI) listVisualContextAssets(r *http.Request, actor editorCatActor, project editorCatProject, keyID string) ([]editorCatVisualContextAsset, error) {
	rows, err := api.Pool.Query(r.Context(), `
        with main_key as (
            select mk.id
            from project_translation_keys k
            left join repository_source_files f on f.id = k.repository_source_file_id
            join project_translation_keys mk on mk.project_id = k.project_id and mk.key = k.key
                and mk.branch_name = `+visualContextDefaultBranchSQL+`
            left join repository_source_files mf on mf.id = mk.repository_source_file_id
            where k.id = $3 and k.organization_id = $1 and k.project_id = $2
                and mk.id <> k.id and f.source_path is not distinct from mf.source_path
        ),
        latest as (
            select distinct on (v.capture_id) v.*
            from project_visual_context_asset_revisions v
            where v.organization_id = $1 and v.project_id = $2 and v.status = 'ready'
            order by v.capture_id, v.revision desc
        ),
        hits as materialized (
            select o.*
            from project_visual_context_occurrences o
            where o.translation_key_id = $3 or o.translation_key_id in (select id from main_key)
        ),
        string_file as (
            select f.id, f.source_path
            from project_translation_keys k
            join repository_source_files f on f.id = k.repository_source_file_id
            where k.id = $3 and k.organization_id = $1 and k.project_id = $2
        )
        select c.id::text, v.id::text, v.revision, v.media_type, c.source, c.screen_id, c.title,
               c.locale, c.viewport_width, c.viewport_height, c.variant, v.duration_ms,
               v.object_location, v.object_key, coalesce(s.object_location, v.object_location),
               coalesce(s.object_key, case when v.media_type = 'video' then v.thumbnail_object_key end),
               o.kind, o.region_left, o.region_top, o.region_width, o.region_height,
               o.node_id, o.start_ms, o.end_ms, coalesce(o.translation_key_id = $3, true), cf.source_path
        from latest v
        join project_visual_context_captures c on c.id = v.capture_id
        left join hits o on o.revision_id = v.id and (o.translation_key_id = $3 or c.branch_id is null)
        left join repository_source_files cf on cf.id = c.caption_source_file_id and v.media_type = 'video'
            and exists (
                select 1 from string_file sf
                where sf.id = cf.id or (c.branch_id is null and sf.source_path = cf.source_path)
            )
        left join project_visual_context_screenshots s on s.id = v.fallback_screenshot_id and s.status = 'ready'
        where o.id is not null or cf.id is not null
        order by (c.branch_id is null), c.screen_id, c.locale, c.viewport_width, c.viewport_height,
                 c.variant, c.id, (o.translation_key_id = $3) desc, o.position`,
		actor.OrganizationID, project.ID, keyID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	type pendingAsset struct {
		asset                         editorCatVisualContextAsset
		location, key                 string
		fallbackLocation, fallbackKey *string
		ownKey                        bool
	}
	pending := []*pendingAsset{}
	byCapture := map[string]*pendingAsset{}
	for rows.Next() {
		var asset editorCatVisualContextAsset
		var location, key string
		var fallbackLocation, fallbackKey *string
		var occurrence editorCatVisualContextOccurrence
		var kind *string
		var left, top, width, height *float64
		var own bool
		if err := rows.Scan(&asset.CaptureID, &asset.RevisionID, &asset.Revision, &asset.MediaType, &asset.Source,
			&asset.ScreenID, &asset.Title, &asset.Locale, &asset.Viewport.Width, &asset.Viewport.Height,
			&asset.Variant, &asset.DurationMs, &location, &key, &fallbackLocation, &fallbackKey,
			&kind, &left, &top, &width, &height, &occurrence.NodeID, &occurrence.StartMs, &occurrence.EndMs, &own,
			&asset.CaptionSourcePath,
		); err != nil {
			return nil, err
		}
		occurrence.Region = visualContextMarkerFromColumns(left, top, width, height)
		entry, ok := byCapture[asset.CaptureID]
		if !ok {
			asset.Occurrences = []editorCatVisualContextOccurrence{}
			entry = &pendingAsset{asset: asset, location: location, key: key, fallbackLocation: fallbackLocation, fallbackKey: fallbackKey}
			byCapture[asset.CaptureID] = entry
			pending = append(pending, entry)
		}
		if kind == nil {
			continue
		}
		occurrence.Kind = *kind
		// A default-branch capture that shows both the string and its main twin lists only
		// the string's own occurrences, which sort first.
		if len(entry.asset.Occurrences) == 0 {
			entry.ownKey = own
		}
		if own == entry.ownKey {
			entry.asset.Occurrences = append(entry.asset.Occurrences, occurrence)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	assets := make([]editorCatVisualContextAsset, 0, len(pending))
	for _, entry := range pending {
		if entry.asset.MediaType == visualContextMediaImage {
			url, signErr := api.signVisualContextDownload(r, entry.location, entry.key)
			if signErr != nil {
				return nil, signErr
			}
			entry.asset.ImageURL = &url
		}
		if entry.fallbackLocation != nil && entry.fallbackKey != nil {
			url, signErr := api.signVisualContextDownload(r, *entry.fallbackLocation, *entry.fallbackKey)
			if signErr != nil {
				return nil, signErr
			}
			entry.asset.FallbackImageURL = &url
		}
		assets = append(assets, entry.asset)
	}
	return assets, nil
}
