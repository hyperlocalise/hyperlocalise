package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"sort"
	"strings"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/jackc/pgx/v5"
)

// Visual context assets are versioned captures of a screen: an image, a portable HTML
// bundle or a video. A capture is identified by project, branch, source instance, screen
// ID, locale, viewport and variant; each new content is a new immutable revision. Strings
// are bound to a revision through occurrences. Screenshots and their bindings are a
// separate, older model and keep working unchanged.

const (
	visualContextAssetMaxImageBytes  = visualContextMaxBytes
	visualContextAssetMaxHTMLBytes   = 25 * 1024 * 1024
	visualContextAssetMaxVideoBytes  = 200 * 1024 * 1024
	visualContextAssetMaxOccurrences = 5000
	visualContextAssetMaxIDLen       = 512
	visualContextAssetMaxNodeIDLen   = 256
	visualContextAssetMaxKeyLen      = 2048
	visualContextAssetMaxLocaleLen   = 35
	visualContextAssetMaxViewport    = 10_000
	// About 24 hours, which keeps millisecond offsets inside a Postgres integer.
	visualContextAssetMaxDurationMs = 24 * 60 * 60 * 1000

	visualContextMediaImage = "image"
	visualContextMediaHTML  = "html"
	visualContextMediaVideo = "video"

	visualContextOccurrenceImageRegion = "image_region"
	visualContextOccurrenceHTMLNode    = "html_node"
	visualContextOccurrenceVideoRange  = "video_range"

	visualContextKeyNotFound  = "not_found"
	visualContextKeyAmbiguous = "ambiguous"
)

var visualContextSHA256Pattern = regexp.MustCompile(`^[0-9a-f]{64}$`)

// visualContextAssetContentTypes lists the content types each media type accepts, with
// the object name the bytes are stored under. HTML is a portable bundle (a zip archive).
// Video is MP4 only: it is the one container finalize can check (internal/mp4probe).
var visualContextAssetContentTypes = map[string]map[string]string{
	visualContextMediaImage: {"image/png": "image.png", "image/jpeg": "image.jpg", "image/webp": "image.webp"},
	visualContextMediaHTML:  {"application/zip": "bundle.zip"},
	visualContextMediaVideo: {"video/mp4": "video.mp4"},
}

var visualContextAssetMaxBytes = map[string]int64{
	visualContextMediaImage: visualContextAssetMaxImageBytes,
	visualContextMediaHTML:  visualContextAssetMaxHTMLBytes,
	visualContextMediaVideo: visualContextAssetMaxVideoBytes,
}

var visualContextOccurrenceKindForMedia = map[string]string{
	visualContextMediaImage: visualContextOccurrenceImageRegion,
	visualContextMediaHTML:  visualContextOccurrenceHTMLNode,
	visualContextMediaVideo: visualContextOccurrenceVideoRange,
}

var visualContextCaptureSources = map[string]struct{}{
	"storybook": {}, "upload": {}, "figma": {}, "extension": {}, "api": {},
}

type editorCatVisualContextViewport struct {
	Width  int `json:"width"`
	Height int `json:"height"`
}

type editorCatVisualContextAssetBody struct {
	MediaType     string `json:"mediaType"`
	ContentType   string `json:"contentType"`
	ContentSHA256 string `json:"contentSha256"`
	ByteSize      int64  `json:"byteSize"`
	DurationMs    *int   `json:"durationMs"`
}

// editorCatVisualContextOccurrenceInput names a string by key and, when the key is not
// unique in the project branch, by the source file path that holds it.
type editorCatVisualContextOccurrenceInput struct {
	Key        string                        `json:"key"`
	SourcePath *string                       `json:"sourcePath"`
	Region     *editorCatVisualContextMarker `json:"region"`
	NodeID     *string                       `json:"nodeId"`
	StartMs    *int                          `json:"startMs"`
	EndMs      *int                          `json:"endMs"`
}

type editorCatVisualContextRevisionBody struct {
	Source               string                                  `json:"source"`
	SourceInstance       string                                  `json:"sourceInstance"`
	ScreenID             string                                  `json:"screenId"`
	Locale               string                                  `json:"locale"`
	Viewport             editorCatVisualContextViewport          `json:"viewport"`
	Variant              *string                                 `json:"variant"`
	Title                *string                                 `json:"title"`
	Asset                editorCatVisualContextAssetBody         `json:"asset"`
	FallbackScreenshotID *string                                 `json:"fallbackScreenshotId"`
	Occurrences          []editorCatVisualContextOccurrenceInput `json:"occurrences"`
}

type editorCatVisualContextCapture struct {
	ID             string                         `json:"id"`
	Source         string                         `json:"source"`
	SourceInstance string                         `json:"sourceInstance"`
	ScreenID       string                         `json:"screenId"`
	Locale         string                         `json:"locale"`
	Viewport       editorCatVisualContextViewport `json:"viewport"`
	Variant        string                         `json:"variant"`
	Title          *string                        `json:"title"`
}

type editorCatVisualContextRevision struct {
	ID                   string  `json:"id"`
	Revision             int     `json:"revision"`
	MediaType            string  `json:"mediaType"`
	ContentType          string  `json:"contentType"`
	Status               string  `json:"status"`
	FallbackScreenshotID *string `json:"fallbackScreenshotId"`
	DurationMs           *int    `json:"durationMs"`
	OccurrenceCount      int     `json:"occurrenceCount"`
}

// editorCatVisualContextUnresolvedKey reports an occurrence the import could not bind.
// Index is the occurrence's position in the request.
type editorCatVisualContextUnresolvedKey struct {
	Index       int      `json:"index"`
	Key         string   `json:"key"`
	SourcePath  *string  `json:"sourcePath"`
	Reason      string   `json:"reason"`
	SourcePaths []string `json:"sourcePaths,omitempty"`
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

// visualContextKeyCandidate is a string with a given key on the capture's branch.
type visualContextKeyCandidate struct {
	id         string
	sourcePath *string
}

// visualContextKeyRef is an occurrence's string reference.
type visualContextKeyRef struct {
	key        string
	sourcePath *string
}

// resolveVisualContextKeyRefs binds each reference to one string. A reference with a
// source path must match a string in that file. One without a path binds only when the
// key exists once on the branch; otherwise it is ambiguous and lists the files to choose.
func resolveVisualContextKeyRefs(refs []visualContextKeyRef, candidates map[string][]visualContextKeyCandidate) ([]string, []editorCatVisualContextUnresolvedKey) {
	resolved := make([]string, len(refs))
	unresolved := []editorCatVisualContextUnresolvedKey{}
	for i, ref := range refs {
		matches := candidates[ref.key]
		if ref.sourcePath != nil {
			filtered := matches[:0:0]
			for _, candidate := range matches {
				if candidate.sourcePath != nil && *candidate.sourcePath == *ref.sourcePath {
					filtered = append(filtered, candidate)
				}
			}
			matches = filtered
		}
		switch len(matches) {
		case 1:
			resolved[i] = matches[0].id
		case 0:
			unresolved = append(unresolved, editorCatVisualContextUnresolvedKey{
				Index: i, Key: ref.key, SourcePath: ref.sourcePath, Reason: visualContextKeyNotFound,
			})
		default:
			paths := make([]string, 0, len(matches))
			for _, candidate := range matches {
				if candidate.sourcePath != nil {
					paths = append(paths, *candidate.sourcePath)
				}
			}
			sort.Strings(paths)
			unresolved = append(unresolved, editorCatVisualContextUnresolvedKey{
				Index: i, Key: ref.key, SourcePath: ref.sourcePath, Reason: visualContextKeyAmbiguous, SourcePaths: paths,
			})
		}
	}
	return resolved, unresolved
}

// normalizeVisualContextRevisionBody validates the request and fills defaults. It returns
// the object name the asset is stored under.
func normalizeVisualContextRevisionBody(body *editorCatVisualContextRevisionBody) (string, error) {
	invalid := func(message string) error {
		return editorCatFailure(400, "invalid_project_payload", message)
	}
	body.Source = trimEditorCat(body.Source)
	if _, ok := visualContextCaptureSources[body.Source]; !ok {
		return "", invalid("Capture source must be storybook, upload, figma, extension or api")
	}
	body.SourceInstance = trimEditorCat(body.SourceInstance)
	body.ScreenID = trimEditorCat(body.ScreenID)
	body.Locale = trimEditorCat(body.Locale)
	if body.SourceInstance == "" || len(body.SourceInstance) > visualContextAssetMaxIDLen ||
		body.ScreenID == "" || len(body.ScreenID) > visualContextAssetMaxIDLen {
		return "", invalid("A capture needs a sourceInstance and screenId of at most 512 bytes")
	}
	if body.Locale == "" || len(body.Locale) > visualContextAssetMaxLocaleLen {
		return "", invalid("A capture needs a locale")
	}
	if body.Viewport.Width < 1 || body.Viewport.Width > visualContextAssetMaxViewport ||
		body.Viewport.Height < 1 || body.Viewport.Height > visualContextAssetMaxViewport {
		return "", invalid("Viewport width and height must be between 1 and 10000")
	}
	variant := "default"
	if body.Variant != nil {
		if trimmed := trimEditorCat(*body.Variant); trimmed != "" {
			variant = trimmed
		}
	}
	if len(variant) > visualContextAssetMaxIDLen {
		return "", invalid("Variant must be at most 512 bytes")
	}
	body.Variant = &variant
	body.Title = optionalTrimmedVisualContextName(body.Title)

	asset := &body.Asset
	asset.MediaType = trimEditorCat(asset.MediaType)
	contentTypes, ok := visualContextAssetContentTypes[asset.MediaType]
	if !ok {
		return "", invalid("Asset mediaType must be image, html or video")
	}
	asset.ContentType = strings.ToLower(trimEditorCat(asset.ContentType))
	objectName, ok := contentTypes[asset.ContentType]
	if !ok {
		return "", editorCatFailure(415, "visual_context_asset_unsupported_type", "Unsupported content type for this asset media type")
	}
	asset.ContentSHA256 = strings.ToLower(trimEditorCat(asset.ContentSHA256))
	if !visualContextSHA256Pattern.MatchString(asset.ContentSHA256) {
		return "", invalid("Asset contentSha256 must be a hex SHA-256 digest")
	}
	if asset.ByteSize <= 0 || asset.ByteSize > visualContextAssetMaxBytes[asset.MediaType] {
		return "", editorCatFailure(413, "visual_context_upload_too_large", "The asset is empty or exceeds the size limit for its media type")
	}
	if asset.MediaType == visualContextMediaVideo {
		if asset.DurationMs == nil || *asset.DurationMs <= 0 || *asset.DurationMs > visualContextAssetMaxDurationMs {
			return "", invalid("A video asset needs a positive durationMs")
		}
	} else if asset.DurationMs != nil {
		return "", invalid("Only video assets have a durationMs")
	}

	if len(body.Occurrences) > visualContextAssetMaxOccurrences {
		return "", invalid("A revision has at most 5000 occurrences")
	}
	kind := visualContextOccurrenceKindForMedia[asset.MediaType]
	for i := range body.Occurrences {
		if err := normalizeVisualContextOccurrence(&body.Occurrences[i], kind, asset.DurationMs); err != nil {
			return "", err
		}
	}
	return objectName, nil
}

func normalizeVisualContextOccurrence(occurrence *editorCatVisualContextOccurrenceInput, kind string, durationMs *int) error {
	invalid := func(message string) error {
		return editorCatFailure(400, "invalid_project_payload", message)
	}
	occurrence.Key = trimEditorCat(occurrence.Key)
	if occurrence.Key == "" || len(occurrence.Key) > visualContextAssetMaxKeyLen {
		return invalid("Each occurrence needs a key")
	}
	if occurrence.SourcePath != nil {
		path := trimEditorCat(*occurrence.SourcePath)
		if len(path) > 2048 {
			return invalid("Occurrence sourcePath is too long")
		}
		if path == "" {
			occurrence.SourcePath = nil
		} else {
			occurrence.SourcePath = &path
		}
	}
	hasRegion := occurrence.Region != nil
	hasNode := occurrence.NodeID != nil
	hasRange := occurrence.StartMs != nil || occurrence.EndMs != nil
	switch kind {
	case visualContextOccurrenceImageRegion:
		if !hasRegion || hasNode || hasRange {
			return invalid("Image occurrences need a region and nothing else")
		}
		return validateVisualContextMarker(occurrence.Region)
	case visualContextOccurrenceHTMLNode:
		if !hasNode || hasRegion || hasRange {
			return invalid("HTML occurrences need a nodeId and nothing else")
		}
		node := trimEditorCat(*occurrence.NodeID)
		if node == "" || len(node) > visualContextAssetMaxNodeIDLen {
			return invalid("Occurrence nodeId must be 1 to 256 bytes")
		}
		occurrence.NodeID = &node
	case visualContextOccurrenceVideoRange:
		if occurrence.StartMs == nil || occurrence.EndMs == nil || hasRegion || hasNode {
			return invalid("Video occurrences need startMs and endMs and nothing else")
		}
		if *occurrence.StartMs < 0 || *occurrence.EndMs <= *occurrence.StartMs ||
			(durationMs != nil && *occurrence.EndMs > *durationMs) {
			return invalid("Video occurrences need 0 <= startMs < endMs <= durationMs")
		}
	}
	return nil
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
	objectName, err := normalizeVisualContextRevisionBody(&body)
	if err != nil {
		return nil, 0, err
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
	stored, err := api.recordVisualContextRevision(r, actor, project, branch, objectName, body)
	if err != nil {
		return nil, 0, err
	}

	response := map[string]any{
		"capture":    stored.capture,
		"revision":   stored.revision,
		"unresolved": stored.unresolved,
	}
	if stored.revision.Status == "upload_pending" {
		signer, err := objects.Presigner(stored.location)
		if err != nil {
			return nil, 0, editorCatFailure(503, "object_storage_signing_unavailable", "Visual context object storage signing is unavailable")
		}
		signed, signErr := signer.PresignUpload(r.Context(), objectstore.Upload{
			Key:           stored.objectKey,
			ContentType:   stored.revision.ContentType,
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
	if stored.created {
		return response, http.StatusCreated, nil
	}
	return response, http.StatusOK, nil
}

// visualContextRecordedRevision is a capture revision in the database, new or found by its
// content, with where its bytes are stored.
type visualContextRecordedRevision struct {
	capture             editorCatVisualContextCapture
	revision            editorCatVisualContextRevision
	unresolved          []editorCatVisualContextUnresolvedKey
	location, objectKey string
	created             bool
}

// recordVisualContextRevision binds the occurrences and stores the capture and revision rows
// of a normalized body. The same content for the same capture finds the existing revision.
// A new revision waits for its bytes (`upload_pending`).
func (api *editorCatAPI) recordVisualContextRevision(
	r *http.Request, actor editorCatActor, project editorCatProject, branch visualContextBranch,
	objectName string, body editorCatVisualContextRevisionBody,
) (visualContextRecordedRevision, error) {
	var none visualContextRecordedRevision
	keyIDs, unresolved, err := api.resolveVisualContextOccurrenceKeys(r, actor, project, branch, body.Occurrences)
	if err != nil {
		return none, err
	}
	location := api.objects.ObjectStorage().DefaultLocationID()
	tx, err := api.Pool.Begin(r.Context())
	if err != nil {
		return none, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	// The upsert locks the capture row until commit, so concurrent revisions of one
	// capture number one after another and identical retries see each other.
	capture := editorCatVisualContextCapture{
		Source: body.Source, SourceInstance: body.SourceInstance, ScreenID: body.ScreenID,
		Locale: body.Locale, Viewport: body.Viewport, Variant: *body.Variant,
	}
	err = tx.QueryRow(r.Context(), `
        insert into project_visual_context_captures (
            organization_id, project_id, branch_id, source, source_instance, screen_id,
            locale, viewport_width, viewport_height, variant, title, created_by_user_id
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        on conflict on constraint project_visual_context_captures_identity do update
            set title = coalesce(excluded.title, project_visual_context_captures.title),
                updated_at = now()
        returning id::text, source, title`,
		actor.OrganizationID, project.ID, branch.id, body.Source, body.SourceInstance, body.ScreenID,
		body.Locale, body.Viewport.Width, body.Viewport.Height, *body.Variant, body.Title, actor.UserID,
	).Scan(&capture.ID, &capture.Source, &capture.Title)
	if err != nil {
		return none, err
	}

	revision, storedLocation, objectKey, err := loadVisualContextRevisionByContent(r, tx, capture.ID, body.Asset.ContentSHA256)
	created := false
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		created = true
		storedLocation = location
		// chosenFor holds, for occurrences that carry a person's choice from the previous
		// revision, the node key it was made for; the import resolved the others itself.
		chosenFor := make([]*string, len(body.Occurrences))
		if body.Asset.MediaType == visualContextMediaHTML {
			if unresolved, err = carryOverVisualContextBindings(r, tx, capture.ID, body.Occurrences, keyIDs, chosenFor, unresolved); err != nil {
				return none, err
			}
		}
		revision, objectKey, err = insertVisualContextRevision(r, tx, actor, project, capture.ID, location, objectName, body, keyIDs, chosenFor)
		if err != nil {
			return none, err
		}
	case err != nil:
		return none, err
	case body.Asset.MediaType == visualContextMediaHTML:
		// The revision already exists: its stored occurrences hold the bindings carried
		// over when it was created and those people made since, so a node bound there is
		// not unresolved whatever the key lookup says now.
		if unresolved, err = dropStoredVisualContextBindings(r, tx, revision.ID, body.Occurrences, unresolved); err != nil {
			return none, err
		}
	}
	if err = tx.Commit(r.Context()); err != nil {
		return none, err
	}

	return visualContextRecordedRevision{
		capture: capture, revision: revision, unresolved: unresolved,
		location: storedLocation, objectKey: objectKey, created: created,
	}, nil
}

// loadVisualContextRevisionByContent finds the capture's revision with this content. The
// location it returns is the one the bytes are stored at.
func loadVisualContextRevisionByContent(r *http.Request, tx pgx.Tx, captureID, sha string) (editorCatVisualContextRevision, string, string, error) {
	var revision editorCatVisualContextRevision
	var location, key string
	err := tx.QueryRow(r.Context(), `
        select v.id::text, v.revision, v.media_type, v.content_type, v.status,
               v.fallback_screenshot_id::text, v.duration_ms, v.object_location, v.object_key,
               (select count(*) from project_visual_context_occurrences o where o.revision_id = v.id)
        from project_visual_context_asset_revisions v
        where v.capture_id = $1 and v.content_sha256 = $2`, captureID, sha,
	).Scan(&revision.ID, &revision.Revision, &revision.MediaType, &revision.ContentType, &revision.Status,
		&revision.FallbackScreenshotID, &revision.DurationMs, &location, &key, &revision.OccurrenceCount)
	return revision, location, key, err
}

func insertVisualContextRevision(
	r *http.Request, tx pgx.Tx, actor editorCatActor, project editorCatProject,
	captureID, location, objectName string, body editorCatVisualContextRevisionBody, keyIDs []string, chosenFor []*string,
) (editorCatVisualContextRevision, string, error) {
	revision := editorCatVisualContextRevision{
		ID:                   uuid.NewString(),
		MediaType:            body.Asset.MediaType,
		ContentType:          body.Asset.ContentType,
		Status:               "upload_pending",
		FallbackScreenshotID: body.FallbackScreenshotID,
		DurationMs:           body.Asset.DurationMs,
	}
	objectKey := fmt.Sprintf("visual-context/%s/%s/captures/%s/%s/%s",
		actor.OrganizationID, project.ID, captureID, revision.ID, objectName)
	err := tx.QueryRow(r.Context(), `
        insert into project_visual_context_asset_revisions (
            id, organization_id, project_id, capture_id, revision, media_type, content_type,
            content_sha256, byte_size, object_location, object_key, status,
            fallback_screenshot_id, duration_ms, created_by_user_id
        )
        select $1, $2, $3, $4,
               coalesce((select max(revision) from project_visual_context_asset_revisions where capture_id = $4), 0) + 1,
               $5, $6, $7, $8, $9, $10, 'upload_pending', $11, $12, $13
        returning revision`,
		revision.ID, actor.OrganizationID, project.ID, captureID, body.Asset.MediaType, body.Asset.ContentType,
		body.Asset.ContentSHA256, body.Asset.ByteSize, location, objectKey,
		body.FallbackScreenshotID, body.Asset.DurationMs, actor.UserID,
	).Scan(&revision.Revision)
	if err != nil {
		return revision, "", err
	}
	rows := make([][]any, 0, len(body.Occurrences))
	for i, occurrence := range body.Occurrences {
		if keyIDs[i] == "" {
			continue
		}
		var left, top, width, height *float64
		if occurrence.Region != nil {
			left, top, width, height = &occurrence.Region.Left, &occurrence.Region.Top, &occurrence.Region.Width, &occurrence.Region.Height
		}
		rows = append(rows, []any{
			uuid.NewString(), actor.OrganizationID, project.ID, revision.ID, keyIDs[i], len(rows),
			visualContextOccurrenceKindForMedia[body.Asset.MediaType],
			left, top, width, height, occurrence.NodeID, occurrence.StartMs, occurrence.EndMs, chosenFor[i],
		})
	}
	if len(rows) > 0 {
		_, err = tx.CopyFrom(r.Context(), pgx.Identifier{"project_visual_context_occurrences"}, []string{
			"id", "organization_id", "project_id", "revision_id", "translation_key_id", "position", "kind",
			"region_left", "region_top", "region_width", "region_height", "node_id", "start_ms", "end_ms", "chosen_for_key",
		}, pgx.CopyFromRows(rows))
		if err != nil {
			return revision, "", err
		}
	}
	revision.OccurrenceCount = len(rows)
	return revision, objectKey, nil
}

// carryOverVisualContextBindings keeps the choices people made in the Screenshots library.
// An HTML occurrence the import could not resolve is bound to the string the capture's
// latest ready revision binds to the same node, when that node showed the same key and
// named the same file there. When the occurrence names a file, a binding the import made
// is carried only while its string is still in that file; a person's choice is carried
// whatever file its string is in, since they chose it for this node and file.
// It fills keyIDs, records in chosenFor the node key a carried choice was made for (the
// chosen string can have another key) and returns the occurrences still unresolved.
func carryOverVisualContextBindings(
	r *http.Request, tx pgx.Tx, captureID string, occurrences []editorCatVisualContextOccurrenceInput,
	keyIDs []string, chosenFor []*string, unresolved []editorCatVisualContextUnresolvedKey,
) ([]editorCatVisualContextUnresolvedKey, error) {
	if len(unresolved) == 0 {
		return unresolved, nil
	}
	rows, err := tx.Query(r.Context(), `
        with previous as (
            select id, preview_manifest
            from project_visual_context_asset_revisions
            where capture_id = $1 and status = 'ready' and preview_manifest is not null
            order by revision desc
            limit 1
        )
        select o.node_id, n.node->>'key', nullif(n.node->>'sourcePath', ''),
               o.translation_key_id::text, o.chosen_for_key is not null, f.source_path
        from previous p
        cross join lateral jsonb_array_elements(p.preview_manifest->'nodes') as n(node)
        join project_visual_context_occurrences o on o.revision_id = p.id and o.node_id = n.node->>'id'
        join project_translation_keys k on k.id = o.translation_key_id
        left join repository_source_files f on f.id = k.repository_source_file_id
        order by o.position`, captureID)
	if err != nil {
		return nil, err
	}
	type choice struct {
		// nodeSourcePath is the file the previous manifest named for the node.
		nodeSourcePath *string
		keyID          string
		manual         bool
		// stringSourcePath is the file of the bound string.
		stringSourcePath *string
	}
	chosen := map[[2]string]choice{}
	for rows.Next() {
		var nodeID, key string
		var value choice
		if err := rows.Scan(&nodeID, &key, &value.nodeSourcePath, &value.keyID, &value.manual, &value.stringSourcePath); err != nil {
			rows.Close()
			return nil, err
		}
		if _, ok := chosen[[2]string{nodeID, key}]; !ok {
			chosen[[2]string{nodeID, key}] = value
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	remaining := make([]editorCatVisualContextUnresolvedKey, 0, len(unresolved))
	for _, entry := range unresolved {
		occurrence := occurrences[entry.Index]
		if occurrence.NodeID != nil {
			value, ok := chosen[[2]string{*occurrence.NodeID, occurrence.Key}]
			// A node that now names another file refers to another string.
			if ok && !sameOptionalString(value.nodeSourcePath, occurrence.SourcePath) {
				ok = false
			}
			// The import's binding must still be in the file the node names.
			if ok && !value.manual && occurrence.SourcePath != nil &&
				!sameOptionalString(value.stringSourcePath, occurrence.SourcePath) {
				ok = false
			}
			if ok {
				keyIDs[entry.Index] = value.keyID
				if value.manual {
					key := occurrence.Key
					chosenFor[entry.Index] = &key
				}
				continue
			}
		}
		remaining = append(remaining, entry)
	}
	return remaining, nil
}

// dropStoredVisualContextBindings removes from unresolved the HTML occurrences whose node
// the stored revision already binds to a string.
func dropStoredVisualContextBindings(
	r *http.Request, tx pgx.Tx, revisionID string, occurrences []editorCatVisualContextOccurrenceInput,
	unresolved []editorCatVisualContextUnresolvedKey,
) ([]editorCatVisualContextUnresolvedKey, error) {
	if len(unresolved) == 0 {
		return unresolved, nil
	}
	rows, err := tx.Query(r.Context(), `
        select distinct node_id from project_visual_context_occurrences
        where revision_id = $1 and node_id is not null`, revisionID)
	if err != nil {
		return nil, err
	}
	bound := map[string]struct{}{}
	for rows.Next() {
		var nodeID string
		if err := rows.Scan(&nodeID); err != nil {
			rows.Close()
			return nil, err
		}
		bound[nodeID] = struct{}{}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	remaining := make([]editorCatVisualContextUnresolvedKey, 0, len(unresolved))
	for _, entry := range unresolved {
		if nodeID := occurrences[entry.Index].NodeID; nodeID != nil {
			if _, ok := bound[*nodeID]; ok {
				continue
			}
		}
		remaining = append(remaining, entry)
	}
	return remaining, nil
}

// resolveVisualContextOccurrenceKeys loads the branch's strings with the requested keys and
// binds each occurrence to one of them.
func (api *editorCatAPI) resolveVisualContextOccurrenceKeys(
	r *http.Request, actor editorCatActor, project editorCatProject, branch visualContextBranch,
	occurrences []editorCatVisualContextOccurrenceInput,
) ([]string, []editorCatVisualContextUnresolvedKey, error) {
	refs := make([]visualContextKeyRef, len(occurrences))
	keys := make([]string, 0, len(occurrences))
	seen := map[string]struct{}{}
	for i, occurrence := range occurrences {
		refs[i] = visualContextKeyRef{key: occurrence.Key, sourcePath: occurrence.SourcePath}
		if _, ok := seen[occurrence.Key]; !ok {
			seen[occurrence.Key] = struct{}{}
			keys = append(keys, occurrence.Key)
		}
	}
	candidates := map[string][]visualContextKeyCandidate{}
	if len(keys) > 0 {
		rows, err := api.Pool.Query(r.Context(), `
            select k.id::text, k.key, f.source_path
            from project_translation_keys k
            left join repository_source_files f on f.id = k.repository_source_file_id
            where k.organization_id = $1 and k.project_id = $2 and k.branch_name = $3
              and k.key = any($4::text[])
            order by f.source_path, k.id`,
			actor.OrganizationID, project.ID, branch.name, keys,
		)
		if err != nil {
			return nil, nil, err
		}
		defer rows.Close()
		for rows.Next() {
			var key string
			var candidate visualContextKeyCandidate
			if err := rows.Scan(&candidate.id, &key, &candidate.sourcePath); err != nil {
				return nil, nil, err
			}
			candidates[key] = append(candidates[key], candidate)
		}
		if err := rows.Err(); err != nil {
			return nil, nil, err
		}
	}
	resolved, unresolved := resolveVisualContextKeyRefs(refs, candidates)
	return resolved, unresolved, nil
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
	bundle := visualContextBundleRevision{id: revisionID}
	err = api.Pool.QueryRow(r.Context(), `
        select v.object_location, v.object_key, v.content_sha256, v.byte_size, v.status, v.media_type, v.duration_ms,
               c.screen_id, c.locale, c.variant, c.viewport_width, c.viewport_height
        from project_visual_context_asset_revisions v
        join project_visual_context_captures c on c.id = v.capture_id
        where v.id = $1 and v.organization_id = $2 and v.project_id = $3`,
		revisionID, actor.OrganizationID, project.ID,
	).Scan(&location, &key, &sha, &byteSize, &status, &mediaType, &durationMs,
		&bundle.screenID, &bundle.locale, &bundle.variant, &bundle.width, &bundle.height)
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
		bundle.location, bundle.key, bundle.sha, bundle.byteSize = location, key, sha, byteSize
		return api.finalizeVisualContextBundle(r, store, bundle)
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
