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
import { and, count, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";

import { enqueueJobUpdatedActivity } from "@/lib/activity-log/job-automation-events";
import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import {
  leastBusy,
  takeRoundRobinTurn,
  withTimeFirst,
} from "@/lib/visual-workflows/runtime/assignment-actions";

import { loadAvailabilityNow } from "./availability";
import { notifyTaskNobodyCouldTake } from "./job-notifications";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";

import {
  audienceTaskWhere,
  listEligibleTaskOwnersInOrder,
  releaseTask,
  type ReleaseTaskError,
} from "./task-audience";
import { taskStepOfJob } from "./person-task";

export type TaskAutoStrategy = "least_busy" | "round_robin" | "first";

const OPEN_JOB_STATUSES = ["queued", "running", "waiting_for_review"] as const;
/** The round-robin cursor of a workflow step that assigns automatically. */
const TASK_AUDIENCE_RULE_ID = "task_audience";

export type AutoAssignOutcome =
  | { kind: "assigned"; ownerUserId: string }
  | { kind: "claimable" }
  | { kind: "skipped" };

/**
 * Gives an open `auto` task that nobody owns to one eligible person, picked with the task's
 * strategy as **Pick assignee** picks (`runtime/assignment-actions.ts`):
 *
 * - `least_busy`: the person with the fewest open jobs, a tie going to whoever said they have
 *   time for more work, then to whoever comes first;
 * - `round_robin`: the next person in turn. A task made by a workflow step shares that step's
 *   turn; any other task goes to whoever was last given an `auto` task longest ago;
 * - `first`: whoever comes first in the audience.
 *
 * People who are away today are not picked (`availability.ts`), but may still claim the task.
 * `leaveOut` are people not to pick this time, such as the person who just gave the task back.
 * If nobody can take it the task becomes a `claim` task: everyone eligible is told it is
 * available, and its creator and the localization managers that nobody could be given it.
 * A waiting task is left alone: it is assigned when it opens (`openWaitingTasks`), so the pick
 * reflects who is free then. Safe to repeat: a task already owned is skipped.
 */
export async function autoAssignTask(input: {
  organizationId: string;
  jobId: string;
  leaveOut?: readonly string[];
  database?: DatabaseClient;
}): Promise<AutoAssignOutcome> {
  const database = input.database ?? db;
  const [job] = await database
    .select({
      id: schema.jobs.id,
      projectId: schema.jobs.projectId,
      kind: schema.jobs.kind,
      autoStrategy: schema.jobs.autoStrategy,
      inputPayload: schema.jobs.inputPayload,
    })
    .from(schema.jobs)
    .where(autoTaskWhere(input))
    .limit(1);
  if (!job) {
    return { kind: "skipped" };
  }

  const leaveOut = new Set(input.leaveOut ?? []);
  const eligible = (
    await listEligibleTaskOwnersInOrder({
      organizationId: input.organizationId,
      jobId: job.id,
      database,
    })
  ).filter((userId) => !leaveOut.has(userId));
  const { away, hasTime } = await loadAvailabilityNow({ userIds: eligible, database });
  const pool = eligible.filter((userId) => !away.has(userId));

  if (pool.length === 0) {
    const [switched] = await updateJobs(database, {
      set: { assignmentMode: "claim", updatedAt: new Date() },
      where: autoTaskWhere(input),
      returning: { id: schema.jobs.id },
    });
    if (switched) {
      await notifyTaskNobodyCouldTake({
        organizationId: input.organizationId,
        jobId: job.id,
        leaveOut: [...leaveOut],
        database,
      });
    }
    return switched ? { kind: "claimable" } : { kind: "skipped" };
  }

  const strategy: TaskAutoStrategy = job.autoStrategy ?? "least_busy";
  const ownerUserId = await pickOwner({
    database,
    organizationId: input.organizationId,
    strategy,
    pool,
    hasTime,
    metadata: readMetadata(job.inputPayload),
  });

  // The update checks again that nobody owns the task, so a claim or a second run wins cleanly.
  const [assigned] = await updateJobs(database, {
    set: { ownerUserId, assigneeType: "user", updatedAt: new Date() },
    where: autoTaskWhere(input),
    returning: { id: schema.jobs.id },
  });
  if (!assigned) {
    return { kind: "skipped" };
  }
  await enqueueJobUpdatedActivity({
    actorCredentialId: null,
    actorKind: "system",
    actorUserId: null,
    changedFields: ["owner"],
    jobId: job.id,
    kind: job.kind,
    organizationId: input.organizationId,
    projectId: job.projectId,
    strategy,
    taskStep: taskStepOfJob(job),
  });
  return { kind: "assigned", ownerUserId };
}

/**
 * The owner gives a task back (`releaseTask`). An `auto` task is then given to someone else in
 * its audience, leaving out everyone who has given it back, so it does not go back and forth
 * between two people; `nextOwnerUserId` says who, or null when it went back to be claimed. Those
 * left out can still claim it then.
 */
export async function releaseTaskAndReassign(input: {
  organizationId: string;
  jobId: string;
  userId: string;
  database?: DatabaseClient;
}): Promise<
  Result<
    {
      id: string;
      projectId: string | null;
      kind: string;
      inputPayload: unknown;
      nextOwnerUserId: string | null;
    },
    ReleaseTaskError
  >
> {
  const released = await releaseTask(input);
  if (isErr(released)) {
    return err(released.error);
  }
  let nextOwnerUserId: string | null = null;
  if (released.value.assignmentMode === "auto") {
    const outcome = await reassignReleasedTask(input);
    if (outcome.kind === "assigned") {
      nextOwnerUserId = outcome.ownerUserId;
    }
  }
  return ok({ ...released.value, nextOwnerUserId });
}

/**
 * Gives an `auto` task that was given back to someone else in its audience, leaving out everyone
 * who has given it back. Skipped when the task is not an open `auto` task nobody owns.
 */
export async function reassignReleasedTask(input: {
  organizationId: string;
  jobId: string;
  database?: DatabaseClient;
}): Promise<AutoAssignOutcome> {
  return autoAssignTask({
    organizationId: input.organizationId,
    jobId: input.jobId,
    leaveOut: await listTaskReleasers({
      organizationId: input.organizationId,
      jobId: input.jobId,
      database: input.database ?? db,
    }),
    database: input.database,
  });
}

/**
 * Who has given the task back: the people who took its owner off (`job.assignee_changed` to
 * nobody, by them). A manager who took it off its owner is among them, which only keeps the
 * platform from giving it to that manager.
 */
async function listTaskReleasers(input: {
  organizationId: string;
  jobId: string;
  database: DatabaseClient;
}): Promise<string[]> {
  const rows = await input.database
    .selectDistinct({ userId: schema.jobChangeEvents.actorUserId })
    .from(schema.jobChangeEvents)
    .where(
      and(
        eq(schema.jobChangeEvents.organizationId, input.organizationId),
        eq(schema.jobChangeEvents.jobId, input.jobId),
        eq(schema.jobChangeEvents.type, "job.assignee_changed"),
        isNull(schema.jobChangeEvents.assigneeType),
        isNotNull(schema.jobChangeEvents.actorUserId),
      ),
    );
  return rows.flatMap((row) => (row.userId ? [row.userId] : []));
}

/** An open `auto` task with an audience that nobody owns. */
function autoTaskWhere(input: { organizationId: string; jobId: string }) {
  return and(
    eq(schema.jobs.id, input.jobId),
    eq(schema.jobs.assignmentMode, "auto"),
    isNull(schema.jobs.ownerUserId),
    eq(schema.jobs.status, "waiting_for_review"),
    audienceTaskWhere({ organizationId: input.organizationId }),
  );
}

async function pickOwner(input: {
  database: DatabaseClient;
  organizationId: string;
  strategy: TaskAutoStrategy;
  pool: string[];
  hasTime: ReadonlySet<string>;
  metadata: Record<string, unknown>;
}): Promise<string> {
  const { database, pool } = input;
  if (input.strategy === "first" || pool.length === 1) {
    return pool[0]!;
  }
  if (input.strategy === "least_busy") {
    const rows = await database
      .select({ ownerUserId: schema.jobs.ownerUserId, value: count() })
      .from(schema.jobs)
      .where(
        and(
          eq(schema.jobs.organizationId, input.organizationId),
          inArray(schema.jobs.ownerUserId, pool),
          inArray(schema.jobs.status, [...OPEN_JOB_STATUSES]),
        ),
      )
      .groupBy(schema.jobs.ownerUserId);
    return leastBusy(
      withTimeFirst(pool, input.hasTime),
      new Map(rows.map((row) => [row.ownerUserId!, row.value])),
    );
  }

  const visualWorkflowId = readString(input.metadata.visualWorkflowId);
  const nodeId = readString(input.metadata.workflowNodeId);
  if (visualWorkflowId && nodeId) {
    return takeRoundRobinTurn({
      visualWorkflowId,
      nodeId,
      ruleId: TASK_AUDIENCE_RULE_ID,
      pool,
    });
  }
  // No workflow step to keep the turn: whoever was last given an `auto` task longest ago, and
  // anyone never given one first. When a task was given is when its owner last changed: its
  // `updatedAt` also moves with every edit, and when it is marked done. Change events are deleted
  // after a while, and the job's creation then stands in.
  const givenAt = sql`max(coalesce((
    select max(given.occurred_at) from job_change_events given
    where given.job_id = "jobs"."id"
      and given.type = 'job.assignee_changed' and given.assignee_type = 'user'
  ), "jobs"."created_at"))`.mapWith(schema.jobs.createdAt);
  const lastGiven = await database
    .select({ ownerUserId: schema.jobs.ownerUserId, at: givenAt })
    .from(schema.jobs)
    .where(
      and(
        eq(schema.jobs.organizationId, input.organizationId),
        eq(schema.jobs.assignmentMode, "auto"),
        inArray(schema.jobs.ownerUserId, pool),
      ),
    )
    .groupBy(schema.jobs.ownerUserId);
  const given = new Map(lastGiven.map((row) => [row.ownerUserId!, row.at.getTime()]));
  const never = pool.find((userId) => !given.has(userId));
  if (never) {
    return never;
  }
  return pool.reduce((best, userId) => (given.get(userId)! < given.get(best)! ? userId : best));
}

function readMetadata(inputPayload: unknown): Record<string, unknown> {
  const payload =
    inputPayload && typeof inputPayload === "object" && !Array.isArray(inputPayload)
      ? (inputPayload as Record<string, unknown>)
      : {};
  const metadata = payload.metadata;
  return metadata && typeof metadata === "object" && !Array.isArray(metadata)
    ? (metadata as Record<string, unknown>)
    : {};
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}
