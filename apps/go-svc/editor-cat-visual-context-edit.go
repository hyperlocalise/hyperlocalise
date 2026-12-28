package main

import (
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/jackc/pgx/v5"
)

// Screenshot edit mode: one screenshot with all of its bindings, marker edits, accepting
// automatic matches, and replacing the image while keeping its bindings.

type editorCatVisualContextDetailBinding struct {
	ID               string                        `json:"id"`
	ExternalStringID string                        `json:"externalStringId"`
	Key              string                        `json:"key"`
	SourceText       string                        `json:"sourceText"`
	SourcePath       *string                       `json:"sourcePath"`
	Marker           *editorCatVisualContextMarker `json:"marker"`
	Source           string                        `json:"source"`
	MissingFromImage bool                          `json:"missingFromImage"`
}

type editorCatVisualContextDetailScreenshot struct {
	ID        string    `json:"id"`
	Name      *string   `json:"name"`
	Filename  string    `json:"filename"`
	ImageURL  string    `json:"imageUrl"`
	Width     *int      `json:"width"`
	Height    *int      `json:"height"`
	Source    string    `json:"source"`
	FigmaURL  *string   `json:"figmaUrl"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

type editorCatVisualContextMarkerBody struct {
	Marker *editorCatVisualContextMarker `json:"marker"`
}

type editorCatVisualContextReplaceBody struct {
	Filename    string `json:"filename"`
	ContentType string `json:"contentType"`
	ByteSize    int64  `json:"byteSize"`
	Width       *int   `json:"width"`
	Height      *int   `json:"height"`
}

type editorCatVisualContextReplaceFinalizeBody struct {
	Filename string `json:"filename"`
	Width    *int   `json:"width"`
	Height   *int   `json:"height"`
}

func (api *editorCatAPI) loadVisualContextScreenshotDetail(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	screenshotID, err := parseEditorCatUUID(r.PathValue("screenshotId"))
	if err != nil {
		return nil, 0, err
	}
	var shot editorCatVisualContextDetailScreenshot
	var location, key string
	var processID, processStatus *string
	err = api.Pool.QueryRow(r.Context(), `
        select s.id, s.name, s.filename, s.object_location, s.object_key, s.width, s.height,
               `+visualContextSourceSQL+`, s.figma_url, s.created_at, s.updated_at, p.id, p.status
        from project_visual_context_screenshots s
        left join lateral (
            select mp.id, mp.status from project_visual_context_match_processes mp
            where mp.screenshot_id = s.id and mp.status in ('queued', 'in_progress')
            order by mp.created_at desc
            limit 1
        ) p on true
        where s.id=$1 and s.organization_id=$2 and s.project_id=$3 and s.status='ready'`,
		screenshotID, actor.OrganizationID, project.ID,
	).Scan(&shot.ID, &shot.Name, &shot.Filename, &location, &key, &shot.Width, &shot.Height,
		&shot.Source, &shot.FigmaURL, &shot.CreatedAt, &shot.UpdatedAt, &processID, &processStatus)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, editorCatFailure(404, "visual_context_screenshot_not_found", "Visual context screenshot not found")
	}
	if err != nil {
		return nil, 0, err
	}
	rows, err := api.Pool.Query(r.Context(), `
        select b.id, b.translation_key_id, k.key, k.source_text, f.source_path,
               b.marker_left, b.marker_top, b.marker_width, b.marker_height,
               b.source, b.missing_from_image
        from project_visual_context_bindings b
        join project_translation_keys k on k.id = b.translation_key_id
        left join repository_source_files f on f.id = k.repository_source_file_id
        where b.screenshot_id=$1 and b.organization_id=$2 and b.project_id=$3
        order by b.created_at, b.id`,
		screenshotID, actor.OrganizationID, project.ID,
	)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	bindings := make([]editorCatVisualContextDetailBinding, 0)
	for rows.Next() {
		var binding editorCatVisualContextDetailBinding
		var left, top, width, height *float64
		if err := rows.Scan(&binding.ID, &binding.ExternalStringID, &binding.Key, &binding.SourceText, &binding.SourcePath,
			&left, &top, &width, &height, &binding.Source, &binding.MissingFromImage); err != nil {
			return nil, 0, err
		}
		binding.Marker = visualContextMarkerFromColumns(left, top, width, height)
		bindings = append(bindings, binding)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	shot.ImageURL, err = api.signVisualContextDownload(r, location, key)
	if err != nil {
		return nil, 0, err
	}
	var active *editorCatVisualContextLibraryProcess
	if processID != nil && processStatus != nil {
		active = &editorCatVisualContextLibraryProcess{ID: *processID, Status: *processStatus}
	}
	return map[string]any{
		"screenshot":         shot,
		"bindings":           bindings,
		"activeMatchProcess": active,
		"canManage":          actor.CanEdit(),
	}, http.StatusOK, nil
}

// updateVisualContextBinding moves or resizes a binding's marker. A person placed the box,
// so the binding becomes manual: a later automatic match cannot move it back.
func (api *editorCatAPI) updateVisualContextBinding(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	screenshotID, bindingID, keyID, err := api.requireEditableVisualContextBinding(r, actor, project)
	if err != nil {
		return nil, 0, err
	}
	var body editorCatVisualContextMarkerBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	if body.Marker == nil {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Screenshot marker is required")
	}
	if err := validateVisualContextMarker(body.Marker); err != nil {
		return nil, 0, err
	}
	tag, err := api.Pool.Exec(r.Context(), `
        update project_visual_context_bindings
        set marker_left=$5, marker_top=$6, marker_width=$7, marker_height=$8,
            source='manual', match_process_id=null, missing_from_image=false, updated_at=now()
        where id=$1 and screenshot_id=$2 and organization_id=$3 and project_id=$4`,
		bindingID, screenshotID, actor.OrganizationID, project.ID,
		body.Marker.Left, body.Marker.Top, body.Marker.Width, body.Marker.Height,
	)
	if err != nil {
		return nil, 0, err
	}
	if tag.RowsAffected() == 0 {
		return nil, 0, visualContextBindingNotFound()
	}
	return map[string]any{"binding": editorCatVisualContextBinding{
		ID:               bindingID,
		ScreenshotID:     screenshotID,
		ExternalStringID: keyID,
		Marker:           body.Marker,
		Source:           "manual",
	}}, http.StatusOK, nil
}

// acceptVisualContextBinding keeps an automatic match by making it manual.
func (api *editorCatAPI) acceptVisualContextBinding(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	screenshotID, bindingID, keyID, err := api.requireEditableVisualContextBinding(r, actor, project)
	if err != nil {
		return nil, 0, err
	}
	var left, top, width, height *float64
	err = api.Pool.QueryRow(r.Context(), `
        update project_visual_context_bindings
        set source='manual', match_process_id=null, updated_at=now()
        where id=$1 and screenshot_id=$2 and organization_id=$3 and project_id=$4
        returning marker_left, marker_top, marker_width, marker_height`,
		bindingID, screenshotID, actor.OrganizationID, project.ID,
	).Scan(&left, &top, &width, &height)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, visualContextBindingNotFound()
	}
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"binding": editorCatVisualContextBinding{
		ID:               bindingID,
		ScreenshotID:     screenshotID,
		ExternalStringID: keyID,
		Marker:           visualContextMarkerFromColumns(left, top, width, height),
		Source:           "manual",
	}}, http.StatusOK, nil
}

func (api *editorCatAPI) requireEditableVisualContextBinding(r *http.Request, actor editorCatActor, project editorCatProject) (string, string, string, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return "", "", "", err
	}
	if !actor.CanEdit() {
		return "", "", "", editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	screenshotID, err := parseEditorCatUUID(r.PathValue("screenshotId"))
	if err != nil {
		return "", "", "", err
	}
	bindingID, err := parseEditorCatUUID(r.PathValue("bindingId"))
	if err != nil {
		return "", "", "", err
	}
	var keyID string
	err = api.Pool.QueryRow(r.Context(), `
        select translation_key_id from project_visual_context_bindings
        where id=$1 and screenshot_id=$2 and organization_id=$3 and project_id=$4`,
		bindingID, screenshotID, actor.OrganizationID, project.ID,
	).Scan(&keyID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", "", visualContextBindingNotFound()
	}
	if err != nil {
		return "", "", "", err
	}
	if err := api.RejectProtectedKey(r.Context(), project.ID, keyID); err != nil {
		return "", "", "", err
	}
	return screenshotID, bindingID, keyID, nil
}

func visualContextBindingNotFound() error {
	return editorCatFailure(404, "visual_context_binding_not_found", "Visual context binding not found")
}

// visualContextReplacementKey names the object a replacement upload goes to. It sits
// beside the original so finalize can rebuild it from the ids alone.
func visualContextReplacementKey(organizationID, projectID, screenshotID, replacementID, filename string) string {
	return fmt.Sprintf("visual-context/%s/%s/%s/%s-%s", organizationID, projectID, screenshotID, replacementID, filename)
}

// createVisualContextReplacement signs an upload for a new version of a screenshot's
// image. Nothing changes until the upload is finalized.
func (api *editorCatAPI) createVisualContextReplacement(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	if !actor.CanEdit() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if api.objects == nil {
		return nil, 0, editorCatFailure(503, "object_storage_unavailable", "Visual context object storage is unavailable")
	}
	screenshotID, err := parseEditorCatUUID(r.PathValue("screenshotId"))
	if err != nil {
		return nil, 0, err
	}
	var body editorCatVisualContextReplaceBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	filename, contentType, err := normalizeVisualContextUpload(body.Filename, body.ContentType)
	if err != nil {
		return nil, 0, err
	}
	if body.ByteSize <= 0 || body.ByteSize > visualContextMaxBytes {
		return nil, 0, editorCatFailure(413, "visual_context_upload_too_large", "Screenshots must be between 1 byte and 10 MB")
	}
	if err := validateVisualContextDimensions(body.Width, body.Height); err != nil {
		return nil, 0, err
	}
	var location string
	err = api.Pool.QueryRow(r.Context(), `
        select object_location from project_visual_context_screenshots
        where id=$1 and organization_id=$2 and project_id=$3 and status='ready'`,
		screenshotID, actor.OrganizationID, project.ID,
	).Scan(&location)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, editorCatFailure(404, "visual_context_screenshot_not_found", "Visual context screenshot not found")
	}
	if err != nil {
		return nil, 0, err
	}
	signer, err := api.objects.Presigner(location)
	if err != nil {
		return nil, 0, editorCatFailure(503, "object_storage_signing_unavailable", "Visual context object storage signing is unavailable")
	}
	replacementID := uuid.NewString()
	signed, err := signer.PresignUpload(r.Context(), objectstore.Upload{
		Key:           visualContextReplacementKey(actor.OrganizationID, project.ID, screenshotID, replacementID, filename),
		ContentType:   contentType,
		ContentLength: body.ByteSize,
		IfAbsent:      true,
	}, visualContextUploadTTL)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{
		"replacement": map[string]any{"id": replacementID, "filename": filename},
		"upload": map[string]any{
			"url":       signed.URL,
			"method":    signed.Method,
			"headers":   signed.Headers,
			"expiresAt": signed.ExpiresAt,
		},
	}, http.StatusCreated, nil
}

// finalizeVisualContextReplacement swaps in the uploaded image and keeps every binding.
// A relocation match then moves each kept box to where its text now sits and flags the
// ones it cannot find, so nobody has to tag the screen again.
func (api *editorCatAPI) finalizeVisualContextReplacement(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	if !actor.CanEdit() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if api.objects == nil {
		return nil, 0, editorCatFailure(503, "object_storage_unavailable", "Visual context object storage is unavailable")
	}
	screenshotID, err := parseEditorCatUUID(r.PathValue("screenshotId"))
	if err != nil {
		return nil, 0, err
	}
	replacementID, err := parseEditorCatUUID(r.PathValue("replacementId"))
	if err != nil {
		return nil, 0, err
	}
	var body editorCatVisualContextReplaceFinalizeBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	filename, contentType, err := normalizeVisualContextUpload(body.Filename, "")
	if err != nil {
		return nil, 0, err
	}
	if err := validateVisualContextDimensions(body.Width, body.Height); err != nil {
		return nil, 0, err
	}
	var location, oldKey string
	var oldStoredFileID *string
	err = api.Pool.QueryRow(r.Context(), `
        select object_location, object_key, stored_file_id
        from project_visual_context_screenshots
        where id=$1 and organization_id=$2 and project_id=$3 and status='ready'`,
		screenshotID, actor.OrganizationID, project.ID,
	).Scan(&location, &oldKey, &oldStoredFileID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, editorCatFailure(404, "visual_context_screenshot_not_found", "Visual context screenshot not found")
	}
	if err != nil {
		return nil, 0, err
	}
	newKey := visualContextReplacementKey(actor.OrganizationID, project.ID, screenshotID, replacementID, filename)
	if newKey == oldKey {
		return nil, 0, editorCatFailure(409, "visual_context_replacement_already_applied", "This replacement is already the screenshot's image")
	}
	store, err := api.objects.Resolve(location)
	if err != nil {
		return nil, 0, editorCatFailure(503, "object_storage_unavailable", "Visual context object storage is unavailable")
	}
	info, err := store.Stat(r.Context(), newKey)
	if err != nil {
		if errors.Is(err, objectstore.ErrNotFound) {
			return nil, 0, editorCatFailure(409, "visual_context_upload_missing", "The screenshot upload has not completed")
		}
		return nil, 0, err
	}
	if info.Size <= 0 || info.Size > visualContextMaxBytes {
		api.deleteVisualContextObject(r, location, newKey)
		return nil, 0, editorCatFailure(413, "visual_context_upload_too_large", "The screenshot upload is empty or exceeds the 10 MB limit")
	}
	digest, err := hashVisualContextUpload(r, store, newKey, contentType)
	if errors.Is(err, errVisualContextInvalidImage) {
		api.deleteVisualContextObject(r, location, newKey)
		return nil, 0, editorCatFailure(415, "visual_context_upload_invalid_image", "The uploaded file is not a valid PNG, JPEG, or WebP image")
	}
	if err != nil {
		return nil, 0, err
	}
	process, err := api.swapVisualContextImage(r, actor, project, screenshotID, oldKey, oldStoredFileID, visualContextImageSwap{
		location: location, key: newKey, filename: filename, contentType: contentType,
		size: int(info.Size), digest: digest, width: body.Width, height: body.Height,
	})
	if err != nil {
		return nil, 0, api.discardVisualContextReplacement(r, actor, project, screenshotID, location, newKey, err)
	}
	api.deleteVisualContextObject(r, location, oldKey)
	if process != nil {
		api.enqueueVisualContextMatch(r, actor, project, process)
	}
	imageURL, err := api.signVisualContextDownload(r, location, newKey)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{
		"screenshot": map[string]any{
			"id":       screenshotID,
			"filename": filename,
			"imageUrl": imageURL,
			"width":    body.Width,
			"height":   body.Height,
		},
		"process": process,
	}, http.StatusOK, nil
}

// lockVisualContextScreenshot locks a screenshot's row until tx ends.
func lockVisualContextScreenshot(r *http.Request, tx pgx.Tx, actor editorCatActor, project editorCatProject, screenshotID string) error {
	var id string
	err := tx.QueryRow(r.Context(), `
        select id from project_visual_context_screenshots
        where id=$1 and organization_id=$2 and project_id=$3
        for update`,
		screenshotID, actor.OrganizationID, project.ID,
	).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return editorCatFailure(404, "visual_context_screenshot_not_found", "Visual context screenshot not found")
	}
	return err
}

// discardVisualContextReplacement handles a replacement finalize whose swap failed with cause.
// The upload is deleted only when the screenshot does not point at it: a retried finalize of
// the same replacement shares its key, and another call may already have committed it as the
// screenshot's image. In that case the replacement is reported as applied. The check and the
// delete hold the screenshot's row lock, which a finalize takes before it checks the upload, so
// a finalize still in flight either commits first or finds the upload gone. When the
// screenshot cannot be re-read, the upload is kept, because an orphaned object costs less than
// a screenshot without its image.
func (api *editorCatAPI) discardVisualContextReplacement(r *http.Request, actor editorCatActor, project editorCatProject, screenshotID, location, newKey string, cause error) error {
	applied := false
	err := pgx.BeginFunc(r.Context(), api.Pool, func(tx pgx.Tx) error {
		var currentKey string
		err := tx.QueryRow(r.Context(), `
            select object_key from project_visual_context_screenshots
            where id=$1 and organization_id=$2 and project_id=$3
            for update`,
			screenshotID, actor.OrganizationID, project.ID,
		).Scan(&currentKey)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if err == nil && currentKey == newKey {
			applied = true
			return nil
		}
		// The screenshot keeps another image, or is gone; nothing points at the upload.
		api.deleteVisualContextObject(r, location, newKey)
		return nil
	})
	if err != nil {
		slog.WarnContext(r.Context(), "visual_context_replacement_reload_failed", "error", err)
	}
	if applied {
		return editorCatFailure(409, "visual_context_replacement_already_applied", "This replacement is already the screenshot's image")
	}
	return cause
}

type visualContextImageSwap struct {
	location, key, filename, contentType, digest string
	size                                         int
	width, height                                *int
}

// swapVisualContextImage points the screenshot at the new object in one transaction and,
// when matching is configured, queues the relocation run with it.
func (api *editorCatAPI) swapVisualContextImage(r *http.Request, actor editorCatActor, project editorCatProject, screenshotID, oldKey string, oldStoredFileID *string, swap visualContextImageSwap) (*editorCatVisualContextMatchProcess, error) {
	tx, err := api.Pool.Begin(r.Context())
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	// Hold the screenshot row before checking the upload: a failed finalize of the same
	// replacement deletes it only while holding this lock (discardVisualContextReplacement), so
	// the upload is either gone now or kept until this transaction ends.
	if err := lockVisualContextScreenshot(r, tx, actor, project, screenshotID); err != nil {
		return nil, err
	}
	store, err := api.objects.Resolve(swap.location)
	if err != nil {
		return nil, editorCatFailure(503, "object_storage_unavailable", "Visual context object storage is unavailable")
	}
	if _, err := store.Stat(r.Context(), swap.key); err != nil {
		if errors.Is(err, objectstore.ErrNotFound) {
			return nil, editorCatFailure(409, "visual_context_upload_missing", "The screenshot upload has not completed")
		}
		return nil, err
	}
	storedFileID := "file_" + uuid.NewString()
	_, err = tx.Exec(r.Context(), `
        insert into stored_files (
            id, organization_id, project_id, created_by_user_id, role, source_kind,
            storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256
        ) values ($1,$2,$3,$4,'reference','editor_upload',$5,$6,$7,$8,$9,$10,$11)`,
		storedFileID, actor.OrganizationID, project.ID, actor.UserID,
		swap.location, swap.key, fmt.Sprintf("object://%s/%s", swap.location, swap.key),
		swap.filename, swap.contentType, swap.size, swap.digest,
	)
	if err != nil {
		return nil, err
	}
	tag, err := tx.Exec(r.Context(), `
        update project_visual_context_screenshots
        set stored_file_id=$5, object_key=$6, filename=$7, content_type=$8,
            width=$9, height=$10, updated_at=now()
        where id=$1 and organization_id=$2 and project_id=$3 and status='ready' and object_key=$4`,
		screenshotID, actor.OrganizationID, project.ID, oldKey,
		storedFileID, swap.key, swap.filename, swap.contentType, swap.width, swap.height,
	)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, editorCatFailure(409, "visual_context_screenshot_changed", "The screenshot changed while the new image was uploading")
	}
	if oldStoredFileID != nil && trimEditorCat(*oldStoredFileID) != "" {
		if _, err = tx.Exec(r.Context(), `
            delete from stored_files where id=$1 and organization_id=$2 and project_id=$3`,
			*oldStoredFileID, actor.OrganizationID, project.ID,
		); err != nil {
			return nil, err
		}
	}
	var process *editorCatVisualContextMatchProcess
	disabledBy, err := aipolicy.Read(r.Context(), tx, actor.OrganizationID, project.ID)
	if err != nil {
		return nil, err
	}
	// With AI switched off the markers stay where they were, for people to move.
	if api.matchPublisher != nil && disabledBy == aipolicy.On {
		process, err = insertVisualContextMatchProcess(r, tx, actor, project, screenshotID, resolvedVisualContextMatch{relocate: true})
		if err != nil {
			return nil, err
		}
	}
	if err = tx.Commit(r.Context()); err != nil {
		return nil, err
	}
	return process, nil
}
