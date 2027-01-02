package visualcapture

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"path"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/previewbundle"
)

// Limits and codes of preview bundles.
const (
	MaxDigestChecks     = 500
	previewObjectName   = "preview.zip"
	thumbnailObjectName = "thumbnail"

	// Problem codes for a bundle that is valid on its own but does not fit its revision.
	CodeCaptureMismatch = "capture_mismatch"
	CodeNodeUnmapped    = "occurrence_node_missing"
	CodeKeyMismatch     = "occurrence_key_mismatch"
	CodeFileMismatch    = "occurrence_file_mismatch"

	DigestUnchanged = "unchanged"
	DigestChanged   = "changed"
	DigestNew       = "new"
)

// BundleLimits are the limits of a preview bundle.
func BundleLimits() previewbundle.Limits {
	limits := previewbundle.DefaultLimits()
	limits.MaxArchiveBytes = MaxHTMLBytes
	return limits
}

// previewObjectKey stores the sanitized bundle next to the upload.
func previewObjectKey(objectKey string) string {
	return SiblingKey(objectKey, previewObjectName)
}

// SiblingKey names an object in the same folder as the upload.
func SiblingKey(objectKey, name string) string {
	if i := strings.LastIndexByte(objectKey, '/'); i >= 0 {
		return objectKey[:i+1] + name
	}
	return objectKey + "." + name
}

// BundleRevision is what finalize needs to check a bundle against the
// revision it was registered for.
type BundleRevision struct {
	ID, Location, Key, SHA256 string
	ByteSize                  int64
	ScreenID, Locale, Variant string
	Viewport                  Viewport
}

// FinalizedBundle is a bundle that passed every check and is ready.
type FinalizedBundle struct {
	Digest   string
	Warnings []previewbundle.Problem
}

// FinalizeBundle checks the uploaded bundle's size and SHA-256, validates
// and sanitizes it, checks it shows the registered capture and occurrences, stores the
// sanitized copy and marks the revision ready. Any failure deletes the upload, so the
// client can send a fixed bundle with a fresh URL from the register call.
func (s Store) FinalizeBundle(ctx context.Context, store objectstore.Store, revision BundleRevision) (FinalizedBundle, error) {
	raw, err := readObject(ctx, store, revision.Key, revision.ByteSize)
	if errors.Is(err, objectstore.ErrNotFound) {
		return FinalizedBundle{}, failure(409, "visual_context_upload_missing", "The asset upload has not completed")
	}
	if err != nil {
		return FinalizedBundle{}, err
	}
	sum := sha256.Sum256(raw)
	if int64(len(raw)) != revision.ByteSize || hex.EncodeToString(sum[:]) != revision.SHA256 {
		s.deleteObject(ctx, revision.Location, revision.Key)
		return FinalizedBundle{}, failure(422, "visual_context_asset_content_mismatch", "The uploaded asset does not match its registered size and SHA-256")
	}
	result, err := previewbundle.Validate(raw, BundleLimits())
	var invalid *previewbundle.ValidationError
	if errors.As(err, &invalid) {
		return FinalizedBundle{}, s.refuseBundle(ctx, revision, invalid.Problems)
	}
	if err != nil {
		return FinalizedBundle{}, err
	}
	problems, err := s.checkBundleFits(ctx, revision, result.Manifest)
	if err != nil {
		return FinalizedBundle{}, err
	}
	if len(problems) > 0 {
		return FinalizedBundle{}, s.refuseBundle(ctx, revision, problems)
	}

	archive, err := result.Archive()
	if err != nil {
		return FinalizedBundle{}, err
	}
	previewKey := previewObjectKey(revision.Key)
	if _, err = store.Put(ctx, objectstore.PutInput{
		Key: previewKey, Body: bytes.NewReader(archive), Size: int64(len(archive)), ContentType: "application/zip",
	}); err != nil {
		return FinalizedBundle{}, err
	}
	thumbnailKey, err := storeBundleThumbnail(ctx, store, revision.Key, result)
	if err != nil {
		return FinalizedBundle{}, err
	}
	manifest, err := json.Marshal(result.Manifest)
	if err != nil {
		return FinalizedBundle{}, err
	}
	_, err = s.Pool.Exec(ctx, `
        update project_visual_context_asset_revisions
        set status = 'ready', content_digest = $2, preview_object_key = $3, preview_manifest = $4,
            thumbnail_object_key = $5, validation_problems = null, updated_at = now()
        where id = $1 and status = 'upload_pending'`, revision.ID, result.Digest, previewKey, manifest, thumbnailKey)
	if err != nil {
		return FinalizedBundle{}, err
	}
	// No row changes when another finalize of the revision won the race: it stored the same content.
	return FinalizedBundle{Digest: result.Digest, Warnings: Problems(result.Warnings)}, nil
}

// refuseBundle deletes the refused upload and records why on the pending
// revision, so the Screenshots library can show the failure next to the capture's last
// working revision.
func (s Store) refuseBundle(ctx context.Context, revision BundleRevision, problems []previewbundle.Problem) error {
	s.deleteObject(ctx, revision.Location, revision.Key)
	if err := s.RecordProblems(ctx, revision.ID, problems); err != nil {
		return err
	}
	return &previewbundle.ValidationError{Problems: problems}
}

func (s Store) RecordProblems(ctx context.Context, revisionID string, problems []previewbundle.Problem) error {
	recorded, err := json.Marshal(Problems(problems))
	if err != nil {
		return err
	}
	_, err = s.Pool.Exec(ctx, `
        update project_visual_context_asset_revisions
        set validation_problems = $2, updated_at = now()
        where id = $1 and status = 'upload_pending'`, revisionID, recorded)
	return err
}

// thumbnailTypes maps a bundle screenshot's extension to its content type.
var thumbnailTypes = map[string]string{
	".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
	".gif": "image/gif", ".avif": "image/avif",
}

// storeBundleThumbnail copies the bundle's fallback screenshot out of the
// archive, next to the upload, so the library can show it without opening the zip. It
// returns nil when the manifest names no screenshot.
func storeBundleThumbnail(ctx context.Context, store objectstore.Store, objectKey string, result *previewbundle.Result) (*string, error) {
	screenshot := result.Manifest.Screenshot
	data, ok := result.Files[screenshot]
	if screenshot == "" || !ok {
		return nil, nil
	}
	ext := strings.ToLower(path.Ext(screenshot))
	contentType, ok := thumbnailTypes[ext]
	if !ok {
		return nil, nil
	}
	key := SiblingKey(objectKey, thumbnailObjectName+ext)
	if _, err := store.Put(ctx, objectstore.PutInput{
		Key: key, Body: bytes.NewReader(data), Size: int64(len(data)), ContentType: contentType,
	}); err != nil {
		return nil, err
	}
	return &key, nil
}

func Problems(problems []previewbundle.Problem) []previewbundle.Problem {
	if problems == nil {
		return []previewbundle.Problem{}
	}
	return problems
}

// readObject reads at most limit+1 bytes, so an oversized upload shows by its
// size without being read whole.
func readObject(ctx context.Context, store objectstore.Store, key string, limit int64) ([]byte, error) {
	body, _, err := store.Get(ctx, key)
	if err != nil {
		return nil, err
	}
	defer func() { _ = body.Close() }()
	return io.ReadAll(io.LimitReader(body, limit+1))
}

// checkBundleFits checks the bundle shows the capture it was registered for
// and maps every node the revision's occurrences name to the same string. Occurrences
// that carry a person's choice are checked against the node key the choice was made for.
func (s Store) checkBundleFits(ctx context.Context, revision BundleRevision, manifest previewbundle.Manifest) ([]previewbundle.Problem, error) {
	var problems []previewbundle.Problem
	mismatch := func(field, got, want string) {
		problems = append(problems, previewbundle.Problem{
			Code: CodeCaptureMismatch, Path: previewbundle.ManifestPath,
			Message: fmt.Sprintf("%s is %q but the revision was registered for %q", field, got, want),
		})
	}
	if manifest.Source.ScreenID != revision.ScreenID {
		mismatch("source.screenId", manifest.Source.ScreenID, revision.ScreenID)
	}
	if manifest.Source.Variant != revision.Variant {
		mismatch("source.variant", manifest.Source.Variant, revision.Variant)
	}
	if manifest.Locale != revision.Locale {
		mismatch("locale", manifest.Locale, revision.Locale)
	}
	if manifest.Viewport.Width != revision.Viewport.Width || manifest.Viewport.Height != revision.Viewport.Height {
		mismatch("viewport",
			fmt.Sprintf("%dx%d", manifest.Viewport.Width, manifest.Viewport.Height),
			fmt.Sprintf("%dx%d", revision.Viewport.Width, revision.Viewport.Height))
	}

	nodes := make(map[string]previewbundle.Node, len(manifest.Nodes))
	for _, node := range manifest.Nodes {
		nodes[node.ID] = node
	}
	rows, err := s.Pool.Query(ctx, `
        select o.node_id, k.key, f.source_path, o.chosen_for_key
        from project_visual_context_occurrences o
        join project_translation_keys k on k.id = o.translation_key_id
        left join repository_source_files f on f.id = k.repository_source_file_id
        where o.revision_id = $1
        order by o.position`, revision.ID)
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
				Code: CodeNodeUnmapped, Path: previewbundle.ManifestPath,
				Message: fmt.Sprintf("the revision binds %q to node %q, which the manifest does not map", key, nodeID),
			})
		// A person's choice, carried from the previous revision, can name a string with
		// another key, such as for a node whose own key is not on the branch. The node must
		// still show the key the choice was made for.
		case chosenFor != nil && node.Key != *chosenFor:
			problems = append(problems, previewbundle.Problem{
				Code: CodeKeyMismatch, Path: previewbundle.ManifestPath,
				Message: fmt.Sprintf("node %q shows %q in the manifest but the revision was registered for %q", nodeID, node.Key, *chosenFor),
			})
		case chosenFor == nil && node.Key != key:
			problems = append(problems, previewbundle.Problem{
				Code: CodeKeyMismatch, Path: previewbundle.ManifestPath,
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
				Code: CodeFileMismatch, Path: previewbundle.ManifestPath,
				Message: fmt.Sprintf("node %q names %q in the manifest but the revision binds it to %q in %q", nodeID, node.SourcePath, key, bound),
			})
		}
	}
	return problems, rows.Err()
}
