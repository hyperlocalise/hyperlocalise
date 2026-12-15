// Package nativejob holds the rules for native jobs that go-svc and the public API share: how many a
// workspace may make, which strings a task may hold, the source file version a job is tied to, and what
// Reports records when a job ends. The web app keeps the same rules in src/lib/projects/jobs.
package nativejob

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// One string, one person, per step and language: the web app's task-overlap.ts. A task for people
// (translate, post-edit or proofread) may not hold strings that another unfinished task of the same
// step and language in the project already holds. Keep the rule in step with that file.

// StringsInActiveTaskCode is the web app's STRINGS_IN_ACTIVE_TASK_CODE.
const StringsInActiveTaskCode = "strings_in_active_task"

// StringsInActiveTaskMessage is the web app's stringsInActiveTaskError message.
const StringsInActiveTaskMessage = "Some of these strings are already in an unfinished task for the same step and language. Finish or cancel that task first."

// maxConflictingTasks is the web app's MAX_CONFLICTING_TASKS.
const maxConflictingTasks = 20

// StringsInActiveTaskError names the unfinished tasks a new task clashes with.
type StringsInActiveTaskError struct{ JobIDs []string }

func (e StringsInActiveTaskError) Error() string { return StringsInActiveTaskCode }

// TaskStepSQL is the step of a task for people (the row job): translate, edit or proofread, or null.
func TaskStepSQL(job string) string {
	return fmt.Sprintf(`(case
    when %[1]s.kind = 'proofread' then case
      when coalesce(%[1]s.input_payload -> 'metadata' ->> 'workflowTaskStep', '') = 'edit'
        then 'edit' else 'proofread' end
    when %[1]s.kind = 'translation'
      and coalesce(%[1]s.input_payload -> 'metadata' ->> 'workflowTaskStep', '') = 'translate'
      then 'translate'
    end)`, job)
}

// targetLocalesSQL is a job's target languages (the row job), canonical, as a one-column table.
func targetLocalesSQL(job, alias string) string {
	return fmt.Sprintf(`(select lower(replace(%[2]s.locale, '_', '-')) as locale
    from jsonb_array_elements_text(case
      when jsonb_typeof(%[1]s.input_payload -> 'targetLocales') = 'array'
      then %[1]s.input_payload -> 'targetLocales' else '[]'::jsonb end) %[2]s(locale))`, job, alias)
}

// taskFilesSQL is the project files a task on a file was made for (the row job), as a table.
func taskFilesSQL(job, alias string) string {
	return fmt.Sprintf(`(select %[2]sv.repository_source_file_id as file_id
    from translation_job_details %[2]sd
    join repository_source_file_versions %[2]sv on %[2]sv.id = %[2]sd.source_file_version_id
    where %[2]sd.job_id = %[1]s.id)`, job, alias)
}

// keysInFilesSQL is whether the strings the task holder was given include one of the file of the
// task file.
func keysInFilesSQL(holder, file, alias string) string {
	return fmt.Sprintf(`exists (
    select 1 from translation_job_keys %[3]sk
    join project_translation_keys %[3]sp on %[3]sp.id = %[3]sk.translation_key_id
    where %[3]sk.job_id = %[1]s.id
      and %[3]sp.repository_source_file_id in (select file_id from %[4]s %[3]sff))`,
		holder, file, alias, taskFilesSQL(file, alias+"f"))
}

// taskClashSQL is the clash rule between the task n and another job o, both rows of jobs.
// Jobs in n's own chain (after_job_id), earlier or later, never clash: a second proofread after
// the first works the same strings on purpose, and only opens once the first is done. Later jobs
// matter when strings are added to a task that already has one chained after it.
var taskClashSQL = `o.status in ('queued', 'running', 'waiting_for_review')
      and o.id not in (
        with recursive earlier(id, depth) as (
          select n.after_job_id, 1 where n.after_job_id is not null
          union all
          select j.after_job_id, e.depth + 1 from jobs j join earlier e on j.id = e.id
          where j.after_job_id is not null and e.depth < 50
        )
        select id from earlier
      )
      and o.id not in (
        with recursive later(id, depth) as (
          select j.id, 1 from jobs j where j.after_job_id = n.id
          union all
          select j.id, l.depth + 1 from jobs j join later l on j.after_job_id = l.id
          where l.depth < 50
        )
        select id from later
      )
      and (o.assignee_type is null or o.assignee_type <> 'agent')
      and not exists (select 1 from external_job_details ox where ox.job_id = o.id)
      and ` + TaskStepSQL("o") + ` = ` + TaskStepSQL("n") + `
      and exists (
        select 1 from ` + targetLocalesSQL("o", "ol") + ` olc
        join ` + targetLocalesSQL("n", "nl") + ` nlc on nlc.locale = olc.locale
      )
      and (
        exists (
          select 1 from translation_job_keys nk
          join translation_job_keys tok on tok.translation_key_id = nk.translation_key_id
          where nk.job_id = n.id and tok.job_id = o.id
        )
        or exists (
          select 1 from ` + taskFilesSQL("n", "tnf") + ` tnff
          join ` + taskFilesSQL("o", "tof") + ` toff on toff.file_id = tnff.file_id
        )
        or ` + keysInFilesSQL("n", "o", "kn") + `
        or ` + keysInFilesSQL("o", "n", "ko") + `
        or (
          coalesce(n.input_payload ->> 'sourceFileId', '') <> ''
          and n.input_payload ->> 'sourceFileId' = o.input_payload ->> 'sourceFileId'
          and coalesce(nullif(n.input_payload ->> 'branch', ''), 'main')
            = coalesce(nullif(o.input_payload ->> 'branch', ''), 'main')
        )
      )`

var tasksSharingStringsSQL = `SELECT o.id
    FROM jobs n
    JOIN jobs o ON o.organization_id = n.organization_id AND o.project_id = n.project_id
      AND o.id <> n.id
    WHERE n.id = $1 AND n.organization_id = $2
      AND ` + taskClashSQL + `
    ORDER BY o.created_at, o.id
    LIMIT ` + fmt.Sprint(maxConflictingTasks)

// RefuseTaskSharingStrings returns StringsInActiveTaskError when the task jobID, already written
// in tx, clashes with another unfinished task. It first takes the web app's per-project task lock
// (lockProjectTasks in task-overlap.ts), so two tasks made at once cannot both pass.
func RefuseTaskSharingStrings(ctx context.Context, tx pgx.Tx, organizationID, projectID, jobID string) error {
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`,
		"task-strings:"+projectID); err != nil {
		return fmt.Errorf("lock project tasks: %w", err)
	}
	rows, err := tx.Query(ctx, tasksSharingStringsSQL, jobID, organizationID)
	if err != nil {
		return fmt.Errorf("find tasks sharing strings: %w", err)
	}
	jobIDs, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return fmt.Errorf("read tasks sharing strings: %w", err)
	}
	if len(jobIDs) > 0 {
		return StringsInActiveTaskError{JobIDs: jobIDs}
	}
	return nil
}
