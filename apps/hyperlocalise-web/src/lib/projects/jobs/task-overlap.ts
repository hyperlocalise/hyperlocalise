/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { sql } from "drizzle-orm";

import type { KeyJobNeeding } from "@/api/routes/project/job.schema";
import type { DatabaseClient } from "@/lib/database/client";

import { stringLeftToDoSql } from "./key-job";

/**
 * One string, one person, per step and language. A task for people (translate, post-edit or
 * proofread) may not hold strings that another unfinished task of the same step and language in
 * the project already holds: Reports credit a string's work to the newest task that holds it, so
 * two tasks on one string would credit one person's work to the other.
 *
 * A task holds the strings it was given (`translation_job_keys`) or, on a file, every string of
 * that file: the project file of the upload it was made for, or failing that the same stored file
 * on the same branch. Two tasks clash when they share a string, a file, or a string of the other's
 * file, and a target language (compared case-insensitively, with `_` as `-`). Finished, failed
 * and cancelled tasks, agent jobs and provider mirrors never clash.
 *
 * The check runs in the transaction that makes the task, after its row and strings are written,
 * under a lock per project so two tasks made at once cannot both pass. The Go public API keeps
 * the same rule in `internal/nativejob/task_overlap.go`. Keep them in step.
 */

/** The error code a clash is refused with. */
export const STRINGS_IN_ACTIVE_TASK_CODE = "strings_in_active_task";

/** How many clashing tasks an error names. */
const MAX_CONFLICTING_TASKS = 20;

type StringsInActiveTaskError = {
  code: typeof STRINGS_IN_ACTIVE_TASK_CODE;
  message: string;
  details: { jobIds: string[] };
};

export function stringsInActiveTaskError(jobIds: string[]): StringsInActiveTaskError {
  return {
    code: STRINGS_IN_ACTIVE_TASK_CODE,
    message:
      "Some of these strings are already in an unfinished task for the same step and language. Finish or cancel that task first.",
    details: { jobIds },
  };
}

/** Thrown inside the transaction that makes a task, so it rolls back. */
export class StringsInActiveTaskFailure extends Error {
  constructor(readonly jobIds: string[]) {
    super(STRINGS_IN_ACTIVE_TASK_CODE);
    this.name = "StringsInActiveTaskFailure";
  }

  toError(): StringsInActiveTaskError {
    return stringsInActiveTaskError(this.jobIds);
  }
}

/** The step of a task for people (the row `job`): translate, edit or proofread, or null. */
function taskStepSql(job: string): string {
  return `(case
    when ${job}.kind = 'proofread' then case
      when coalesce(${job}.input_payload -> 'metadata' ->> 'workflowTaskStep', '') = 'edit'
        then 'edit' else 'proofread' end
    when ${job}.kind = 'translation'
      and coalesce(${job}.input_payload -> 'metadata' ->> 'workflowTaskStep', '') = 'translate'
      then 'translate'
    end)`;
}

/** A job's target languages (the row `job`), canonical, as a one-column table. */
function targetLocalesSql(job: string, alias: string): string {
  return `(select lower(replace(${alias}.locale, '_', '-')) as locale
    from jsonb_array_elements_text(case
      when jsonb_typeof(${job}.input_payload -> 'targetLocales') = 'array'
      then ${job}.input_payload -> 'targetLocales' else '[]'::jsonb end) ${alias}(locale))`;
}

/** The project files a task on a file was made for (the row `job`), as a one-column table. */
function taskFilesSql(job: string, alias: string): string {
  return `(select ${alias}v.repository_source_file_id as file_id
    from translation_job_details ${alias}d
    join repository_source_file_versions ${alias}v on ${alias}v.id = ${alias}d.source_file_version_id
    where ${alias}d.job_id = ${job}.id)`;
}

/** Whether the strings the task `holder` was given include one of the file of the task `file`. */
function keysInFilesSql(holder: string, file: string, alias: string): string {
  return `exists (
    select 1 from translation_job_keys ${alias}k
    join project_translation_keys ${alias}p on ${alias}p.id = ${alias}k.translation_key_id
    where ${alias}k.job_id = ${holder}.id
      and ${alias}p.repository_source_file_id in (select file_id from ${taskFilesSql(file, `${alias}f`)} ${alias}ff))`;
}

/** Whether the job `o` is an unfinished job for people, outside the chain of `n`. */
const OPEN_TASK_SQL = `o.status in ('queued', 'running', 'waiting_for_review')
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
      and not exists (select 1 from external_job_details ox where ox.job_id = o.id)`;

/** Whether the job `o` is an unfinished task for people, of the step of `n` and outside its chain. */
const OPEN_TASK_OF_STEP_SQL = `${OPEN_TASK_SQL}
      and ${taskStepSql("o")} = ${taskStepSql("n")}`;

/**
 * The clash rule between the task `n` and another job `o`, both rows of `jobs`. Jobs in the task's
 * own chain (`after_job_id`), earlier or later, never clash: a second proofread after the first one
 * works the same strings on purpose, and only opens once the first is done. Later jobs matter when
 * strings are added to a task that already has one chained after it.
 */
const CLASH_SQL = `${OPEN_TASK_OF_STEP_SQL}
      and exists (
        select 1 from ${targetLocalesSql("o", "ol")} olc
        join ${targetLocalesSql("n", "nl")} nlc on nlc.locale = olc.locale
      )
      and (
        exists (
          select 1 from translation_job_keys nk
          join translation_job_keys tok on tok.translation_key_id = nk.translation_key_id
          where nk.job_id = n.id and tok.job_id = o.id
        )
        or exists (
          select 1 from ${taskFilesSql("n", "tnf")} tnff
          join ${taskFilesSql("o", "tof")} toff on toff.file_id = tnff.file_id
        )
        or ${keysInFilesSql("n", "o", "kn")}
        or ${keysInFilesSql("o", "n", "ko")}
        or (
          coalesce(n.input_payload ->> 'sourceFileId', '') <> ''
          and n.input_payload ->> 'sourceFileId' = o.input_payload ->> 'sourceFileId'
          and coalesce(nullif(n.input_payload ->> 'branch', ''), 'main')
            = coalesce(nullif(o.input_payload ->> 'branch', ''), 'main')
        )
      )`;

/**
 * The unfinished tasks for people that clash with the task `jobId` (see above), oldest first.
 * The task must be written already, in the caller's transaction.
 */
export async function findTasksSharingStrings(
  database: DatabaseClient,
  input: { organizationId: string; jobId: string },
): Promise<string[]> {
  const result = await database.execute<{ id: string }>(sql`
    select o.id
    from jobs n
    join jobs o on o.organization_id = n.organization_id and o.project_id = n.project_id
      and o.id <> n.id
    where n.id = ${input.jobId} and n.organization_id = ${input.organizationId}
      and ${sql.raw(CLASH_SQL)}
    order by o.created_at, o.id
    limit ${MAX_CONFLICTING_TASKS}
  `);
  return result.rows.map((row) => row.id);
}

/**
 * Refuses the task `jobId` when it clashes with another unfinished task (see above): throws
 * `StringsInActiveTaskFailure`, so the caller's transaction rolls back. Waits for any other task
 * being made in the project first.
 */
export async function refuseTaskSharingStrings(
  tx: DatabaseClient,
  input: { organizationId: string; projectId: string; jobId: string },
): Promise<void> {
  await lockProjectTasks(tx, input.projectId);
  const jobIds = await findTasksSharingStrings(tx, input);
  if (jobIds.length > 0) {
    throw new StringsInActiveTaskFailure(jobIds);
  }
}

/**
 * Takes out of a new task the strings that other unfinished tasks of its step already cover, so
 * strings added since can be given out alone. Returns how many it took out.
 *
 * A string goes only when every language it is left to do in is covered: otherwise its other
 * languages would be lost, so it stays and `refuseTaskSharingStrings` refuses the task. A task
 * with nothing else in it keeps its strings, and is refused the same way.
 *
 * A task that comes after another job first loses the strings that job does not have and an open
 * translate task does: it opens when the job before it ends, maybe before they are translated.
 * Again a string goes only when that covers every language it is left to do in. Those are not
 * counted.
 */
export async function skipStringsInOpenTasks(
  tx: DatabaseClient,
  input: {
    organizationId: string;
    projectId: string;
    jobId: string;
    targetLocales: string[];
    needing: KeyJobNeeding;
  },
): Promise<number> {
  await lockProjectTasks(tx, input.projectId);
  await tx.execute(sql`
    with others as materialized (
      select o.id, ol.locale
      from jobs n
      join jobs o on o.organization_id = n.organization_id and o.project_id = n.project_id
        and o.id <> n.id
      cross join lateral ${sql.raw(targetLocalesSql("o", "l"))} ol
      where n.id = ${input.jobId} and n.organization_id = ${input.organizationId}
        and n.after_job_id is not null
        and ${sql.raw(OPEN_TASK_SQL)}
        and ${sql.raw(taskStepSql("o"))} = 'translate'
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
      cross join unnest(${sql.param(input.targetLocales)}::text[]) as wanted(locale)
      left join held h on h.key_id = k.id and h.locale = lower(replace(wanted.locale, '_', '-'))
      where nk.job_id = ${input.jobId}
        and not exists (
          select 1 from translation_job_keys before
          where before.job_id = n.after_job_id and before.translation_key_id = k.id
        )
        and ${sql.raw(stringLeftToDoSql(input.needing, "k", "wanted.locale"))}
      group by k.id
      having bool_and(h.key_id is not null)
    )
    delete from translation_job_keys nk
    using early e
    where nk.job_id = ${input.jobId} and nk.translation_key_id = e.key_id
      and (select count(*) from early)
        < (select count(*) from translation_job_keys own where own.job_id = ${input.jobId})
  `);
  const result = await tx.execute<{ skipped: number }>(sql`
    with others as materialized (
      select o.id, ol.locale
      from jobs n
      join jobs o on o.organization_id = n.organization_id and o.project_id = n.project_id
        and o.id <> n.id
      cross join lateral ${sql.raw(targetLocalesSql("o", "l"))} ol
      where n.id = ${input.jobId} and n.organization_id = ${input.organizationId}
        and ${sql.raw(OPEN_TASK_OF_STEP_SQL)}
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
      cross join unnest(${sql.param(input.targetLocales)}::text[]) as wanted(locale)
      left join held h on h.key_id = k.id and h.locale = lower(replace(wanted.locale, '_', '-'))
      where nk.job_id = ${input.jobId}
        and ${sql.raw(stringLeftToDoSql(input.needing, "k", "wanted.locale"))}
      group by k.id
      having bool_and(h.key_id is not null)
    ),
    skipped as (
      delete from translation_job_keys nk
      using covered c
      where nk.job_id = ${input.jobId} and nk.translation_key_id = c.id
        and (select count(*) from covered)
          < (select count(*) from translation_job_keys own where own.job_id = ${input.jobId})
      returning nk.translation_key_id
    )
    select count(*)::int as skipped from skipped
  `);
  return result.rows[0]?.skipped ?? 0;
}

/**
 * Holds the project's task lock until the transaction ends, so tasks are checked one at a time.
 * The Go services take the same lock (`internal/nativejob/task_overlap.go`).
 */
async function lockProjectTasks(tx: DatabaseClient, projectId: string): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`task-strings:${projectId}`}, 0))`,
  );
}
