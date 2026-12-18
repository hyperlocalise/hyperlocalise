package main

import (
	"context"
	"fmt"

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

// translatorOpenTaskCoversKeySQL matches when an open task owned by the user covers the key
// (aliased want.id) in the language. The arguments are the positions of the organization id,
// project id, user id and language.
func translatorOpenTaskCoversKeySQL(organizationArg, projectArg, userArg, localeArg int) string {
	return fmt.Sprintf(`exists (
            select 1 from (
                select j.id from jobs j
                where j.organization_id = $%[1]d and j.project_id = $%[2]d and j.owner_user_id = $%[3]d::uuid
                    and %[5]s
                    and (j.assignee_type is null or j.assignee_type <> 'agent')
                    and not exists (select 1 from external_job_details x where x.job_id = j.id)
                    and exists (
                        select 1 from jsonb_array_elements_text(coalesce(j.input_payload->'targetLocales', '[]'::jsonb)) tl(locale)
                        where lower(replace(btrim(tl.locale), '_', '-')) = lower(replace(btrim($%[4]d::text), '_', '-')))
            ) open_task
            where exists (select 1 from translation_job_keys jk
                    where jk.job_id = open_task.id and jk.translation_key_id = want.id)
                or exists (
                    select 1 from jobs j
                    %[6]s
                    join project_translation_keys wk on wk.repository_source_file_id = sf.id
                    where j.id = open_task.id and wk.id = want.id
                        and coalesce(j.input_payload->>'sourceFileId', '') <> '')
        )`, organizationArg, projectArg, userArg, localeArg, taskaudience.FileTaskStepSQL(false), taskFileJoinSQL)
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
	rows, err := db.Query(ctx, `
        select want.id::text from unnest($5::uuid[]) as want(id)
        where `+translatorOpenTaskCoversKeySQL(1, 2, 3, 4),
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
