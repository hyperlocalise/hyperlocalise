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
import { and, count, eq, inArray, isNull, ne, notExists, or, sql, type SQL } from "drizzle-orm";

import type { ActivityActor } from "@/lib/activity-log/file-segment-events";
import { enqueueJobCompletedActivity } from "@/lib/activity-log/job-automation-events";
import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import { countOpenMustFixFindings } from "@/lib/qa/qa-completion-gate";
import { recordJobEvents } from "@/lib/job-events/job-events-writer";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { queriesInLanguages } from "@/lib/projects/issue-sheet/query-languages";
import { captureJobStatus } from "@/lib/reporting/capture";

import { readJobTargetLocales } from "./job-target-locales";
import { taskFileVersionIdSql } from "./task-access";

import { taskStepOfJob } from "./person-task";

export { isMarkableTask } from "./person-task";

export type MarkTaskDoneError =
  | { code: "job_not_found" }
  | { code: "job_action_unavailable" }
  | { code: "not_task_assignee" }
  /** Open findings from must-fix QA checks remain on the task's file and languages. */
  | { code: "qa_must_fix_findings"; count: number }
  /** Open queries remain on the task's project and languages, and nobody acknowledged them. */
  | { code: "open_queries"; count: number };

/** Query statuses that still need an answer. */
const OPEN_QUERY_STATUSES = ["open", "in_progress"] as const;

/**
 * A proofread or post-edit task, or a translate task a person holds. A translate task is stored as
 * a translation job with its step in the metadata. The caller also requires `waiting_for_review`,
 * a status no AI translation job is ever in (`organization-operation-budget.ts`).
 */
function markableTaskKindWhere() {
  return or(
    eq(schema.jobs.kind, "proofread"),
    and(
      eq(schema.jobs.kind, "translation"),
      sql`coalesce(${schema.jobs.inputPayload} -> 'metadata' ->> 'workflowTaskStep', '') = 'translate'`,
    ),
  );
}

/**
 * Marks an open translate, post-edit or proofread task done, which opens a task waiting on it.
 * Agent jobs and provider mirrors are excluded.
 * Reviewers and managers may finish any such task; anyone else only a task assigned to them.
 */
export async function markTaskDone(input: {
  organizationId: string;
  jobId: string;
  actorUserId: string;
  actorMayFinishAnyTask: boolean;
  accessWhere: SQL | undefined;
  /** Who the activity log names. Every caller passes one, so no Mark done goes unlogged. */
  activityActor: ActivityActor;
  /**
   * Finish the task although queries are still open on its languages. Without it, open queries
   * stop Mark done so the person sees them first.
   */
  acknowledgeOpenQueries?: boolean;
  database?: DatabaseClient;
}): Promise<Result<{ id: string }, MarkTaskDoneError>> {
  const database = input.database ?? db;

  const blocking = await countTaskMustFixFindings(database, input);
  if (blocking > 0) {
    return err({ code: "qa_must_fix_findings", count: blocking });
  }

  if (!input.acknowledgeOpenQueries) {
    const openQueries = await countTaskOpenQueries(database, input);
    if (openQueries > 0) {
      return err({ code: "open_queries", count: openQueries });
    }
  }

  const [done] = await updateJobs(database, {
    set: {
      status: "succeeded",
      lastError: null,
      // No message: lists show an outcome message as a failure reason.
      outcomePayload: { code: "marked_done_by_user" },
      completedAt: new Date(),
    },
    where: and(
      eq(schema.jobs.id, input.jobId),
      eq(schema.jobs.organizationId, input.organizationId),
      input.accessWhere,
      input.actorMayFinishAnyTask ? undefined : eq(schema.jobs.ownerUserId, input.actorUserId),
      eq(schema.jobs.status, "waiting_for_review"),
      markableTaskKindWhere(),
      or(isNull(schema.jobs.assigneeType), ne(schema.jobs.assigneeType, "agent")),
      notExists(
        database
          .select({ jobId: schema.externalJobDetails.jobId })
          .from(schema.externalJobDetails)
          .where(eq(schema.externalJobDetails.jobId, schema.jobs.id)),
      ),
    ),
    returning: {
      id: schema.jobs.id,
      kind: schema.jobs.kind,
      projectId: schema.jobs.projectId,
      assigneeType: schema.jobs.assigneeType,
      inputPayload: schema.jobs.inputPayload,
    },
    // The change event names who marked it done, so they are not told about their own action.
    actorUserId: input.actorUserId,
  });

  if (!done) {
    const [existing] = await database
      .select({ ownerUserId: schema.jobs.ownerUserId })
      .from(schema.jobs)
      .where(
        and(
          eq(schema.jobs.id, input.jobId),
          eq(schema.jobs.organizationId, input.organizationId),
          input.accessWhere,
        ),
      )
      .limit(1);

    if (!existing) {
      return err({ code: "job_not_found" });
    }

    return err({
      code:
        !input.actorMayFinishAnyTask && existing.ownerUserId !== input.actorUserId
          ? "not_task_assignee"
          : "job_action_unavailable",
    });
  }

  await recordJobEvents({
    jobId: done.id,
    actorUserId: input.actorUserId,
    events: [{ type: "job_marked_done", payload: {} }],
  });

  // Reports charges the task's fixed fee and stops matching later saves to it. The status
  // must already be succeeded when this runs. Never throws.
  await captureJobStatus({
    jobId: done.id,
    status: "succeeded",
  });

  await enqueueJobCompletedActivity({
    ...input.activityActor,
    jobId: done.id,
    kind: done.kind,
    organizationId: input.organizationId,
    projectId: done.projectId,
    status: "succeeded",
    taskStep: taskStepOfJob(done),
  });

  return ok({ id: done.id });
}

/**
 * Open must-fix QA findings on the task's file and languages. Nobody, manager or not, finishes a
 * task past them: a manager ignores the findings first. Zero when the task is not one this
 * function can finish, so the update below reports why.
 */
async function countTaskMustFixFindings(
  database: DatabaseClient,
  input: { organizationId: string; jobId: string; accessWhere: SQL | undefined },
) {
  const [task] = await database
    .select({
      projectId: schema.jobs.projectId,
      inputPayload: schema.jobs.inputPayload,
      repositorySourceFileId: schema.repositorySourceFileVersions.repositorySourceFileId,
      policy: schema.projects.qaCheckPolicy,
    })
    .from(schema.jobs)
    .leftJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .innerJoin(
      schema.repositorySourceFileVersions,
      and(
        eq(schema.repositorySourceFileVersions.id, taskFileVersionIdSql()),
        eq(schema.repositorySourceFileVersions.organizationId, schema.jobs.organizationId),
      ),
    )
    .innerJoin(
      schema.projects,
      and(
        eq(schema.projects.id, schema.jobs.projectId),
        eq(schema.projects.organizationId, schema.jobs.organizationId),
      ),
    )
    .where(
      and(
        eq(schema.jobs.id, input.jobId),
        eq(schema.jobs.organizationId, input.organizationId),
        input.accessWhere,
        eq(schema.jobs.status, "waiting_for_review"),
        markableTaskKindWhere(),
      ),
    )
    .limit(1);
  if (!task?.projectId || !task.repositorySourceFileId) return 0;

  return countOpenMustFixFindings({
    organizationId: input.organizationId,
    projectId: task.projectId,
    repositorySourceFileId: task.repositorySourceFileId,
    targetLocales: readJobTargetLocales(task.inputPayload),
    policy: task.policy,
    database,
  });
}

/**
 * Open queries on the task's project for its languages. Zero when the task is not one this
 * function can finish, so the update below reports why.
 */
async function countTaskOpenQueries(
  database: DatabaseClient,
  input: { organizationId: string; jobId: string; accessWhere: SQL | undefined },
) {
  const [task] = await database
    .select({ projectId: schema.jobs.projectId, inputPayload: schema.jobs.inputPayload })
    .from(schema.jobs)
    .where(
      and(
        eq(schema.jobs.id, input.jobId),
        eq(schema.jobs.organizationId, input.organizationId),
        input.accessWhere,
        eq(schema.jobs.status, "waiting_for_review"),
        markableTaskKindWhere(),
      ),
    )
    .limit(1);
  if (!task?.projectId) return 0;

  return countOpenQueriesForLocales({
    organizationId: input.organizationId,
    projectId: task.projectId,
    targetLocales: readJobTargetLocales(task.inputPayload),
    database,
  });
}

/** Open or in-progress queries on a project for any of these languages. */
export async function countOpenQueriesForLocales(input: {
  organizationId: string;
  projectId: string;
  targetLocales: string[];
  database?: DatabaseClient;
}): Promise<number> {
  if (input.targetLocales.length === 0) return 0;
  const [row] = await (input.database ?? db)
    .select({ total: count() })
    .from(schema.issueSheetIssues)
    .where(
      and(
        eq(schema.issueSheetIssues.organizationId, input.organizationId),
        eq(schema.issueSheetIssues.projectId, input.projectId),
        inArray(schema.issueSheetIssues.status, [...OPEN_QUERY_STATUSES]),
        queriesInLanguages(input.targetLocales),
      ),
    );
  return row?.total ?? 0;
}
