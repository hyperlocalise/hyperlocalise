package main

import (
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/jackc/pgx/v5"
)

// deleteCommentsOfStrings deletes the comments people wrote on several strings in one language, for
// good, or only the threads that are resolved. Queries stay, those written as comments before
// queries had a page of their own included. A merged row's other copies keep their comments,
// because the Comments panel doesn't show them. `deletedCount` counts replies too.
func (api *editorCatAPI) deleteCommentsOfStrings(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.CanManageSegments() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body struct {
		SourcePath        string   `json:"sourcePath"`
		TargetLocale      string   `json:"targetLocale"`
		ExternalStringIDs []string `json:"externalStringIds"`
		// OnlyResolved has to be there, so that a request that forgets it does not delete open threads.
		OnlyResolved *bool `json:"onlyResolved"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	targetLocale := trimEditorCat(body.TargetLocale)
	ids := uniqueEditorCatIDs(body.ExternalStringIDs, editorCatMaxHiddenBatch)
	if targetLocale == "" || len(ids) == 0 || body.OnlyResolved == nil {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	ctx := r.Context()
	var deletedCount int
	var stringIDs []string
	err := synctag.InTx(ctx, api.Pool, synctag.UserOrSystem(actor.UserID), func(tx pgx.Tx) error {
		if err := contenteditor.LockKeys(ctx, tx, actor, project, ids); err != nil {
			return err
		}
		if err := contenteditor.RejectProtectedKeys(ctx, tx, project.ID, ids); err != nil {
			return err
		}
		scope, args := "", []any{actor.OrganizationID, project.ID, ids, targetLocale, *body.OnlyResolved}
		if !isEditorCatAllFiles(body.SourcePath) {
			args = append(args, trimEditorCat(body.SourcePath))
			scope = editorCatSourcePathScopeSQL("k", 6)
		}
		// Only a thread's first comment is resolved. Its replies go with it.
		rows, err := tx.Query(ctx, `
            with threads as (
                select c.id from project_translation_comments c
                join project_translation_keys k on k.id = c.translation_key_id
                where c.organization_id=$1 and c.project_id=$2 and c.translation_key_id = any($3::uuid[])
                    and c.target_locale=$4 and c.type='comment' and c.parent_id is null
                    and (not $5::boolean or c.resolved_at is not null)`+scope+`
                for update of c
            )
            delete from project_translation_comments c
            where c.translation_key_id = any($3::uuid[])
                and (c.id in (select id from threads) or c.parent_id in (select id from threads))
            returning c.id::text, c.translation_key_id::text`, args...)
		if err != nil {
			return err
		}
		var commentIDs []string
		seen := map[string]bool{}
		var commentID, stringID string
		if _, err := pgx.ForEachRow(rows, []any{&commentID, &stringID}, func() error {
			commentIDs = append(commentIDs, commentID)
			if !seen[stringID] {
				seen[stringID] = true
				stringIDs = append(stringIDs, stringID)
			}
			return nil
		}); err != nil {
			return err
		}
		deletedCount = len(commentIDs)
		if deletedCount == 0 {
			return nil
		}
		// A notification for someone who opens the string from their task belongs to that task, so it
		// does not go with the comment, whose words it quotes.
		_, err = tx.Exec(ctx, `
            delete from issue_notifications n
            using jobs j
            where j.organization_id=$1 and j.project_id=$2 and n.job_id = j.id
                and n.payload->>'commentId' = any($3::text[])`,
			actor.OrganizationID, project.ID, commentIDs)
		return err
	})
	if err != nil {
		return nil, 0, err
	}
	if deletedCount > 0 {
		api.RecordSegmentActivity(r, actor, project, editorCatSegmentActivity{
			EventType:    "string_segment_comments_deleted",
			SegmentID:    stringIDs[0],
			SegmentIDs:   stringIDs,
			SourcePath:   trimEditorCat(body.SourcePath),
			TargetLocale: targetLocale,
			ItemCount:    len(stringIDs),
		})
	}
	return map[string]any{"deletedCount": deletedCount}, 200, nil
}
