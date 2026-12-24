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

import type { VisualTaskStep } from "@/lib/visual-workflows/schema/types";

/** Post-edit tasks are stored as proofread jobs with this step. */
export const POST_EDIT_WORKFLOW_TASK_STEP = "edit";

/**
 * The step of a task for people, or null for any other job. A proofread job is a post-edit task
 * when its stored step says so and a proofread task otherwise, which covers proofread tasks made
 * in the app and tasks made of chosen strings. A translation job is a translate task only when a
 * person was given it as one.
 */
export function personTaskStep(job: {
  kind: string;
  assigneeType?: string | null;
  workflowTaskStep: string | null;
}): VisualTaskStep | null {
  if (job.assigneeType === "agent") {
    return null;
  }
  if (job.kind === "proofread") {
    return job.workflowTaskStep === POST_EDIT_WORKFLOW_TASK_STEP ? "edit" : "proofread";
  }
  return job.kind === "translation" && job.workflowTaskStep === "translate" ? "translate" : null;
}

/** The step stored in a job's input metadata, or null. */
export function readWorkflowTaskStep(inputPayload: unknown): string | null {
  const metadata =
    inputPayload && typeof inputPayload === "object" && !Array.isArray(inputPayload)
      ? (inputPayload as Record<string, unknown>).metadata
      : null;
  const step =
    metadata && typeof metadata === "object" && !Array.isArray(metadata)
      ? (metadata as Record<string, unknown>).workflowTaskStep
      : null;
  return typeof step === "string" ? step : null;
}

/** The step of a task for people read from its stored row, or null for any other job. */
export function taskStepOfJob(job: {
  kind: string;
  assigneeType?: string | null;
  inputPayload?: unknown;
}): VisualTaskStep | null {
  return personTaskStep({
    kind: job.kind,
    assigneeType: job.assigneeType,
    workflowTaskStep: readWorkflowTaskStep(job.inputPayload),
  });
}

/**
 * An open translate, post-edit or proofread task waiting on a person, which Mark done finishes.
 * Matches `markTaskDone` (`mark-task-done.ts`).
 */
export function isMarkableTask(job: {
  kind: string;
  status: string;
  assigneeType?: string | null;
  inputPayload?: unknown;
}): boolean {
  if (job.status !== "waiting_for_review" || job.assigneeType === "agent") {
    return false;
  }
  return taskStepOfJob(job) !== null;
}

/** A task that comes after another job and has not opened yet (`waiting-task.ts`). */
export function isWaitingTask(job: { status?: string; afterJobId?: string | null }): boolean {
  return Boolean(job.afterJobId) && job.status === "queued";
}

/**
 * Whether someone was given this open or waiting task and has not said yet whether they will do it.
 * A task its maker gave themselves asks nothing. `ownerAcceptedAt` is null until they accept; a job
 * read without it (not from go-svc) is never an open offer.
 */
export function isUnansweredTask(job: {
  kind: string;
  status: string;
  ownerUserId?: string | null;
  createdByUserId?: string | null;
  ownerAcceptedAt?: string | null;
  afterJobId?: string | null;
  assigneeType?: string | null;
  inputPayload?: unknown;
  externalProviderKind?: string | null;
}): boolean {
  return (
    Boolean(job.ownerUserId) &&
    job.ownerUserId !== job.createdByUserId &&
    job.ownerAcceptedAt === null &&
    !job.externalProviderKind &&
    (job.status === "waiting_for_review" || isWaitingTask(job)) &&
    taskStepOfJob(job) !== null
  );
}
