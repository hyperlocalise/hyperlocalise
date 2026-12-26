package nativeproject

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// ScreenshotObject is a visual-context object (a screenshot image, a capture revision's
// bytes, its sanitized preview or its thumbnail) in object storage that nothing points at any more. The caller deletes it after the transaction commits.
type ScreenshotObject struct {
	Location string
	Key      string
}

// screenshotBranchID is the branch_id a screenshot on the branch carries: null for the
// default branch, so screenshots made before branches existed stay on main.
func screenshotBranchID(row *branchRow) any {
	if row.IsDefault {
		return nil
	}
	return row.ID
}

// moveBranchScreenshots runs inside a merge, after the target has the merged strings.
// Bindings to the source branch's strings move to the same strings on the target. The
// source branch's screenshots move to the target. A target screenshot with the same
// name is replaced the way an image replacement does it: the target row keeps its id
// and bindings and takes the branch's image, the branch's bindings win for the strings
// both bind, and the target's other bindings are flagged missing from the new image.
func moveBranchScreenshots(ctx context.Context, db DB, projectID string, source, target *branchRow, pairs branchKeyPairs) ([]ScreenshotObject, error) {
	if err := moveBranchBindings(ctx, db, projectID, pairs); err != nil {
		return nil, err
	}
	targetBranchID := screenshotBranchID(target)
	rows, err := db.Query(ctx, `
		select distinct on (coalesce(t.name, t.filename)) s.id::text, t.id::text
		from project_visual_context_screenshots s
		join project_visual_context_screenshots t
			on t.project_id = s.project_id and t.status = 'ready'
			and t.branch_id is not distinct from $3::uuid
			and coalesce(t.name, t.filename) = coalesce(s.name, s.filename)
		where s.project_id = $1 and s.branch_id = $2 and s.status = 'ready'
		order by coalesce(t.name, t.filename), s.updated_at desc, s.id, t.updated_at desc, t.id`,
		projectID, source.ID, targetBranchID)
	if err != nil {
		return nil, fmt.Errorf("find replaced screenshots: %w", err)
	}
	type pair struct{ branchID, targetID string }
	replaced, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (pair, error) {
		var p pair
		err := row.Scan(&p.branchID, &p.targetID)
		return p, err
	})
	if err != nil {
		return nil, fmt.Errorf("scan replaced screenshots: %w", err)
	}
	removed := make([]ScreenshotObject, 0, len(replaced))
	for _, p := range replaced {
		object, err := replaceScreenshotFromBranch(ctx, db, p.branchID, p.targetID)
		if err != nil {
			return nil, err
		}
		removed = append(removed, object)
	}
	if _, err := db.Exec(ctx, `
		update project_visual_context_screenshots
		set branch_id = $3::uuid, updated_at = now()
		where project_id = $1 and branch_id = $2`, projectID, source.ID, targetBranchID); err != nil {
		return nil, fmt.Errorf("move branch screenshots: %w", err)
	}
	return removed, nil
}

// moveBranchBindings points bindings at the target's string with the same key in the
// same file. A screenshot already bound to that target string keeps its own binding.
// A binding whose string the target lacks stays where it is.
func moveBranchBindings(ctx context.Context, db DB, projectID string, pairs branchKeyPairs) error {
	moved := `
		select b.id, b.screenshot_id, p.to_key_id as to_key
		from (` + branchKeyPairsSQL + `) p
		join project_visual_context_bindings b on b.translation_key_id = p.from_key_id
		where b.project_id = $3`
	if _, err := db.Exec(ctx, `
		delete from project_visual_context_bindings d
		using (`+moved+`) m
		where d.id = m.id and exists (
			select 1 from project_visual_context_bindings e
			where e.screenshot_id = m.screenshot_id and e.translation_key_id = m.to_key
		)`, pairs.from, pairs.to, projectID); err != nil {
		return fmt.Errorf("drop duplicate branch screenshot bindings: %w", err)
	}
	if _, err := db.Exec(ctx, `
		update project_visual_context_bindings b
		set translation_key_id = m.to_key, updated_at = now()
		from (`+moved+`) m
		where b.id = m.id`, pairs.from, pairs.to, projectID); err != nil {
		return fmt.Errorf("move branch screenshot bindings: %w", err)
	}
	return nil
}

func replaceScreenshotFromBranch(ctx context.Context, db DB, branchShotID, targetShotID string) (ScreenshotObject, error) {
	// The branch's markers fit the new image; the target's own marker for the same string does not.
	if _, err := db.Exec(ctx, `
		delete from project_visual_context_bindings t
		using project_visual_context_bindings s
		where t.screenshot_id = $2 and s.screenshot_id = $1
			and s.translation_key_id = t.translation_key_id`, branchShotID, targetShotID); err != nil {
		return ScreenshotObject{}, fmt.Errorf("drop replaced screenshot bindings: %w", err)
	}
	// What is left was placed on the old image: keep it, flagged, as an image replacement does.
	if _, err := db.Exec(ctx, `
		update project_visual_context_bindings
		set missing_from_image = true, updated_at = now()
		where screenshot_id = $1`, targetShotID); err != nil {
		return ScreenshotObject{}, fmt.Errorf("flag replaced screenshot bindings: %w", err)
	}
	if _, err := db.Exec(ctx, `
		update project_visual_context_bindings
		set screenshot_id = $2, updated_at = now()
		where screenshot_id = $1`, branchShotID, targetShotID); err != nil {
		return ScreenshotObject{}, fmt.Errorf("move branch screenshot bindings: %w", err)
	}
	var old ScreenshotObject
	var oldStoredFileID *string
	if err := db.QueryRow(ctx, `
		select object_location, object_key, stored_file_id
		from project_visual_context_screenshots where id = $1`, targetShotID,
	).Scan(&old.Location, &old.Key, &oldStoredFileID); err != nil {
		return ScreenshotObject{}, fmt.Errorf("load replaced screenshot: %w", err)
	}
	// The branch row goes first: its object key is unique and the target takes it over.
	var image struct {
		storedFileID                         *string
		location, key, filename, contentType string
		width, height                        *int
	}
	if err := db.QueryRow(ctx, `
		delete from project_visual_context_screenshots where id = $1
		returning stored_file_id, object_location, object_key, filename, content_type, width, height`,
		branchShotID,
	).Scan(&image.storedFileID, &image.location, &image.key, &image.filename, &image.contentType, &image.width, &image.height); err != nil {
		return ScreenshotObject{}, fmt.Errorf("remove branch screenshot: %w", err)
	}
	if _, err := db.Exec(ctx, `
		update project_visual_context_screenshots
		set stored_file_id = $2, object_location = $3, object_key = $4, filename = $5,
			content_type = $6, width = $7, height = $8, updated_at = now()
		where id = $1`,
		targetShotID, image.storedFileID, image.location, image.key, image.filename,
		image.contentType, image.width, image.height); err != nil {
		return ScreenshotObject{}, fmt.Errorf("replace screenshot image: %w", err)
	}
	if oldStoredFileID != nil {
		if _, err := db.Exec(ctx, `delete from stored_files where id = $1`, *oldStoredFileID); err != nil {
			return ScreenshotObject{}, fmt.Errorf("delete replaced screenshot file: %w", err)
		}
	}
	return old, nil
}

// deleteBranchScreenshots removes a deleted branch's own screenshots and their stored files.
func deleteBranchScreenshots(ctx context.Context, db DB, branchID string) ([]ScreenshotObject, error) {
	rows, err := db.Query(ctx, `
		delete from project_visual_context_screenshots
		where branch_id = $1
		returning object_location, object_key, stored_file_id`, branchID)
	if err != nil {
		return nil, fmt.Errorf("delete branch screenshots: %w", err)
	}
	removed := []ScreenshotObject{}
	storedFileIDs := []string{}
	for rows.Next() {
		var object ScreenshotObject
		var storedFileID *string
		if err := rows.Scan(&object.Location, &object.Key, &storedFileID); err != nil {
			rows.Close()
			return nil, err
		}
		removed = append(removed, object)
		if storedFileID != nil {
			storedFileIDs = append(storedFileIDs, *storedFileID)
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(storedFileIDs) > 0 {
		if _, err := db.Exec(ctx, `delete from stored_files where id = any($1::text[])`, storedFileIDs); err != nil {
			return nil, fmt.Errorf("delete branch screenshot files: %w", err)
		}
	}
	captureObjects, err := deleteBranchCaptures(ctx, db, branchID)
	if err != nil {
		return nil, err
	}
	return append(removed, captureObjects...), nil
}

// deleteBranchCaptures removes a deleted branch's visual context captures and returns the
// bytes of their revisions. Occurrences go with the revisions.
func deleteBranchCaptures(ctx context.Context, db DB, branchID string) ([]ScreenshotObject, error) {
	removed, err := deleteScans(ctx, db, `c.branch_id = $1`, branchID)
	if err != nil {
		return nil, err
	}
	rows, err := db.Query(ctx, `
		delete from project_visual_context_asset_revisions v
		using project_visual_context_captures c
		where v.capture_id = c.id and c.branch_id = $1
		returning v.object_location, v.object_key, v.preview_object_key, v.thumbnail_object_key`, branchID)
	if err != nil {
		return nil, fmt.Errorf("delete branch capture revisions: %w", err)
	}
	// An HTML revision also has its sanitized preview and thumbnail next to the upload.
	objects, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) ([]ScreenshotObject, error) {
		var location, key string
		var previewKey, thumbnailKey *string
		if err := row.Scan(&location, &key, &previewKey, &thumbnailKey); err != nil {
			return nil, err
		}
		found := []ScreenshotObject{{Location: location, Key: key}}
		for _, extra := range []*string{previewKey, thumbnailKey} {
			if extra != nil {
				found = append(found, ScreenshotObject{Location: location, Key: *extra})
			}
		}
		return found, nil
	})
	if err != nil {
		return nil, fmt.Errorf("scan branch capture revisions: %w", err)
	}
	for _, found := range objects {
		removed = append(removed, found...)
	}
	if _, err := db.Exec(ctx, `delete from project_visual_context_captures where branch_id = $1`, branchID); err != nil {
		return nil, fmt.Errorf("delete branch captures: %w", err)
	}
	return removed, nil
}

// DeleteCaptureScans removes the string scans of a capture's videos and returns the uploaded
// frames for the caller to delete after the commit.
func DeleteCaptureScans(ctx context.Context, db DB, organizationID, projectID, captureID string) ([]ScreenshotObject, error) {
	return deleteScans(ctx, db, `c.organization_id = $1 and c.project_id = $2 and c.id = $3`, organizationID, projectID, captureID)
}

func deleteScans(ctx context.Context, db DB, where string, args ...any) ([]ScreenshotObject, error) {
	rows, err := db.Query(ctx, `
		delete from project_visual_context_video_scans s
		using project_visual_context_asset_revisions v
		join project_visual_context_captures c on c.id = v.capture_id
		where s.revision_id = v.id and `+where+`
		returning s.object_location, s.object_key`, args...)
	if err != nil {
		return nil, fmt.Errorf("delete video scans: %w", err)
	}
	frames, err := pgx.CollectRows(rows, pgx.RowToStructByPos[ScreenshotObject])
	if err != nil {
		return nil, fmt.Errorf("read deleted video scans: %w", err)
	}
	return frames, nil
}
