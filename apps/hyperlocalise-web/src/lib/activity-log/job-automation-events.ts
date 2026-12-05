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
import "server-only";

import {
  PRODUCT_USAGE_ANALYTICS_EVENTS,
  productUsageJobFeature,
  productUsageSourceForActorKind,
} from "@/lib/analytics/events";
import { serverAnalytics } from "@/lib/analytics/server";

import type {
  ActivityActorKind,
  ActivityTaskAssignment,
  ActivityTaskStep,
} from "./activity-log-contract";
import { enqueueActivityLogEvent, enqueueActivityLogEvents } from "./activity-log-writer";

type ActivityActor = {
  actorCredentialId: string | null;
  actorKind: ActivityActorKind;
  actorUserId: string | null;
};

function activityActor(input: ActivityActor) {
  return {
    actorCredentialId: input.actorCredentialId,
    actorKind: input.actorKind,
    actorUserId: input.actorUserId,
  };
}

type JobActivityInput = ActivityActor & {
  jobId: string;
  kind: string;
  organizationId: string;
  projectId?: string | null;
  status: string;
  /** Set for a task for people (`taskStepOfJob`), so post-edit and proofread can be told apart. */
  taskStep?: ActivityTaskStep | null;
  /** How a task for people is given out, when it has an audience. */
  assignment?: ActivityTaskAssignment | null;
};

function jobPayload<Status extends string>(input: JobActivityInput & { status: Status }) {
  return {
    jobId: input.jobId,
    kind: input.kind,
    ...(input.projectId ? { projectId: input.projectId } : {}),
    status: input.status,
    ...(input.taskStep ? { taskStep: input.taskStep } : {}),
    ...(input.assignment ? { assignment: input.assignment } : {}),
  };
}

export function stableJobFailureCode(value: unknown): string {
  if (typeof value !== "string" || !/^[a-z][a-z0-9_]{0,63}$/.test(value)) {
    return "unknown_error";
  }
  return value;
}

export async function enqueueJobCreatedActivity(input: JobActivityInput) {
  serverAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.jobCreated, {
    feature: productUsageJobFeature(input.kind),
    source: productUsageSourceForActorKind(input.actorKind),
  });
  return enqueueActivityLogEvent({
    ...activityActor(input),
    eventType: "job_created",
    organizationId: input.organizationId,
    payload: jobPayload(input),
    targetId: input.jobId,
    targetKind: "job",
  });
}

export async function enqueueJobCancelledActivity(
  input: Omit<JobActivityInput, "status"> & { status: "cancelled" },
) {
  serverAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.jobCancelled, {
    feature: productUsageJobFeature(input.kind),
    source: productUsageSourceForActorKind(input.actorKind),
  });
  return enqueueActivityLogEvent({
    ...activityActor(input),
    eventType: "job_cancelled",
    organizationId: input.organizationId,
    payload: jobPayload(input),
    targetId: input.jobId,
    targetKind: "job",
  });
}

/** A job removed for good. The payload names only the job, never what it held. */
export async function enqueueJobDeletedActivity(input: Omit<JobActivityInput, "status">) {
  return enqueueActivityLogEvent({
    ...activityActor(input),
    eventType: "job_deleted",
    organizationId: input.organizationId,
    payload: {
      jobId: input.jobId,
      kind: input.kind,
      ...(input.projectId ? { projectId: input.projectId } : {}),
    },
    targetId: input.jobId,
    targetKind: "job",
  });
}

export type JobUpdatedField = "title" | "description" | "dueAt" | "owner" | "audience";

/**
 * Names the fields a job update set. The owner is reported as "owner", so no user id or email
 * reaches the activity log.
 */
export function jobUpdatedFields(body: {
  title?: unknown;
  description?: unknown;
  dueAt?: unknown;
  ownerWorkosUserId?: unknown;
  ownerTeamId?: unknown;
}): JobUpdatedField[] {
  const fields: JobUpdatedField[] = [];
  if (body.title !== undefined) fields.push("title");
  if (body.description !== undefined) fields.push("description");
  if (body.dueAt !== undefined) fields.push("dueAt");
  if (body.ownerWorkosUserId !== undefined || body.ownerTeamId !== undefined) fields.push("owner");
  return fields;
}

/** The public API records the same event and payload for its job updates. */
export async function enqueueJobUpdatedActivity(
  input: Omit<JobActivityInput, "status"> & {
    changedFields: readonly JobUpdatedField[];
    strategy?: "least_busy" | "round_robin" | "first";
  },
) {
  return enqueueActivityLogEvent({
    ...activityActor(input),
    eventType: "job_updated",
    organizationId: input.organizationId,
    payload: {
      changedFields: input.changedFields,
      jobId: input.jobId,
      kind: input.kind,
      ...(input.projectId ? { projectId: input.projectId } : {}),
      ...(input.taskStep ? { taskStep: input.taskStep } : {}),
      ...(input.strategy ? { strategy: input.strategy } : {}),
      ...(input.assignment ? { assignment: input.assignment } : {}),
    },
    targetId: input.jobId,
    targetKind: "job",
  });
}

export async function enqueueJobFailedActivity(
  input: Omit<JobActivityInput, "status"> & { errorCode: string; status: "failed" },
) {
  return enqueueActivityLogEvent({
    ...activityActor(input),
    eventType: "job_failed",
    organizationId: input.organizationId,
    payload: {
      ...jobPayload(input),
      errorCode: stableJobFailureCode(input.errorCode),
    },
    targetId: input.jobId,
    targetKind: "job",
  });
}

/** A failed or queued job sent back to the queue by a person. */
export async function enqueueJobRetriedActivity(
  input: Omit<JobActivityInput, "status"> & { status: "queued" },
) {
  return enqueueActivityLogEvent({
    ...activityActor(input),
    eventType: "job_retried",
    organizationId: input.organizationId,
    payload: jobPayload(input),
    targetId: input.jobId,
    targetKind: "job",
  });
}

/** A task for people marked done by its assignee or a reviewer. */
export async function enqueueJobCompletedActivity(
  input: Omit<JobActivityInput, "status"> & { status: "succeeded" },
) {
  return enqueueActivityLogEvent({
    ...activityActor(input),
    eventType: "job_completed",
    organizationId: input.organizationId,
    payload: jobPayload(input),
    targetId: input.jobId,
    targetKind: "job",
  });
}

/**
 * Records each task that opened because the job it waited for was marked done or cancelled
 * (`openWaitingTasks`). The platform opens them, so the actor is the system.
 */
export async function enqueueJobOpenedActivities(
  tasks: ReadonlyArray<{
    afterJobId: string;
    jobId: string;
    kind: string;
    organizationId: string;
    projectId?: string | null;
    taskStep?: ActivityTaskStep | null;
  }>,
) {
  return enqueueActivityLogEvents(
    tasks.map((task) => ({
      actorCredentialId: null,
      actorKind: "system" as const,
      actorUserId: null,
      eventType: "job_opened" as const,
      organizationId: task.organizationId,
      payload: {
        afterJobId: task.afterJobId,
        ...jobPayload({
          actorCredentialId: null,
          actorKind: "system",
          actorUserId: null,
          jobId: task.jobId,
          kind: task.kind,
          organizationId: task.organizationId,
          projectId: task.projectId,
          status: "waiting_for_review" as const,
          taskStep: task.taskStep,
        }),
      },
      targetId: task.jobId,
      targetKind: "job" as const,
    })),
  );
}

/** How a task for people is given out, as counts and role names for the activity log. */
export function taskAssignmentSummary(input: {
  mode: "direct" | "claim" | "auto";
  entries: ReadonlyArray<{ kind: "user" | "team"; roles?: readonly string[] | null }>;
}): ActivityTaskAssignment {
  return {
    mode: input.mode,
    people: input.entries.filter((entry) => entry.kind === "user").length,
    teams: input.entries.filter((entry) => entry.kind === "team").length,
    roles: [...new Set(input.entries.flatMap((entry) => entry.roles ?? []))].toSorted(),
  };
}

/** A person claimed a task given to a group, or gave it back (`task-audience.ts`). */
export async function enqueueTaskClaimActivity(
  input: Omit<JobActivityInput, "status"> & { action: "claimed" | "released" },
) {
  return enqueueActivityLogEvent({
    ...activityActor(input),
    eventType: input.action === "claimed" ? "job_claimed" : "job_released",
    organizationId: input.organizationId,
    payload: {
      jobId: input.jobId,
      kind: input.kind,
      ...(input.projectId ? { projectId: input.projectId } : {}),
      ...(input.taskStep ? { taskStep: input.taskStep } : {}),
    },
    targetId: input.jobId,
    targetKind: "job",
  });
}

type AutomationActivityInput = ActivityActor & {
  automationId: string;
  name: string;
  organizationId: string;
};

export async function enqueueAutomationCreatedActivity(
  input: AutomationActivityInput & { status: "active" | "archived" | "paused" },
) {
  return enqueueActivityLogEvent({
    ...activityActor(input),
    eventType: "automation_created",
    organizationId: input.organizationId,
    payload: {
      automationId: input.automationId,
      name: input.name,
      status: input.status,
    },
    targetId: input.automationId,
    targetKind: "automation",
  });
}

export async function enqueueAutomationDeletedActivity(input: AutomationActivityInput) {
  return enqueueActivityLogEvent({
    ...activityActor(input),
    eventType: "automation_deleted",
    organizationId: input.organizationId,
    payload: {
      automationId: input.automationId,
      name: input.name,
      status: "archived",
    },
    targetId: input.automationId,
    targetKind: "automation",
  });
}

export async function enqueueAutomationRunStartedActivity(
  input: AutomationActivityInput & { runId: string; triggerSource: string },
) {
  return enqueueActivityLogEvent({
    ...activityActor(input),
    eventType: "automation_run_started",
    organizationId: input.organizationId,
    payload: {
      automationId: input.automationId,
      name: input.name,
      runId: input.runId,
      status: "running",
      triggerSource: input.triggerSource,
    },
    targetId: input.automationId,
    targetKind: "automation",
  });
}

export async function enqueueAutomationStatusActivity(
  input: AutomationActivityInput & { status: "active" | "archived" | "paused" },
) {
  if (input.status === "active") {
    return enqueueActivityLogEvent({
      ...activityActor(input),
      eventType: "automation_enabled",
      organizationId: input.organizationId,
      payload: {
        automationId: input.automationId,
        name: input.name,
        status: input.status,
      },
      targetId: input.automationId,
      targetKind: "automation",
    });
  }

  return enqueueActivityLogEvent({
    ...activityActor(input),
    eventType: "automation_disabled",
    organizationId: input.organizationId,
    payload: {
      automationId: input.automationId,
      name: input.name,
      status: input.status,
    },
    targetId: input.automationId,
    targetKind: "automation",
  });
}
