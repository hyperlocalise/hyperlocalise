package main

import (
	"encoding/json"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/jackc/pgx/v5"
)

const editorCatMaxCharacterLimit = 100_000

// setMaxLengths gives several strings the same character limit, or removes it with a null
// `maxLength`. The field must be there, so that a request that forgets it removes nothing. With
// `group`, the one string's identical copies in that scope get the limit too.
func (api *editorCatAPI) setMaxLengths(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.CanManageSegments() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body struct {
		SourcePath        string                        `json:"sourcePath"`
		ExternalStringIDs []string                      `json:"externalStringIds"`
		MaxLength         json.RawMessage               `json:"maxLength"`
		Group             *contenteditor.SaveGroupScope `json:"group"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	invalid := editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	var limit *int
	if len(body.MaxLength) == 0 || json.Unmarshal(body.MaxLength, &limit) != nil ||
		(limit != nil && (*limit < 1 || *limit > editorCatMaxCharacterLimit)) {
		return nil, 0, invalid
	}
	ids := uniqueEditorCatIDs(body.ExternalStringIDs, editorCatMaxHiddenBatch)
	if len(ids) == 0 || (body.Group != nil && (len(ids) != 1 || trimEditorCat(body.Group.SourcePath) == "")) {
		return nil, 0, invalid
	}
	ctx := r.Context()
	var updated int64
	err := synctag.InTx(ctx, api.Pool, synctag.UserOrSystem(actor.UserID), func(tx pgx.Tx) error {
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
		scope, args := "", []any{actor.OrganizationID, project.ID, ids, limit}
		if !isEditorCatAllFiles(body.SourcePath) {
			args = append(args, trimEditorCat(body.SourcePath))
			scope = editorCatSourcePathScopeSQL("k", 5)
		}
		tag, err := tx.Exec(ctx, `update project_translation_keys k set max_length=$4, updated_at=now()
            where k.organization_id=$1 and k.project_id=$2 and k.id = any($3::uuid[])
                and k.max_length is distinct from $4::integer`+scope, args...)
		updated = tag.RowsAffected()
		return err
	})
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"updatedCount": updated, "maxLength": limit}, 200, nil
}
