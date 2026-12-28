package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
)

// editorCatMaxSkippedStrings caps the strings an undo names as left alone. The counts cover all.
const editorCatMaxSkippedStrings = 50

// editorCatSkippedString is a translation an undo left as it was, and why: `changed` since the
// operation, `locked`, or its source text waits for approval (`source_review`).
type editorCatSkippedString struct {
	ExternalStringID string `json:"externalStringId"`
	Key              string `json:"key"`
	SourceText       string `json:"sourceText"`
	TargetLocale     string `json:"targetLocale"`
	Reason           string `json:"reason"`
}

// getOperation says how many translations an operation wrote and how many of them an undo would
// still put back, so a screen can offer Undo only where it does something. Past the undo limit
// it says only that.
func (api *editorCatAPI) getOperation(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.CanManageSegments() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	operationID := trimEditorCat(r.PathValue("operationId"))
	if operationID == "" || len(operationID) > editorCatMaxOperationIDLength {
		return nil, 0, editorCatFailure(404, "cat_operation_not_found", "Operation not found")
	}
	var written, undoable int
	if err := api.Pool.QueryRow(r.Context(), `
        with members as (
            select distinct translation_id from project_translation_revisions
            where organization_id=$1 and project_id=$2 and operation_id=$3
            limit $4
        )
        select count(*), count(*) filter (where latest.operation_id = $3)
        from members m
        cross join lateral (
            select r.operation_id from project_translation_revisions r
            where r.translation_id = m.translation_id
            order by r.created_at desc, r.id desc
            limit 1
        ) latest`,
		actor.OrganizationID, project.ID, operationID, editorCatMaxGroupSaveOccurrences+1,
	).Scan(&written, &undoable); err != nil {
		return nil, 0, fmt.Errorf("read operation: %w", err)
	}
	if written == 0 {
		return nil, 0, editorCatFailure(404, "cat_operation_not_found", "Operation not found")
	}
	return map[string]any{
		"operationId":      operationID,
		"translationCount": min(written, editorCatMaxGroupSaveOccurrences),
		"undoableCount":    min(undoable, editorCatMaxGroupSaveOccurrences),
		"tooLarge":         written > editorCatMaxGroupSaveOccurrences,
	}, 200, nil
}

// describeEditorCatSkippedStrings fills in the key and source text people know a string by.
func describeEditorCatSkippedStrings(ctx context.Context, db dictionaryDB, projectID string, skipped []editorCatSkippedString) error {
	if len(skipped) == 0 {
		return nil
	}
	ids := make([]string, len(skipped))
	for i := range skipped {
		ids[i] = skipped[i].ExternalStringID
	}
	rows, err := db.Query(ctx, `
        select id::text, key, source_text from project_translation_keys
        where project_id=$1 and id=any($2::uuid[])`, projectID, ids)
	if err != nil {
		return fmt.Errorf("read skipped strings: %w", err)
	}
	defer rows.Close()
	type described struct{ key, sourceText string }
	byID := make(map[string]described, len(ids))
	for rows.Next() {
		var id string
		var d described
		if err := rows.Scan(&id, &d.key, &d.sourceText); err != nil {
			return fmt.Errorf("scan skipped string: %w", err)
		}
		byID[id] = d
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate skipped strings: %w", err)
	}
	for i := range skipped {
		d := byID[canonicalEditorCatID(skipped[i].ExternalStringID)]
		skipped[i].Key, skipped[i].SourceText = d.key, d.sourceText
	}
	return nil
}

// insertJobUndoneEvent adds the undo to the job's history. A job deleted since has none.
func insertJobUndoneEvent(ctx context.Context, db dictionaryDB, actor editorCatActor, projectID, jobID string, restored, skipped int) error {
	payload, err := json.Marshal(map[string]int{"restoredCount": restored, "skippedCount": skipped})
	if err != nil {
		return fmt.Errorf("encode job event: %w", err)
	}
	if _, err := db.Exec(ctx, `
        insert into job_events (job_id, organization_id, actor_user_id, type, payload)
        select j.id, j.organization_id, $4, $5, $6::jsonb from jobs j
        where j.id=$1 and j.organization_id=$2 and j.project_id=$3`,
		jobID, actor.OrganizationID, projectID, actor.UserID, jobUndoneEvent, string(payload)); err != nil {
		return fmt.Errorf("record job event: %w", err)
	}
	return nil
}
