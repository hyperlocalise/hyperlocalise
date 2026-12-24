package main

import (
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/jackc/pgx/v5"
)

// setSourceApproved approves the source text of strings before they are translated, or sends it back
// to review. Only a project that asks for the review has it (internal/sourcereview), and the roles
// that may change source text give it. With `group`, the one string's identical copies in that scope
// follow it, as a save in a grouped queue does.
func (api *editorCatAPI) setSourceApproved(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.CanEditSourceText() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body struct {
		SourcePath        string                        `json:"sourcePath"`
		ExternalStringIDs []string                      `json:"externalStringIds"`
		IsApproved        bool                          `json:"isApproved"`
		Group             *contenteditor.SaveGroupScope `json:"group"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	ids := uniqueEditorCatIDs(body.ExternalStringIDs, editorCatMaxHiddenBatch)
	if len(ids) == 0 || (body.Group != nil && (len(ids) != 1 || trimEditorCat(body.Group.SourcePath) == "")) {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	ctx := r.Context()
	var updated []string
	err := synctag.InTx(ctx, api.Pool, synctag.UserOrSystem(actor.UserID), func(tx pgx.Tx) error {
		var required bool
		if err := tx.QueryRow(ctx, `select source_review_required from projects where id=$1 and organization_id=$2`,
			project.ID, actor.OrganizationID).Scan(&required); err != nil {
			return err
		}
		if !required {
			return editorCatFailure(409, "source_review_off", "This project does not review source text before translation")
		}
		if body.Group != nil {
			copies, err := api.GroupOccurrenceIDs(r, actor, project, ids[0], *body.Group, tx)
			if err != nil {
				return err
			}
			ids = copies
		}
		if err := contenteditor.LockKeys(ctx, tx, actor, project, ids); err != nil {
			return err
		}
		if err := contenteditor.RejectProtectedKeys(ctx, tx, project.ID, ids); err != nil {
			return err
		}
		sql := `update project_translation_keys k
            set source_approved_at=now(), source_approved_by_user_id=$4, updated_at=now()
            where k.organization_id=$1 and k.project_id=$2 and k.id = any($3::uuid[]) and ` + sourcereview.UnapprovedSQL("k")
		if !body.IsApproved {
			sql = `update project_translation_keys k
            set source_approved_at=null, source_approved_by_user_id=null, updated_at=now()
            where k.organization_id=$1 and k.project_id=$2 and k.id = any($3::uuid[])
                and k.source_approved_at is not null and $4::uuid is not null`
		}
		args := []any{actor.OrganizationID, project.ID, ids, actor.UserID}
		if !isEditorCatAllFiles(body.SourcePath) {
			args = append(args, trimEditorCat(body.SourcePath))
			sql += editorCatSourcePathScopeSQL("k", 5)
		}
		rows, err := tx.Query(ctx, sql+` returning k.id::text`, args...)
		if err != nil {
			return err
		}
		updated, err = pgx.CollectRows(rows, pgx.RowTo[string])
		return err
	})
	if err != nil {
		return nil, 0, err
	}
	if len(updated) > 0 {
		eventType := "string_segment_source_approved"
		if !body.IsApproved {
			eventType = "string_segment_source_review_requested"
		}
		api.RecordSegmentActivity(r, actor, project, editorCatSegmentActivity{
			EventType:  eventType,
			SegmentID:  updated[0],
			SegmentIDs: updated,
			SourcePath: trimEditorCat(body.SourcePath),
			ItemCount:  len(updated),
		})
	}
	return map[string]any{"updatedCount": len(updated), "isApproved": body.IsApproved}, 200, nil
}
