package main

import (
	"net/http"
	"strconv"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/jackc/pgx/v5"
)

// setSourceApproved approves the source text of strings before they are translated, or sends it back
// to review. Only a project that asks for the review has it (internal/sourcereview), and the roles
// that may change source text give it. With `group`, the one string's identical copies in that scope
// follow it, as a save in a grouped queue does.
//
// An approval is of the text the person read, so it names that text for each string in
// `sourceTexts`. A string whose text has changed since then stays as it is and is answered in
// `changedIds`. Taking an approval back names the one it is about by its time, `approvedAt`, so that
// an approval given before it, after it or by someone else stays.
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
		SourceTexts       []string                      `json:"sourceTexts"`
		IsApproved        bool                          `json:"isApproved"`
		ApprovedAt        string                        `json:"approvedAt"`
		Group             *contenteditor.SaveGroupScope `json:"group"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	ids := uniqueEditorCatIDs(body.ExternalStringIDs, editorCatMaxHiddenBatch)
	invalid := editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	if len(ids) == 0 || (body.Group != nil && (!body.IsApproved || len(ids) != 1 || trimEditorCat(body.Group.SourcePath) == "")) {
		return nil, 0, invalid
	}
	readTexts := make(map[string]string, len(ids))
	if body.IsApproved {
		if len(body.SourceTexts) != len(body.ExternalStringIDs) {
			return nil, 0, invalid
		}
		for i, id := range body.ExternalStringIDs {
			readTexts[canonicalEditorCatID(id)] = body.SourceTexts[i]
		}
	} else if _, err := time.Parse(time.RFC3339Nano, body.ApprovedAt); err != nil {
		return nil, 0, invalid
	}
	ctx := r.Context()
	updated, changed := []string{}, []string{}
	var approvedAt *string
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
			// The copies share the row's text, so the text read there is the one read for each.
			for _, id := range copies {
				readTexts[canonicalEditorCatID(id)] = readTexts[ids[0]]
			}
			ids = copies
		}
		if err := contenteditor.LockKeys(ctx, tx, actor, project, ids); err != nil {
			return err
		}
		if err := contenteditor.RejectProtectedKeys(ctx, tx, project.ID, ids); err != nil {
			return err
		}
		scope, args := "", []any{actor.OrganizationID, project.ID, ids, actor.UserID}
		if !isEditorCatAllFiles(body.SourcePath) {
			args = append(args, trimEditorCat(body.SourcePath))
			scope = editorCatSourcePathScopeSQL("k", 5)
		}
		if !body.IsApproved {
			args = append(args, body.ApprovedAt)
			rows, err := tx.Query(ctx, `update project_translation_keys k
            set source_approved_at=null, source_approved_by_user_id=null, updated_at=now()
            where k.organization_id=$1 and k.project_id=$2 and k.id = any($3::uuid[])
                and k.source_approved_by_user_id=$4 and k.source_approved_at=$`+strconv.Itoa(len(args))+`::timestamptz`+scope+`
            returning k.id::text`, args...)
			if err != nil {
				return err
			}
			updated, err = pgx.CollectRows(rows, pgx.RowTo[string])
			return err
		}
		texts := make([]string, len(ids))
		for i, id := range ids {
			texts[i] = readTexts[canonicalEditorCatID(id)]
		}
		// Spaces around the text don't count, as in the trigger that takes an approval back.
		args = append(args, texts)
		rows, err := tx.Query(ctx, `with waiting as (
                select k.id, btrim(k.source_text, E' \t\r\n') = btrim(read.source_text, E' \t\r\n') as is_read
                from unnest($3::uuid[], $`+strconv.Itoa(len(args))+`::text[]) as read(id, source_text)
                join project_translation_keys k on k.id=read.id
                where k.organization_id=$1 and k.project_id=$2 and `+sourcereview.UnapprovedSQL("k")+scope+`
            ), approved as (
                update project_translation_keys k
                set source_approved_at=now(), source_approved_by_user_id=$4, updated_at=now()
                from waiting where k.id=waiting.id and waiting.is_read
                returning k.id
            )
            select waiting.id::text, waiting.is_read, to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
            from waiting order by waiting.id`, args...)
		if err != nil {
			return err
		}
		var id, at string
		var isRead bool
		_, err = pgx.ForEachRow(rows, []any{&id, &isRead, &at}, func() error {
			if !isRead {
				changed = append(changed, id)
				return nil
			}
			updated = append(updated, id)
			approvedAt = &at
			return nil
		})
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
	return map[string]any{
		"updatedCount": len(updated), "updatedIds": updated, "changedIds": changed,
		"isApproved": body.IsApproved, "approvedAt": approvedAt,
	}, 200, nil
}
