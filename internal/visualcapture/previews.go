package visualcapture

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/previewbundle"
	"github.com/jackc/pgx/v5"
)

// manifestSourceHTML is the manifest's source type of a hand-made bundle, which captures
// record as sourceAPI.
const (
	manifestSourceHTML = "html"
	sourceAPI          = "api"
)

// PreviewInput is an HTML preview bundle sent in one request.
type PreviewInput struct {
	Raw []byte
	// SourceType refuses bundles of another type. Empty accepts every type.
	SourceType string
	// SourceInstance tells two producers of the same screens apart, such as two Storybooks.
	// When it is empty the bundle updates the capture that already shows this screen, and a
	// new capture gets the manifest's source type.
	SourceInstance string
	// FitHeight says the content decided the viewport's height, so a capture that differs
	// only in height is an earlier one of the same screen.
	FitHeight bool
}

// Preview is a stored preview bundle.
type Preview struct {
	CaptureID  string                  `json:"captureId"`
	RevisionID string                  `json:"revisionId"`
	Digest     string                  `json:"digest"`
	Unresolved []UnresolvedKey         `json:"unresolved"`
	Warnings   []previewbundle.Problem `json:"warnings"`
	// Created is false when this content was already stored for the capture.
	Created bool `json:"-"`
}

// StorePreview registers a bundle as a capture revision, stores its bytes and finalizes it. A
// bundle with a readable manifest is registered even when it is invalid, so the Screenshots
// library shows why it was refused next to the last working preview. An invalid bundle
// returns a *previewbundle.ValidationError.
func (s Store) StorePreview(ctx context.Context, scope Scope, input PreviewInput) (Preview, error) {
	if s.Objects.ObjectStorage() == nil {
		return Preview{}, failure(503, "object_storage_unavailable", "Visual context object storage is unavailable")
	}
	manifest, err := previewbundle.ReadManifest(input.Raw, BundleLimits())
	if err != nil {
		return Preview{}, err
	}
	if input.SourceType != "" && manifest.Source.Type != input.SourceType {
		return Preview{}, &previewbundle.ValidationError{Problems: []previewbundle.Problem{{
			Code: previewbundle.CodeManifestInvalid, Path: previewbundle.ManifestPath,
			Message: `source.type must be "` + input.SourceType + `"`,
		}}}
	}

	sum := sha256.Sum256(input.Raw)
	body := previewRevision(manifest)
	body.Asset = Asset{
		MediaType: MediaHTML, ContentType: "application/zip",
		ContentSHA256: hex.EncodeToString(sum[:]), ByteSize: int64(len(input.Raw)),
	}
	existing, err := s.findCapture(ctx, scope, body, manifest.Source.Type, input)
	if err != nil {
		return Preview{}, err
	}
	body.SourceInstance, body.resizeCaptureID = existing.sourceInstance, existing.resizeID
	objectName, err := NormalizeRevision(&body)
	if err != nil {
		return Preview{}, err
	}
	recorded, err := s.RecordRevision(ctx, scope, objectName, body)
	if err != nil {
		return Preview{}, err
	}
	preview := Preview{
		CaptureID: recorded.Capture.ID, RevisionID: recorded.Revision.ID,
		Unresolved: recorded.Unresolved, Created: recorded.Created,
	}
	if recorded.Revision.Status != "upload_pending" {
		// Warnings are not stored. These are the bytes the revision was made from, so checking
		// them again finds the same ones, for a client that lost the first answer.
		result, err := previewbundle.Validate(input.Raw, BundleLimits())
		if err != nil {
			return Preview{}, err
		}
		preview.Digest, preview.Warnings = result.Digest, Problems(result.Warnings)
		return preview, nil
	}

	store, err := s.Objects.Resolve(recorded.Location)
	if err != nil {
		return Preview{}, failure(503, "object_storage_unavailable", "Visual context object storage is unavailable")
	}
	if _, err := store.Put(ctx, objectstore.PutInput{
		Key: recorded.ObjectKey, Body: bytes.NewReader(input.Raw), Size: int64(len(input.Raw)), ContentType: body.Asset.ContentType,
	}); err != nil {
		return Preview{}, err
	}
	finalized, err := s.FinalizeBundle(ctx, store, BundleRevision{
		ID: recorded.Revision.ID, Location: recorded.Location, Key: recorded.ObjectKey,
		SHA256: body.Asset.ContentSHA256, ByteSize: body.Asset.ByteSize,
		ScreenID: body.ScreenID, Locale: body.Locale, Variant: *body.Variant, Viewport: body.Viewport,
	})
	if err != nil {
		return Preview{}, err
	}
	preview.Digest, preview.Warnings = finalized.Digest, finalized.Warnings
	return preview, nil
}

// previewRevision describes a bundle's screen and strings as a capture revision.
func previewRevision(manifest previewbundle.Manifest) RevisionInput {
	body := RevisionInput{
		Source: manifest.Source.Type, ScreenID: manifest.Source.ScreenID, Locale: manifest.Locale,
		Viewport:    Viewport{Width: manifest.Viewport.Width, Height: manifest.Viewport.Height},
		Variant:     &manifest.Source.Variant,
		Occurrences: make([]Occurrence, len(manifest.Nodes)),
	}
	if body.Source == manifestSourceHTML {
		body.Source = sourceAPI
	}
	if manifest.Source.Title != "" {
		body.Title = &manifest.Source.Title
	}
	for i := range manifest.Nodes {
		node := &manifest.Nodes[i]
		body.Occurrences[i] = Occurrence{Key: node.Key, NodeID: &node.ID}
		if node.SourcePath != "" {
			body.Occurrences[i].SourcePath = &node.SourcePath
		}
	}
	return body
}

type existingCapture struct {
	sourceInstance string
	// resizeID is the capture whose height the new revision changes, or empty.
	resizeID string
}

// matchCaptureSQL picks the capture a preview updates. It reads the columns of w: screen_id,
// locale, width, height, variant, source_instance (empty when the client named none),
// source_type and fit_height. $1 is the organization, $2 the project and $3 the branch.
const matchCaptureSQL = `
        select m.id, m.source_instance, m.viewport_height
        from (
            select c.id, c.source_instance, c.viewport_height, c.updated_at,
                   min(c.source_instance) over () = max(c.source_instance) over () as one_instance
            from project_visual_context_captures c
            where c.organization_id = $1 and c.project_id = $2 and c.branch_id is not distinct from $3::uuid
              and c.screen_id = w.screen_id and c.locale = w.locale and c.viewport_width = w.width
              and c.variant = w.variant
              and (c.source_instance = w.source_instance or w.source_instance = '')
              and (c.viewport_height = w.height or w.fit_height)
        ) m
        where w.source_instance <> '' or m.one_instance or m.source_instance = w.source_type
        order by (m.viewport_height = w.height) desc, m.updated_at desc
        limit 1`

func (s Store) findCapture(ctx context.Context, scope Scope, body RevisionInput, sourceType string, input PreviewInput) (existingCapture, error) {
	found := existingCapture{sourceInstance: input.SourceInstance}
	var id string
	var height int
	err := s.Pool.QueryRow(ctx, `
        select m.id::text, m.source_instance, m.viewport_height
        from (select $4::text as screen_id, $5::text as locale, $6::int as width, $7::int as height, $8::text as variant,
                     $9::text as source_instance, $10::text as source_type, $11::boolean as fit_height) w
        cross join lateral (`+matchCaptureSQL+`) m`,
		scope.OrganizationID, scope.ProjectID, scope.BranchID, body.ScreenID, body.Locale,
		body.Viewport.Width, body.Viewport.Height, *body.Variant, input.SourceInstance, sourceType, input.FitHeight,
	).Scan(&id, &found.sourceInstance, &height)
	if errors.Is(err, pgx.ErrNoRows) {
		if found.sourceInstance == "" {
			found.sourceInstance = sourceType
		}
		return found, nil
	}
	if err != nil {
		return found, err
	}
	if height != body.Viewport.Height {
		found.resizeID = id
	}
	return found, nil
}
