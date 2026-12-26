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
import { and, eq, exists, inArray, isNotNull, not, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { enqueueJobOpenedActivities } from "@/lib/activity-log/job-automation-events";
import { schema, type DatabaseClient } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";

import { autoAssignTask } from "./auto-assign-task";
import { taskStepOfJob } from "./person-task";

/**
 * A post-edit or proofread task can come after another job (`jobs.after_job_id`). Until that job
 * is finished the task waits: it is `queued`, which nothing starts for a proofread job, so it
 * cannot be marked done. It opens (`waiting_for_review`) when the earlier job is marked done, at
 * the next run of `openWaitingTasks`. A failed or cancelled job leaves it waiting, so nobody gets
 * work whose earlier step was never done: cancelling a step tells its maker (`job-notifications.ts`),
 * who cancels the later tasks too or deletes the cancelled job, which opens them
 * (`project-org-job-bulk.go`). An AI translation that failed counts as finished once the follow-up
 * job it started by itself succeeds. A translate task cannot wait, because Retry starts
 * the AI on a queued translation job. The Go public API creates such tasks by the same rules in
 * `internal/nativejob/budget.go`: keep the two in step.
 */

/**
 * Statuses of the earlier job that open the tasks waiting for it. Only a finished step opens the
 * next: a cancelled one would hand proofreaders work nobody translated.
 */
export const OPENING_JOB_STATUSES = ["succeeded"] as const;

function opensWaitingTasks(status: string): boolean {
  return (OPENING_JOB_STATUSES as readonly string[]).includes(status);
}

/** Statuses in which a failed job's follow-up may still open the tasks waiting for that job. */
const LIVE_FOLLOW_UP_STATUSES = ["queued", "running", ...OPENING_JOB_STATUSES] as const;

const earlierJob = alias(schema.jobs, "earlier_job");
const followUpJob = alias(schema.jobs, "follow_up_job");

/** Whether `earlierJob` failed and the follow-up it names is in one of these statuses. */
function hasFollowUpIn(
  database: Pick<DatabaseClient, "select">,
  statuses: readonly (typeof LIVE_FOLLOW_UP_STATUSES)[number][],
): SQL | undefined {
  return and(
    eq(earlierJob.status, "failed"),
    exists(
      database
        .select({ id: followUpJob.id })
        .from(followUpJob)
        .where(
          and(
            eq(followUpJob.id, sql`${earlierJob.outcomePayload}->>'followUpJobId'`),
            eq(followUpJob.organizationId, earlierJob.organizationId),
            inArray(followUpJob.status, [...statuses]),
          ),
        ),
    ),
  );
}

/** Whether `earlierJob` opens the tasks waiting for it: it is done, or its follow-up is. */
function earlierJobIsDone(database: Pick<DatabaseClient, "select">): SQL | undefined {
  return or(
    inArray(earlierJob.status, [...OPENING_JOB_STATUSES]),
    hasFollowUpIn(database, OPENING_JOB_STATUSES),
  );
}

/**
 * For a query on `jobs`: whether the task comes after a job that failed, with no follow-up that
 * did or still may do its work. Such a task never opens by itself.
 */
export function waitsForFailedJob(database: Pick<DatabaseClient, "select">): SQL {
  return exists(
    database
      .select({ id: earlierJob.id })
      .from(earlierJob)
      .where(
        and(
          eq(earlierJob.id, schema.jobs.afterJobId),
          eq(earlierJob.status, "failed"),
          not(hasFollowUpIn(database, LIVE_FOLLOW_UP_STATUSES)!),
        ),
      ),
  );
}

/**
 * The status a new task that comes after `afterJobId` starts in, or null when that job is not in
 * the project. If the earlier job finishes just after this read, the task starts waiting and the
 * next run of `openWaitingTasks` opens it.
 */
export async function statusForTaskAfter(
  database: DatabaseClient,
  input: { organizationId: string; projectId: string; afterJobId: string },
): Promise<"queued" | "waiting_for_review" | null> {
  const [earlier] = await database
    .select({ status: schema.jobs.status })
    .from(schema.jobs)
    .where(
      and(
        eq(schema.jobs.id, input.afterJobId),
        eq(schema.jobs.organizationId, input.organizationId),
        eq(schema.jobs.projectId, input.projectId),
      ),
    )
    .limit(1);
  if (!earlier) {
    return null;
  }
  return opensWaitingTasks(earlier.status) ? "waiting_for_review" : "queued";
}

/** How many waiting tasks one sweep opens; the rest open on the next. */
const OPEN_WAITING_TASKS_BATCH = 500;

/**
 * Opens every waiting task whose earlier job is now done, itself or through its follow-up. Run
 * once a minute with the job change events, whichever service finished the earlier job; safe to
 * repeat, and a task missed by one run is found by the next. Each opened task records its own
 * status change, so webhooks and Job changed workflows hear that it can start, and the activity
 * log records `job_opened`. Returns how many it opened.
 */
export async function openWaitingTasks(
  database: DatabaseClient,
  input: { organizationId?: string } = {},
): Promise<number> {
  const ready = await database
    .select({ id: schema.jobs.id })
    .from(schema.jobs)
    .innerJoin(earlierJob, eq(earlierJob.id, schema.jobs.afterJobId))
    .where(
      and(
        isNotNull(schema.jobs.afterJobId),
        eq(schema.jobs.status, "queued"),
        eq(schema.jobs.kind, "proofread"),
        earlierJobIsDone(database),
        input.organizationId ? eq(schema.jobs.organizationId, input.organizationId) : undefined,
      ),
    )
    .limit(OPEN_WAITING_TASKS_BATCH);
  return openTasks(
    database,
    ready.map((task) => task.id),
    { onlyAfterDoneJobs: true },
  );
}

/**
 * Opens the tasks waiting for these jobs now, whatever became of the jobs: for an earlier job that
 * will never be done but whose later tasks should go ahead without it, such as a job template's AI
 * translation that could not start. Returns how many it opened.
 */
export async function openTasksWaitingFor(
  database: DatabaseClient,
  input: { organizationId: string; afterJobIds: string[] },
): Promise<number> {
  if (input.afterJobIds.length === 0) {
    return 0;
  }
  const waiting = await database
    .select({ id: schema.jobs.id })
    .from(schema.jobs)
    .where(
      and(
        eq(schema.jobs.organizationId, input.organizationId),
        inArray(schema.jobs.afterJobId, input.afterJobIds),
        eq(schema.jobs.status, "queued"),
        eq(schema.jobs.kind, "proofread"),
      ),
    );
  return openTasks(
    database,
    waiting.map((task) => task.id),
  );
}

/**
 * Opens these waiting tasks, logging each and giving out the `auto` ones. With
 * `onlyAfterDoneJobs`, a task opens only while the job it comes after is still done: a manager may
 * have reopened that job since the read (`reopenJob` in go-svc's `project-job-lifecycle.go`).
 */
async function openTasks(
  database: DatabaseClient,
  taskIds: string[],
  options: { onlyAfterDoneJobs?: boolean } = {},
): Promise<number> {
  if (taskIds.length === 0) {
    return 0;
  }
  const opened = await database.transaction(async (tx) => {
    if (options.onlyAfterDoneJobs) {
      // A reopen holds the earlier job while it sends the steps after it back to waiting. Waiting
      // for that here means the update below sees the reopen, so the two cannot cross.
      await tx
        .select({ id: earlierJob.id })
        .from(earlierJob)
        .where(
          inArray(
            earlierJob.id,
            tx
              .select({ id: schema.jobs.afterJobId })
              .from(schema.jobs)
              .where(inArray(schema.jobs.id, taskIds)),
          ),
        )
        .orderBy(earlierJob.id)
        .for("share");
    }
    // The update checks the status again: a task cancelled since the read stays cancelled.
    return updateJobs(tx, {
      set: { status: "waiting_for_review" },
      where: and(
        inArray(schema.jobs.id, taskIds),
        eq(schema.jobs.status, "queued"),
        options.onlyAfterDoneJobs
          ? exists(
              tx
                .select({ id: earlierJob.id })
                .from(earlierJob)
                .where(and(eq(earlierJob.id, schema.jobs.afterJobId), earlierJobIsDone(tx))),
            )
          : undefined,
      ),
      returning: {
        id: schema.jobs.id,
        organizationId: schema.jobs.organizationId,
        projectId: schema.jobs.projectId,
        kind: schema.jobs.kind,
        afterJobId: schema.jobs.afterJobId,
        assigneeType: schema.jobs.assigneeType,
        inputPayload: schema.jobs.inputPayload,
        assignmentMode: schema.jobs.assignmentMode,
        ownerUserId: schema.jobs.ownerUserId,
      },
    });
  });
  // Only rows this update opened are logged, so a repeated sweep logs nothing twice.
  await enqueueJobOpenedActivities(
    opened.map((task) => ({
      afterJobId: task.afterJobId!,
      jobId: task.id,
      kind: task.kind,
      organizationId: task.organizationId,
      projectId: task.projectId,
      taskStep: taskStepOfJob(task),
    })),
  );
  // An `auto` task is given out when it opens, so the pick reflects who is free now.
  for (const task of opened) {
    if (task.assignmentMode === "auto" && !task.ownerUserId) {
      await autoAssignTask({ organizationId: task.organizationId, jobId: task.id, database });
    }
  }
  return opened.length;
}
