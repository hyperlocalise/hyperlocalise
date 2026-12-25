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
import { and, eq, inArray, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";

import { recordAnalysis } from "./capture";
import {
  OPEN_TASK_STATUSES,
  type ReportStep,
} from "@/packages/reports/measuring-work/report-units";
import { touchTaskAnalysis } from "./task-analysis-status";

/**
 * A task for people (a proofread task, a visual workflow's translate, post-edit or proofread
 * task) runs no agent, so nothing records its strings as arrived until people save them. These
 * record them when the task is created, so its match analysis, estimate and "still to come" exist
 * before any work, and attribute the saves people then make in the editor to the task.
 */

export type TaskAnalysisInput = {
  organizationId: string;
  projectId: string;
  jobId: string;
  /** Review for a proofread task; translation for a translate or post-edit task. */
  step: ReportStep;
  sourceLocale: string;
  targetLocales: string[];
  /**
   * The task's file: its strings are the file's visible keys in the content editor. Null for a
   * task made of chosen strings, whose strings are its own visible keys.
   */
  repositorySourceFileId: string | null;
};

export type TaskLanguageAnalysisInput = Omit<TaskAnalysisInput, "targetLocales"> & {
  targetLocale: string;
  /**
   * Record the strings without match bands: for a language whose memory could not be read or
   * scored after every retry, so the task still has its strings and its quote, marked not exact.
   */
  withoutMemory?: boolean;
};

/**
 * Records the task's strings as arrived for one of its languages, and notes the progress on the
 * task's analysis state. Returns how many strings.
 * Throws when a write or the memory read fails, so the caller can retry; running again records
 * nothing twice.
 */
export async function analyseTaskLanguage(
  input: TaskLanguageAnalysisInput,
): Promise<{ strings: number }> {
  const keys = await db
    .select({
      id: schema.projectTranslationKeys.id,
      sourceText: schema.projectTranslationKeys.sourceText,
    })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.organizationId, input.organizationId),
        eq(schema.projectTranslationKeys.projectId, input.projectId),
        input.repositorySourceFileId
          ? eq(schema.projectTranslationKeys.repositorySourceFileId, input.repositorySourceFileId)
          : inArray(
              schema.projectTranslationKeys.id,
              db
                .select({ id: schema.translationJobKeys.translationKeyId })
                .from(schema.translationJobKeys)
                .where(eq(schema.translationJobKeys.jobId, input.jobId)),
            ),
        eq(schema.projectTranslationKeys.isHidden, false),
      ),
    );
  const progress = { organizationId: input.organizationId, jobId: input.jobId, step: input.step };
  if (keys.length === 0) {
    await touchTaskAnalysis({ ...progress, strings: 0 });
    return { strings: 0 };
  }
  // The key's id is the segment id, as editor saves record it, so a save finishes the same row.
  const sourceEntries = Object.fromEntries(keys.map((key) => [key.id, key.sourceText]));
  await recordAnalysis(
    {
      organizationId: input.organizationId,
      projectId: input.projectId,
      jobId: input.jobId,
      sourceLocale: input.sourceLocale,
      targetLocale: input.targetLocale,
      sourceEntries,
      step: input.step,
      // Work people do is paid work: it counts in "still to come" whether or not an assignee is set.
      billable: true,
    },
    { withoutMemory: input.withoutMemory },
  );
  await touchTaskAnalysis({ ...progress, strings: keys.length });
  return { strings: keys.length };
}

/** `analyseTaskLanguage` for every language of the task, one after another. */
export async function analyseTaskStrings(input: TaskAnalysisInput): Promise<{ strings: number }> {
  let strings = 0;
  for (const targetLocale of new Set(input.targetLocales)) {
    const result = await analyseTaskLanguage({ ...input, targetLocale });
    strings = Math.max(strings, result.strings);
  }
  return { strings };
}

export type PersonTaskLookup = {
  organizationId: string;
  projectId: string;
  /** The string's file; null for a string that is in no file, covered only by key tasks. */
  repositorySourceFileId: string | null;
  /**
   * The saved string: tasks for people made of chosen strings that hold it cover it too: a
   * proofread or post-edit task for an approval or a person's edit inside one, a translate task
   * for a translation.
   */
  translationKeyId?: string;
  targetLocale: string;
  step: ReportStep;
};

/**
 * A task for people with when it began to cover saves, once it is no longer open, when it ended,
 * and who holds it.
 */
export type PersonTaskSpan = {
  id: string;
  createdAt: Date;
  endedAt: Date | null;
  ownerUserId: string | null;
};

const openStatusesSql = () =>
  sql.join(
    [...OPEN_TASK_STATUSES].map((status) => sql`${status}`),
    sql`, `,
  );

/**
 * When task `j` began to cover saves: when it was created or, for one that comes after the job
 * `earlier`, when that job first ended after that. Its first end is read from its recorded
 * changes, because a string sent back opens the earlier task again and clears its completion time.
 * Those changes are kept for a month; without them the job's own completion time is used.
 */
const coversSavesFromSql = () => sql`
  case when earlier.id is null then j.created_at else coalesce(
    (select min(change.occurred_at) from job_change_events change
      where change.job_id = earlier.id and change.occurred_at >= j.created_at
        and change.from_status in (${openStatusesSql()})
        and change.to_status not in (${openStatusesSql()})),
    case when earlier.status in (${openStatusesSql()}) then j.created_at
      else greatest(j.created_at, coalesce(earlier.completed_at, earlier.updated_at)) end
  ) end`;

/**
 * The tasks for people that cover a string's file (or, given the string, hold it), language and
 * step, newest first: proofread or post-edit tasks for an approval, translate tasks for a
 * translation. Jobs an agent ran are not tasks for people. A task that comes after another job
 * covers saves only from when that job first ended, and none while it still waits, so a post-editor's
 * work is not counted on the proofread task made at the same time.
 */
export async function personTasksForString(input: PersonTaskLookup): Promise<PersonTaskSpan[]> {
  const kind = input.step === "review" ? "proofread" : "translation";
  const result = await db.execute<{
    id: string;
    createdAt: Date | string;
    endedAt: Date | string | null;
    ownerUserId: string | null;
  }>(sql`
    select j.id,
      ${coversSavesFromSql()} as "createdAt", j.owner_user_id as "ownerUserId",
      case when j.status in (${openStatusesSql()}) then null
        else coalesce(j.completed_at, j.updated_at) end as "endedAt"
    from jobs j
    join translation_job_details d on d.job_id = j.id
    left join repository_source_file_versions v on v.id = d.source_file_version_id
    left join jobs earlier on earlier.id = j.after_job_id
    where j.organization_id = ${input.organizationId} and j.project_id = ${input.projectId}
      and j.kind = ${kind} and j.workflow_run_id is null
      and not (j.after_job_id is not null and j.status = 'queued')
      and (j.assignee_type is null or j.assignee_type = 'user')
      and (
        ${input.repositorySourceFileId ? sql`v.repository_source_file_id = ${input.repositorySourceFileId}` : sql`false`}
        ${
          // A key job of kind translation is an AI run unless it was made a translate task for
          // people (`create-key-job.ts`), which marks it in its metadata.
          input.translationKeyId
            ? sql`or (d.type = 'keys' and exists (
                select 1 from translation_job_keys k
                where k.job_id = j.id and k.translation_key_id = ${input.translationKeyId})
                ${kind === "translation" ? sql`and ${KEY_TRANSLATE_TASK_SQL}` : sql``})`
            : sql``
        }
      )
      and j.input_payload -> 'targetLocales' ? ${input.targetLocale}
    order by "createdAt" desc, j.id desc
  `);
  return result.rows.map((row) => ({
    id: row.id,
    createdAt: new Date(row.createdAt),
    endedAt: row.endedAt === null ? null : new Date(row.endedAt),
    ownerUserId: row.ownerUserId,
  }));
}

/**
 * A key job of kind translation that is a translate task for people, not an AI run: its stored
 * input names the `translate` step (`keyJobInputPayload`).
 */
const KEY_TRANSLATE_TASK_SQL = sql`j.input_payload -> 'metadata' ->> 'workflowTaskStep' = 'translate'`;

/** A task for people made of chosen strings, as `personTasksForString` would list it. */
export type KeyTaskSpan = PersonTaskSpan & {
  projectId: string;
  targetLocales: string[];
  /** Review for a proofread or post-edit task; translation for a translate task. */
  step: ReportStep;
};

/**
 * The tasks for people made of chosen strings (proofread, post-edit and translate tasks) that
 * hold each of the strings, read in one query for a batch of saves. `withKeyTasks` merges a
 * string's list with the file's tasks for one save. As in `personTasksForString`, a task that
 * comes after another job covers saves only from when that job ended, and none while it waits.
 */
export async function keyTaskSpansForStrings(
  organizationId: string,
  translationKeyIds: string[],
): Promise<Map<string, KeyTaskSpan[]>> {
  const spans = new Map<string, KeyTaskSpan[]>();
  if (translationKeyIds.length === 0) return spans;
  const result = await db.execute<{
    keyId: string;
    id: string;
    projectId: string;
    targetLocales: unknown;
    createdAt: Date | string;
    endedAt: Date | string | null;
    ownerUserId: string | null;
    kind: string;
  }>(sql`
    select k.translation_key_id as "keyId", j.id, j.project_id as "projectId", j.kind,
      j.input_payload -> 'targetLocales' as "targetLocales",
      ${coversSavesFromSql()} as "createdAt", j.owner_user_id as "ownerUserId",
      case when j.status in (${openStatusesSql()}) then null
        else coalesce(j.completed_at, j.updated_at) end as "endedAt"
    from translation_job_keys k
    join jobs j on j.id = k.job_id
    join translation_job_details d on d.job_id = j.id and d.type = 'keys'
    left join jobs earlier on earlier.id = j.after_job_id
    where j.organization_id = ${organizationId}
      and not (j.after_job_id is not null and j.status = 'queued')
      and (j.kind = 'proofread' or (j.kind = 'translation' and ${KEY_TRANSLATE_TASK_SQL}))
      and j.workflow_run_id is null
      and (j.assignee_type is null or j.assignee_type = 'user')
      and k.translation_key_id in (${sql.join(
        translationKeyIds.map((id) => sql`${id}`),
        sql`, `,
      )})
  `);
  for (const row of result.rows) {
    const list = spans.get(row.keyId) ?? [];
    list.push({
      id: row.id,
      projectId: row.projectId,
      targetLocales: Array.isArray(row.targetLocales)
        ? row.targetLocales.filter((locale): locale is string => typeof locale === "string")
        : [],
      createdAt: new Date(row.createdAt),
      endedAt: row.endedAt === null ? null : new Date(row.endedAt),
      ownerUserId: row.ownerUserId,
      step: row.kind === "proofread" ? "review" : "translation",
    });
    spans.set(row.keyId, list);
  }
  return spans;
}

/**
 * Merges a string's tasks into the file's, for one project, language and step, newest first. A
 * task already among the file's (a key task found by the file lookup too) is listed once.
 */
export function withKeyTasks(
  fileTasks: PersonTaskSpan[],
  keyTasks: KeyTaskSpan[] | undefined,
  lookup: Pick<PersonTaskLookup, "projectId" | "targetLocale" | "step">,
): PersonTaskSpan[] {
  if (!keyTasks?.length) return fileTasks;
  const matching = keyTasks.filter(
    (task) =>
      task.step === lookup.step &&
      task.projectId === lookup.projectId &&
      task.targetLocales.includes(lookup.targetLocale),
  );
  if (matching.length === 0) return fileTasks;
  const listed = new Set(fileTasks.map((task) => task.id));
  return [
    ...fileTasks,
    ...matching
      .filter((task) => !listed.has(task.id))
      .map(({ id, createdAt, endedAt, ownerUserId }) => ({ id, createdAt, endedAt, ownerUserId })),
  ].sort(
    (left, right) =>
      right.createdAt.getTime() - left.createdAt.getTime() || right.id.localeCompare(left.id),
  );
}

/**
 * The task a save made at `savedAt` belongs to: the newest of `tasks` created by then and not
 * ended before it (saves reach Reports some minutes later, and a task may have ended meanwhile).
 * Both times are to the millisecond, so a task created in the same millisecond as a save covers
 * it. With no time the save is being made now, so it belongs to the newest open task.
 *
 * When several tasks cover the save, one held by the person who made it comes first: while a string
 * a proofreader sent back is being fixed, the post-edit task and the proofread task are both open,
 * and each person's work is their own task's.
 */
export function personTaskAt(
  tasks: PersonTaskSpan[],
  savedAt?: Date,
  actorUserId?: string | null,
): string | undefined {
  const covering = tasks.filter((candidate) =>
    savedAt
      ? candidate.createdAt <= savedAt &&
        (candidate.endedAt === null || candidate.endedAt >= savedAt)
      : candidate.endedAt === null,
  );
  const own = actorUserId ? covering.find((task) => task.ownerUserId === actorUserId) : undefined;
  return (own ?? covering[0])?.id;
}

/** The task a save belongs to, and the step it counts as on that task. */
export type PersonTaskSave = { jobId: string; step: ReportStep };

/**
 * The task for people a save in the content editor belongs to, and the step it counts as. A save
 * at a task's own step is that task's work. An edit (a translation-step save) made while a
 * proofread task covers the string, with no translate task for people open, is that task's
 * review work: reviewers edit inside proofread and post-edit tasks, and the task's work and cost
 * should show where the work was done rather than as translation work on the job that produced
 * the text. Undefined when no task for people covers the save. `tasks` reads the candidate tasks,
 * so a caller matching many saves can cache them.
 */
export async function personTaskForSave(
  input: PersonTaskLookup & {
    /** When the save was made; now when left out. */
    savedAt?: Date;
    /**
     * A person made the save. Only a person's edit inside a proofread task is its review work;
     * an agent's or an import's edit stays translation work on the job that produced the text.
     */
    byPerson: boolean;
    /** Who made the save, if a person did. */
    actorUserId?: string | null;
  },
  tasks: (lookup: PersonTaskLookup) => Promise<PersonTaskSpan[]> = personTasksForString,
): Promise<PersonTaskSave | undefined> {
  const { savedAt, byPerson, actorUserId, ...lookup } = input;
  const own = personTaskAt(await tasks(lookup), savedAt, actorUserId);
  if (own) return { jobId: own, step: lookup.step };
  if (lookup.step !== "translation" || !byPerson) return undefined;
  const review = personTaskAt(await tasks({ ...lookup, step: "review" }), savedAt, actorUserId);
  return review ? { jobId: review, step: "review" } : undefined;
}

/**
 * The task a save in the content editor belongs to (`personTaskAt` over `personTasksForString`).
 * Undefined when there is none.
 */
export async function openPersonTaskForString(
  input: PersonTaskLookup & {
    /** When the save was made; now when left out. */
    savedAt?: Date;
  },
): Promise<string | undefined> {
  return personTaskAt(await personTasksForString(input), input.savedAt);
}
