package visualcapture

import (
	"context"
	"errors"
	"fmt"
	"sort"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/jobwrite"
	"github.com/jackc/pgx/v5"
)

// keyCandidate is a string with a given key on the capture's branch.
type keyCandidate struct {
	id         string
	sourcePath *string
}

// keyRef is an occurrence's string reference.
type keyRef struct {
	key        string
	sourcePath *string
}

// resolveKeyRefs binds each reference to one string. A reference with a
// source path must match a string in that file. One without a path binds only when the
// key exists once on the branch; otherwise it is ambiguous and lists the files to choose.
func resolveKeyRefs(refs []keyRef, candidates map[string][]keyCandidate) ([]string, []UnresolvedKey) {
	resolved := make([]string, len(refs))
	unresolved := []UnresolvedKey{}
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
			unresolved = append(unresolved, UnresolvedKey{
				Index: i, Key: ref.key, SourcePath: ref.sourcePath, Reason: KeyNotFound,
			})
		default:
			paths := make([]string, 0, len(matches))
			for _, candidate := range matches {
				if candidate.sourcePath != nil {
					paths = append(paths, *candidate.sourcePath)
				}
			}
			sort.Strings(paths)
			unresolved = append(unresolved, UnresolvedKey{
				Index: i, Key: ref.key, SourcePath: ref.sourcePath, Reason: KeyAmbiguous, SourcePaths: paths,
			})
		}
	}
	return resolved, unresolved
}

// RecordedRevision is a capture revision in the database, new or found by its
// content, with where its bytes are stored.
type RecordedRevision struct {
	Capture             Capture
	Revision            Revision
	Unresolved          []UnresolvedKey
	Location, ObjectKey string
	Created             bool
}

// RecordRevision binds the occurrences and stores the capture and revision rows
// of a normalized body. The same content for the same capture finds the existing revision.
// A new revision waits for its bytes (`upload_pending`).
func (s Store) RecordRevision(
	ctx context.Context, scope Scope,
	objectName string, body RevisionInput,
) (RecordedRevision, error) {
	var none RecordedRevision
	keyIDs, unresolved, err := s.resolveOccurrenceKeys(ctx, scope, body.Occurrences)
	if err != nil {
		return none, err
	}
	location := s.Objects.ObjectStorage().DefaultLocationID()
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return none, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if body.resizeCaptureID != "" {
		if _, err := tx.Exec(ctx, `
            update project_visual_context_captures
            set viewport_height = $4
            where id = $1 and organization_id = $2 and project_id = $3`,
			body.resizeCaptureID, scope.OrganizationID, scope.ProjectID, body.Viewport.Height); err != nil {
			return none, err
		}
	}
	// The upsert locks the capture row until commit, so concurrent revisions of one
	// capture number one after another and identical retries see each other.
	capture := Capture{
		Source: body.Source, SourceInstance: body.SourceInstance, ScreenID: body.ScreenID,
		Locale: body.Locale, Viewport: body.Viewport, Variant: *body.Variant,
	}
	err = tx.QueryRow(ctx, `
        insert into project_visual_context_captures (
            organization_id, project_id, branch_id, source, source_instance, screen_id,
            locale, viewport_width, viewport_height, variant, title, created_by_user_id
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        on conflict on constraint project_visual_context_captures_identity do update
            set title = coalesce(excluded.title, project_visual_context_captures.title),
                updated_at = now()
        returning id::text, source, title`,
		scope.OrganizationID, scope.ProjectID, scope.BranchID, body.Source, body.SourceInstance, body.ScreenID,
		body.Locale, body.Viewport.Width, body.Viewport.Height, *body.Variant, body.Title, scope.UserID,
	).Scan(&capture.ID, &capture.Source, &capture.Title)
	if err != nil {
		return none, err
	}

	revision, storedLocation, objectKey, err := loadRevisionByContent(ctx, tx, capture.ID, body.Asset.ContentSHA256)
	created := false
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		created = true
		storedLocation = location
		// chosenFor holds, for occurrences that carry a person's choice from the previous
		// revision, the node key it was made for; the import resolved the others itself.
		chosenFor := make([]*string, len(body.Occurrences))
		if body.Asset.MediaType == MediaHTML {
			if unresolved, err = carryOverBindings(ctx, tx, capture.ID, body.Occurrences, keyIDs, chosenFor, unresolved); err != nil {
				return none, err
			}
		}
		revision, objectKey, err = insertRevision(ctx, tx, scope, capture.ID, location, objectName, body, keyIDs, chosenFor)
		if err != nil {
			return none, err
		}
	case err != nil:
		return none, err
	case body.Asset.MediaType == MediaHTML:
		// The revision already exists: its stored occurrences hold the bindings carried
		// over when it was created and those people made since, so a node bound there is
		// not unresolved whatever the key lookup says now.
		if unresolved, err = dropStoredBindings(ctx, tx, revision.ID, body.Occurrences, unresolved); err != nil {
			return none, err
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return none, err
	}

	return RecordedRevision{
		Capture: capture, Revision: revision, Unresolved: unresolved,
		Location: storedLocation, ObjectKey: objectKey, Created: created,
	}, nil
}

// loadRevisionByContent finds the capture's revision with this content. The
// location it returns is the one the bytes are stored at.
func loadRevisionByContent(ctx context.Context, tx pgx.Tx, captureID, sha string) (Revision, string, string, error) {
	var revision Revision
	var location, key string
	err := tx.QueryRow(ctx, `
        select v.id::text, v.revision, v.media_type, v.content_type, v.status,
               v.fallback_screenshot_id::text, v.duration_ms, v.object_location, v.object_key,
               (select count(*) from project_visual_context_occurrences o where o.revision_id = v.id)
        from project_visual_context_asset_revisions v
        where v.capture_id = $1 and v.content_sha256 = $2`, captureID, sha,
	).Scan(&revision.ID, &revision.Revision, &revision.MediaType, &revision.ContentType, &revision.Status,
		&revision.FallbackScreenshotID, &revision.DurationMs, &location, &key, &revision.OccurrenceCount)
	return revision, location, key, err
}

func insertRevision(
	ctx context.Context, tx pgx.Tx, scope Scope,
	captureID, location, objectName string, body RevisionInput, keyIDs []string, chosenFor []*string,
) (Revision, string, error) {
	revision := Revision{
		ID:                   uuid.NewString(),
		MediaType:            body.Asset.MediaType,
		ContentType:          body.Asset.ContentType,
		Status:               "upload_pending",
		FallbackScreenshotID: body.FallbackScreenshotID,
		DurationMs:           body.Asset.DurationMs,
	}
	objectKey := fmt.Sprintf("visual-context/%s/%s/captures/%s/%s/%s",
		scope.OrganizationID, scope.ProjectID, captureID, revision.ID, objectName)
	err := tx.QueryRow(ctx, `
        insert into project_visual_context_asset_revisions (
            id, organization_id, project_id, capture_id, revision, media_type, content_type,
            content_sha256, byte_size, object_location, object_key, status,
            fallback_screenshot_id, duration_ms, created_by_user_id
        )
        select $1, $2, $3, $4,
               coalesce((select max(revision) from project_visual_context_asset_revisions where capture_id = $4), 0) + 1,
               $5, $6, $7, $8, $9, $10, 'upload_pending', $11, $12, $13
        returning revision`,
		revision.ID, scope.OrganizationID, scope.ProjectID, captureID, body.Asset.MediaType, body.Asset.ContentType,
		body.Asset.ContentSHA256, body.Asset.ByteSize, location, objectKey,
		body.FallbackScreenshotID, body.Asset.DurationMs, scope.UserID,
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
			uuid.NewString(), scope.OrganizationID, scope.ProjectID, revision.ID, keyIDs[i], len(rows),
			occurrenceKindForMedia[body.Asset.MediaType],
			left, top, width, height, occurrence.NodeID, occurrence.StartMs, occurrence.EndMs, chosenFor[i],
		})
	}
	if len(rows) > 0 {
		_, err = tx.CopyFrom(ctx, pgx.Identifier{"project_visual_context_occurrences"}, []string{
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

// carryOverBindings keeps the choices people made in the Screenshots library.
// An HTML occurrence the import could not resolve is bound to the string the capture's
// latest ready revision binds to the same node, when that node showed the same key and
// named the same file there. When the occurrence names a file, a binding the import made
// is carried only while its string is still in that file; a person's choice is carried
// whatever file its string is in, since they chose it for this node and file.
// It fills keyIDs, records in chosenFor the node key a carried choice was made for (the
// chosen string can have another key) and returns the occurrences still unresolved.
func carryOverBindings(
	ctx context.Context, tx pgx.Tx, captureID string, occurrences []Occurrence,
	keyIDs []string, chosenFor []*string, unresolved []UnresolvedKey,
) ([]UnresolvedKey, error) {
	if len(unresolved) == 0 {
		return unresolved, nil
	}
	rows, err := tx.Query(ctx, `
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
	remaining := make([]UnresolvedKey, 0, len(unresolved))
	for _, entry := range unresolved {
		occurrence := occurrences[entry.Index]
		if occurrence.NodeID != nil {
			value, ok := chosen[[2]string{*occurrence.NodeID, occurrence.Key}]
			// A node that now names another file refers to another string.
			if ok && !jobwrite.SameOptionalString(value.nodeSourcePath, occurrence.SourcePath) {
				ok = false
			}
			// The import's binding must still be in the file the node names.
			if ok && !value.manual && occurrence.SourcePath != nil &&
				!jobwrite.SameOptionalString(value.stringSourcePath, occurrence.SourcePath) {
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

// dropStoredBindings removes from unresolved the HTML occurrences whose node
// the stored revision already binds to a string.
func dropStoredBindings(
	ctx context.Context, tx pgx.Tx, revisionID string, occurrences []Occurrence,
	unresolved []UnresolvedKey,
) ([]UnresolvedKey, error) {
	if len(unresolved) == 0 {
		return unresolved, nil
	}
	rows, err := tx.Query(ctx, `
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
	remaining := make([]UnresolvedKey, 0, len(unresolved))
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

// resolveOccurrenceKeys loads the branch's strings with the requested keys and
// binds each occurrence to one of them.
func (s Store) resolveOccurrenceKeys(
	ctx context.Context, scope Scope,
	occurrences []Occurrence,
) ([]string, []UnresolvedKey, error) {
	refs := make([]keyRef, len(occurrences))
	keys := make([]string, 0, len(occurrences))
	seen := map[string]struct{}{}
	for i, occurrence := range occurrences {
		refs[i] = keyRef{key: occurrence.Key, sourcePath: occurrence.SourcePath}
		if _, ok := seen[occurrence.Key]; !ok {
			seen[occurrence.Key] = struct{}{}
			keys = append(keys, occurrence.Key)
		}
	}
	candidates := map[string][]keyCandidate{}
	if len(keys) > 0 {
		rows, err := s.Pool.Query(ctx, `
            select k.id::text, k.key, f.source_path
            from project_translation_keys k
            left join repository_source_files f on f.id = k.repository_source_file_id
            where k.organization_id = $1 and k.project_id = $2 and k.branch_name = $3
              and k.key = any($4::text[])
            order by f.source_path, k.id`,
			scope.OrganizationID, scope.ProjectID, scope.Branch, keys,
		)
		if err != nil {
			return nil, nil, err
		}
		defer rows.Close()
		for rows.Next() {
			var key string
			var candidate keyCandidate
			if err := rows.Scan(&candidate.id, &key, &candidate.sourcePath); err != nil {
				return nil, nil, err
			}
			candidates[key] = append(candidates[key], candidate)
		}
		if err := rows.Err(); err != nil {
			return nil, nil, err
		}
	}
	resolved, unresolved := resolveKeyRefs(refs, candidates)
	return resolved, unresolved, nil
}
