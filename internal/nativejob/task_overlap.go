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

// openTaskSQL is whether the job o is an unfinished job for people, outside the chain of n.
// Jobs in n's own chain (after_job_id), earlier or later, never count: a second proofread after
// the first works the same strings on purpose, and only opens once the first is done. Later jobs
// matter when strings are added to a task that already has one chained after it.
const openTaskSQL = `o.status in ('queued', 'running', 'waiting_for_review')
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
      and not exists (select 1 from external_job_details ox where ox.job_id = o.id)`

// openTaskOfStepSQL is whether the job o is an unfinished task for people, of the step of n.
var openTaskOfStepSQL = openTaskSQL + `
      and ` + TaskStepSQL("o") + ` = ` + TaskStepSQL("n")

// taskClashSQL is the clash rule between the task n and another job o, both rows of jobs.
var taskClashSQL = openTaskOfStepSQL + `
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
	if err := lockProjectTasks(ctx, tx, projectID); err != nil {
		return err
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

// skipStringsInOpenTasksSQL takes the job, the workspace and the languages. The rule for a string k
// left to do in the language wanted.locale goes between it and skipStringsInOpenTasksEndSQL.
var skipStringsInOpenTasksSQL = `
    with others as materialized (
      select o.id, ol.locale
      from jobs n
      join jobs o on o.organization_id = n.organization_id and o.project_id = n.project_id
        and o.id <> n.id
      cross join lateral ` + targetLocalesSQL("o", "l") + ` ol
      where n.id = $1 and n.organization_id = $2
        and ` + openTaskOfStepSQL + `
    ),
    held as (
      select tk.translation_key_id as key_id, o.locale
      from others o
      join translation_job_keys tk on tk.job_id = o.id
      union
      select fk.id, o.locale
      from others o
      join translation_job_details d on d.job_id = o.id
      join repository_source_file_versions v on v.id = d.source_file_version_id
      join project_translation_keys fk on fk.repository_source_file_id = v.repository_source_file_id
    ),
    covered as (
      select k.id
      from translation_job_keys nk
      join project_translation_keys k on k.id = nk.translation_key_id
      cross join unnest($3::text[]) as wanted(locale)
      left join held h on h.key_id = k.id and h.locale = lower(replace(wanted.locale, '_', '-'))
      where nk.job_id = $1 and `

const skipStringsInOpenTasksEndSQL = `
      group by k.id
      having bool_and(h.key_id is not null)
    ),
    skipped as (
      delete from translation_job_keys nk
      using covered c
      where nk.job_id = $1 and nk.translation_key_id = c.id
        and (select count(*) from covered)
          < (select count(*) from translation_job_keys own where own.job_id = $1)
      returning nk.translation_key_id
    )
    select count(*)::int from skipped`

// leaveOutUntranslatedSQL takes the strings that open translate tasks hold out of a task that comes
// after another job, unless that job has them too. It takes what skipStringsInOpenTasksSQL does, and
// the rule goes between it and leaveOutUntranslatedEndSQL.
var leaveOutUntranslatedSQL = `
    with others as materialized (
      select o.id, ol.locale
      from jobs n
      join jobs o on o.organization_id = n.organization_id and o.project_id = n.project_id
        and o.id <> n.id
      cross join lateral ` + targetLocalesSQL("o", "l") + ` ol
      where n.id = $1 and n.organization_id = $2
        and n.after_job_id is not null
        and ` + openTaskSQL + `
        and ` + TaskStepSQL("o") + ` = 'translate'
    ),
    held as (
      select tk.translation_key_id as key_id, o.locale
      from others o
      join translation_job_keys tk on tk.job_id = o.id
      union
      select fk.id, o.locale
      from others o
      join translation_job_details d on d.job_id = o.id
      join repository_source_file_versions v on v.id = d.source_file_version_id
      join project_translation_keys fk on fk.repository_source_file_id = v.repository_source_file_id
    ),
    early as (
      select k.id as key_id
      from translation_job_keys nk
      join jobs n on n.id = nk.job_id
      join project_translation_keys k on k.id = nk.translation_key_id
      cross join unnest($3::text[]) as wanted(locale)
      left join held h on h.key_id = k.id and h.locale = lower(replace(wanted.locale, '_', '-'))
      where nk.job_id = $1
        and not exists (
          select 1 from translation_job_keys before
          where before.job_id = n.after_job_id and before.translation_key_id = k.id
        )
        and `

const leaveOutUntranslatedEndSQL = `
      group by k.id
      having bool_and(h.key_id is not null)
    )
    delete from translation_job_keys nk
    using early e
    where nk.job_id = $1 and nk.translation_key_id = e.key_id
      and (select count(*) from early)
        < (select count(*) from translation_job_keys own where own.job_id = $1)`

// SkipStringsInOpenTasks takes out of a new task, already written in tx, the strings that other
// unfinished tasks of its step already cover, so strings added since can be given out alone. It
// returns how many it took out. leftToDoSQL is whether the string k is left to do in the language
// wanted.locale.
//
// A string goes only when every language it is left to do in is covered: otherwise its other
// languages would be lost, so it stays and RefuseTaskSharingStrings refuses the task. A task with
// nothing else in it keeps its strings, and is refused the same way.
//
// A task that comes after another job first loses the strings that job does not have and an open
// translate task does: it opens when the job before it ends, maybe before they are translated. Again
// a string goes only when that covers every language it is left to do in. Those are not counted. This is the web app's skipStringsInOpenTasks.
func SkipStringsInOpenTasks(ctx context.Context, tx pgx.Tx, organizationID, projectID, jobID string, locales []string, leftToDoSQL string) (int, error) {
	if err := lockProjectTasks(ctx, tx, projectID); err != nil {
		return 0, err
	}
	if _, err := tx.Exec(ctx, leaveOutUntranslatedSQL+leftToDoSQL+leaveOutUntranslatedEndSQL,
		jobID, organizationID, locales); err != nil {
		return 0, fmt.Errorf("leave out strings still being translated: %w", err)
	}
	var skipped int
	if err := tx.QueryRow(ctx, skipStringsInOpenTasksSQL+leftToDoSQL+skipStringsInOpenTasksEndSQL,
		jobID, organizationID, locales).Scan(&skipped); err != nil {
		return 0, fmt.Errorf("skip strings in open tasks: %w", err)
	}
	return skipped, nil
}

func lockProjectTasks(ctx context.Context, tx pgx.Tx, projectID string) error {
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`,
		"task-strings:"+projectID); err != nil {
		return fmt.Errorf("lock project tasks: %w", err)
	}
	return nil
}
