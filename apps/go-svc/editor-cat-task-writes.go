package main

import (
	"context"
	"fmt"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/taskaudience"
)

// Translators work through tasks. A person whose workspace role is translator may change a
// translation only when an open task they own covers that string in that language: a task on a
// file covers every string of the file, a task on chosen strings covers those strings. They can
// still open and read the rest of a project they reach. Managers, reviewers, developers and
// admins keep project-wide edit.

// writesOnlyThroughTasks reports whether the actor's translation writes are held to their open
// tasks.
func (a editorCatActor) writesOnlyThroughTasks() bool {
	return a.role == "translator"
}

func outsideAssignedTaskFailure() error {
	return editorCatFailure(403, "outside_assigned_task",
		"This string is not part of an open task of yours in this language")
}

// translatorTaskKeysSQL selects, by id, which of the keys in $5 (a uuid array) an open task
// owned by the user ($3) covers in the language ($4), in the organization ($1) and project ($2).
// It reads the person's open tasks once, however many keys it is asked about: an editor queue
// asks about a whole page.
func translatorTaskKeysSQL() string {
	return fmt.Sprintf(`with open_task as (
            select j.id from jobs j
            where j.organization_id = $1 and j.project_id = $2 and j.owner_user_id = $3::uuid
                and %[1]s
                and (j.assignee_type is null or j.assignee_type <> 'agent')
                and not exists (select 1 from external_job_details x where x.job_id = j.id)
                and exists (
                    select 1 from jsonb_array_elements_text(coalesce(j.input_payload->'targetLocales', '[]'::jsonb)) tl(locale)
                    where lower(replace(btrim(tl.locale), '_', '-')) = lower(replace(btrim($4::text), '_', '-')))
        )
        select jk.translation_key_id::text
        from translation_job_keys jk
        join open_task on open_task.id = jk.job_id
        where jk.translation_key_id = any($5::uuid[])
        union
        select wk.id::text
        from open_task
        join jobs j on j.id = open_task.id
        %[2]s
        join project_translation_keys wk on wk.repository_source_file_id = sf.id
        where wk.id = any($5::uuid[])
            and coalesce(j.input_payload->>'sourceFileId', '') <> ''`,
		taskaudience.FileTaskStepSQL(false), taskFileJoinSQL)
}

// translatorTaskKeyIDs returns which of the keys an open task the actor owns covers in the
// language, by canonical id. Every key is allowed for an actor whose writes are not held to
// tasks.
func translatorTaskKeyIDs(ctx context.Context, db dictionaryDB, actor editorCatActor, projectID, locale string, keyIDs []string) (map[string]bool, error) {
	allowed := make(map[string]bool, len(keyIDs))
	ids := make([]string, 0, len(keyIDs))
	for _, id := range keyIDs {
		canonical := canonicalEditorCatID(id)
		if !actor.writesOnlyThroughTasks() {
			allowed[canonical] = true
			continue
		}
		if isUUID36(canonical) {
			ids = append(ids, canonical)
		}
	}
	if len(ids) == 0 {
		return allowed, nil
	}
	rows, err := db.Query(ctx, translatorTaskKeysSQL(),
		actor.organizationID, projectID, actor.userID, locale, ids)
	if err != nil {
		return nil, fmt.Errorf("read translator task strings: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, fmt.Errorf("scan translator task strings: %w", err)
		}
		allowed[canonicalEditorCatID(id)] = true
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read translator task strings: %w", err)
	}
	return allowed, nil
}

// requireTranslatorTaskKeys refuses a write unless an open task the actor owns covers every key
// in the language.
func requireTranslatorTaskKeys(ctx context.Context, db dictionaryDB, actor editorCatActor, projectID, locale string, keyIDs []string) error {
	if !actor.writesOnlyThroughTasks() {
		return nil
	}
	allowed, err := translatorTaskKeyIDs(ctx, db, actor, projectID, locale, keyIDs)
	if err != nil {
		return err
	}
	for _, id := range keyIDs {
		if !allowed[canonicalEditorCatID(id)] {
			return outsideAssignedTaskFailure()
		}
	}
	return nil
}

// holdTranslatorSaveToTasks refuses a save whose own string is outside the actor's open tasks in
// the language, and drops the identical copies of it that are outside them: a save to a group
// changes only the copies the person may change.
func holdTranslatorSaveToTasks(ctx context.Context, db dictionaryDB, actor editorCatActor, projectID, locale, keyID string, keyIDs []string) ([]string, error) {
	if !actor.writesOnlyThroughTasks() {
		return keyIDs, nil
	}
	allowed, err := translatorTaskKeyIDs(ctx, db, actor, projectID, locale, append([]string{keyID}, keyIDs...))
	if err != nil {
		return nil, err
	}
	if !allowed[canonicalEditorCatID(keyID)] {
		return nil, outsideAssignedTaskFailure()
	}
	kept := make([]string, 0, len(keyIDs))
	for _, id := range keyIDs {
		if allowed[canonicalEditorCatID(id)] {
			kept = append(kept, id)
		}
	}
	return kept, nil
}

// attachOutsideTask marks, for a translator, the queue's strings that no open task of theirs
// covers in the queue's language, so the editor shows them read-only before anyone types. Saves
// are refused for them all the same. A whole-file row (an image, video, Office or document file
// edited as one piece) is not a string: its id is the source file's, so it is left as it is.
func (api *editorCatAPI) attachOutsideTask(r *http.Request, actor editorCatActor, project editorCatProject, queue *editorCatQueueFile) error {
	if !actor.writesOnlyThroughTasks() || !queue.CanEditTranslations || len(queue.Segments) == 0 {
		return nil
	}
	ids := make([]string, 0, len(queue.Segments))
	for _, segment := range queue.Segments {
		if id := canonicalEditorCatID(segment.ExternalStringID); isEditorCatStringSegment(segment) && isUUID36(id) {
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	allowed, err := translatorTaskKeyIDs(r.Context(), api.pool, actor, project.ID, queue.TargetLocale, ids)
	if err != nil {
		return err
	}
	for i, segment := range queue.Segments {
		if id := canonicalEditorCatID(segment.ExternalStringID); isEditorCatStringSegment(segment) && isUUID36(id) && !allowed[id] {
			outside := true
			queue.Segments[i].OutsideTask = &outside
		}
	}
	return nil
}

// isEditorCatStringSegment reports whether a queue segment is a translation key: plain text or a
// URL-backed image or video. Whole-file rows carry their file's kind instead.
func isEditorCatStringSegment(segment editorCatSegment) bool {
	if segment.ContentKind == nil {
		return true
	}
	switch *segment.ContentKind {
	case "", string(editorCatKindText), "image_url", "video_url":
		return true
	}
	return false
}
