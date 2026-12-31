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
import { and, eq, inArray, notExists, sql, type SQL } from "drizzle-orm";

import { enqueueJobCancelledActivity } from "@/lib/activity-log/job-automation-events";
import { db, schema, type DatabaseClient, type DatabaseTransaction } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import { recordJobEvents } from "@/lib/job-events/job-events-writer";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { captureJobStatus } from "@/lib/reporting/capture";
import { loadResultBeforeRetry, partialResultFiles } from "@/lib/translation/earlier-output-files";

import { taskStepOfJob } from "./person-task";

// waiting_for_review is included so native proofread jobs (and review-gated
// translation jobs) can be cancelled. Those that are not tasks for people
// count toward the open-job budget while they wait.
export const CANCELLABLE_JOB_STATUSES = ["queued", "running", "waiting_for_review"] as const;

export type CancelNativeJobError = { code: "job_not_found" } | { code: "job_action_unavailable" };

/** How far forward a cascade follows `after_job_id`, and how many later jobs it cancels at most. */
const MAX_CASCADE_DEPTH = 50;
const MAX_CASCADE_JOBS = 500;

const cancelledJobFields = {
  id: schema.jobs.id,
  kind: schema.jobs.kind,
  assigneeType: schema.jobs.assigneeType,
  inputPayload: schema.jobs.inputPayload,
};

/**
 * Cancels an open native job. Provider mirrors are excluded: a local cancel
 * would leave the remote task active until the next sync overwrites it.
 *
 * Without `cascade` a task that comes after the job keeps waiting: only a job marked done opens
 * the next (`waiting-task.ts`), and the job's maker hears it was cancelled
 * (`job-notifications.ts`). With `cascade` every unfinished job that comes after it, following
 * `after_job_id` forward, is cancelled too, in the same transaction.
 */
export async function cancelNativeJob(input: {
  organizationId: string;
  jobId: string;
  actorUserId: string;
  accessWhere: SQL | undefined;
  database?: DatabaseClient;
  /** Also cancel every unfinished job that comes after this one. */
  cascade?: boolean;
}): Promise<Result<{ id: string; laterJobIds: string[] }, CancelNativeJobError>> {
  const database = input.database ?? db;

  const cancelAll = async (tx: DatabaseTransaction) => {
    // Stopping a retry of a succeeded job's unfinished languages keeps the files it had. Matches
    // KeepFilesOnCancel in internal/filetranslation/joblifecycle/retry.go.
    const before = await loadResultBeforeRetry(tx, input.jobId);
    const cancelled = cancelledSet("cancelled_by_user", "Cancelled by user");
    const [root] = await updateJobs(tx, {
      set: before
        ? {
            ...cancelled,
            outcomePayload: { ...cancelled.outcomePayload, ...partialResultFiles(before) },
          }
        : cancelled,
      where: and(eq(schema.jobs.id, input.jobId), input.accessWhere, openNativeJobWhere(tx)),
      returning: cancelledJobFields,
      // The change event names who cancelled, so they are not told about their own action.
      actorUserId: input.actorUserId,
    });
    if (root && before) {
      await tx
        .update(schema.translationJobDetails)
        .set({ outcomeKind: "file_result" })
        .where(eq(schema.translationJobDetails.jobId, root.id));
    }
    if (!root || !input.cascade) {
      return { root, later: [] };
    }
    const laterIds = await laterJobIds(tx, {
      organizationId: input.organizationId,
      jobId: root.id,
    });
    const later =
      laterIds.length === 0
        ? []
        : await updateJobs(tx, {
            set: cancelledSet("cancelled_with_earlier_step", "Cancelled with a job it came after"),
            where: and(
              inArray(schema.jobs.id, laterIds),
              eq(schema.jobs.organizationId, input.organizationId),
              openNativeJobWhere(tx),
            ),
            returning: cancelledJobFields,
            actorUserId: input.actorUserId,
          });
    return { root, later };
  };

  const { root, later } = await database.transaction(cancelAll);

  if (!root) {
    const [existing] = await database
      .select({ id: schema.jobs.id })
      .from(schema.jobs)
      .where(and(eq(schema.jobs.id, input.jobId), input.accessWhere))
      .limit(1);

    return err({ code: existing ? "job_action_unavailable" : "job_not_found" });
  }

  for (const cancelled of [root, ...later]) {
    await recordJobEvents({
      jobId: cancelled.id,
      actorUserId: input.actorUserId,
      events: [{ type: "job_cancelled", payload: {} }],
    });

    await enqueueJobCancelledActivity({
      actorCredentialId: null,
      actorKind: "user",
      actorUserId: input.actorUserId,
      jobId: cancelled.id,
      kind: cancelled.kind,
      organizationId: input.organizationId,
      status: "cancelled",
      taskStep: taskStepOfJob(cancelled),
    });

    // Reports: the task's unfinished strings leave its project's Progress. Never throws.
    await captureJobStatus({
      jobId: cancelled.id,
      status: "cancelled",
    });
  }

  return ok({ id: root.id, laterJobIds: later.map((job) => job.id) });
}

export function cancelledSet(code: string, message: string) {
  return {
    status: "cancelled" as const,
    workflowRunId: null,
    lastError: null,
    outcomePayload: { code, message },
    completedAt: new Date(),
  };
}

/** A job that can still be cancelled here: open, and not mirrored from another TMS. */
function openNativeJobWhere(database: DatabaseClient) {
  return and(
    inArray(schema.jobs.status, [...CANCELLABLE_JOB_STATUSES]),
    notExists(
      database
        .select({ jobId: schema.externalJobDetails.jobId })
        .from(schema.externalJobDetails)
        .where(eq(schema.externalJobDetails.jobId, schema.jobs.id)),
    ),
  );
}

/**
 * The jobs that come after a job, directly or through others, following `after_job_id` forward.
 * Finished ones are included here and left alone by the update.
 */
export async function laterJobIds(
  database: DatabaseClient,
  input: { organizationId: string; jobId: string },
): Promise<string[]> {
  const result = await database.execute<{ id: string }>(sql`
    with recursive later(id, depth) as (
      select j.id, 1 from jobs j
      where j.after_job_id = ${input.jobId} and j.organization_id = ${input.organizationId}
      union
      select j.id, l.depth + 1 from jobs j join later l on j.after_job_id = l.id
      where l.depth < ${MAX_CASCADE_DEPTH}
    )
    select distinct id from later limit ${MAX_CASCADE_JOBS}
  `);
  return result.rows.map((row) => row.id);
}
