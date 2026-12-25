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
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";

import type { KeysTranslationJobInput } from "@/api/routes/project/job.schema";
import {
  enqueueJobCreatedActivity,
  enqueueJobFailedActivity,
  taskAssignmentSummary,
} from "@/lib/activity-log/job-automation-events";
import { ensureTranslationAiFeaturesAllowed } from "@/lib/billing/ai-features";
import {
  formatUsageControlError,
  reserveUsageEvent,
  usageFeatureIds,
} from "@/lib/billing/usage-control";
import { db, schema } from "@/lib/database/client";
import { validateJobLocalesAgainstProject } from "@/lib/i18n/project-job-locales";
import { insertJobs, updateJobs } from "@/lib/job-change-events/job-writes";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { PROJECT_ARCHIVED_ERROR, projectIsArchived } from "@/lib/projects/archived-project";
import { startTaskAnalysis } from "@/lib/reporting/task-analysis-start";
import {
  assertOrganizationCanEnqueueTranslationJobInTransaction,
  OrganizationJobBudgetExceededError,
} from "@/lib/security/organization-operation-budget";
import type { JobQueue, TranslationJobEventData } from "@/lib/workflow/types";

import { autoAssignTask } from "./auto-assign-task";
import {
  resolveWorkflowTaskAudience,
  type CreateWorkflowTaskJobInput,
} from "./create-workflow-task-job";
import {
  differentReviewerColumns,
  earlierOwnerUserIds,
  type DifferentReviewer,
} from "./different-reviewer";
import { refuseVendorOwnerUnlessFileTask } from "./job-owner";
import { canWorkInProject, replaceTaskAudience } from "./task-audience";
import {
  insertKeyJobKeys,
  KeyJobSelectionFailure,
  keyJobInputPayload,
  keyJobSelectionMessages,
} from "./key-job";
import { refuseTaskSharingStrings, StringsInActiveTaskFailure } from "./task-overlap";
import { statusForTaskAfter } from "./waiting-task";

export type CreateKeyJobInput = {
  organizationId: string;
  projectId: string;
  createdByUserId: string | null;
  /** AI translation, or a proofread task for people. */
  kind: "translation" | "proofread";
  /** A member's local user id. */
  ownerUserId?: string | null;
  keysInput: KeysTranslationJobInput;
  dueAt?: Date | null;
  /** A proofread task waits, as `queued`, until this job of the project is done. */
  afterJobId?: string;
  /**
   * With `kind: "proofread"`: the task is post-editing (`edit`) instead of proofreading. Both are
   * stored as proofread jobs; the step name goes in the job's metadata, as it does for a task on
   * a file (`create-workflow-task-job.ts`). With `kind: "translation"`, `translate` makes a
   * translate task for people instead of an AI translation: it runs no agent and uses no AI.
   */
  taskStep?: "translate" | "edit" | "proofread";
  /**
   * For a task for people, instead of one owner: the people and teams it is for, as for a task on
   * a file (`create-workflow-task-job.ts`). Whoever takes a task on chosen strings works through
   * the project, so only people who can work in it qualify, and no vendor does
   * (`task-audience.ts`).
   */
  audience?: CreateWorkflowTaskJobInput["audience"];
  /** Never give the task to whoever owns the task it comes after. */
  differentReviewer?: boolean | DifferentReviewer;
  /** Who the activity log names as the creator; a user when left out. */
  actorKind?: "user" | "agent";
  jobQueue: JobQueue<TranslationJobEventData>;
};

export type CreateKeyJobError = {
  code: string;
  message: string;
  details?: Record<string, unknown>;
};

class AfterJobNotFoundError extends Error {}
class UsageReservationError extends Error {}

/**
 * Creates a key job: the strings `keysInput` picks, as the project jobs route does for
 * `type: "keys"`. A translation job reserves AI usage and goes on the translation queue; a
 * proofread task waits for review (or for `afterJobId`) and records its strings for Reports.
 */
export async function createKeyJob(
  input: CreateKeyJobInput,
): Promise<
  Result<{ jobId: string; status: string; ownerUserId: string | null }, CreateKeyJobError>
> {
  const isProofread = input.kind === "proofread";
  const isTranslateTask = input.kind === "translation" && input.taskStep === "translate";
  const isPersonTask = isProofread || isTranslateTask;
  const taskStep = isProofread
    ? input.taskStep === "edit"
      ? "edit"
      : "proofread"
    : isTranslateTask
      ? "translate"
      : undefined;
  if (input.audience && !isPersonTask) {
    return err({
      code: "invalid_task_audience",
      message: "Only a task for people can be given to several people or teams",
    });
  }
  if (input.afterJobId && !isProofread) {
    return err({
      code: "translate_task_cannot_wait",
      message: "Only a proofread task can come after another job",
    });
  }

  const [project] = await db
    .select({
      source: schema.projects.source,
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, input.projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  if (!project) return err({ code: "project_not_found", message: "Project not found" });
  if (await projectIsArchived(input.projectId)) return err(PROJECT_ARCHIVED_ERROR);

  const localeValidation = validateJobLocalesAgainstProject(project, {
    sourceLocale: input.keysInput.sourceLocale,
    targetLocales: input.keysInput.targetLocales,
  });
  if (isErr(localeValidation)) return err(localeValidation.error);

  if (!isPersonTask) {
    const aiFeatures = await ensureTranslationAiFeaturesAllowed({
      organizationId: input.organizationId,
      projectId: input.projectId,
      metadata: input.keysInput.metadata,
      targetLocales: input.keysInput.targetLocales,
    });
    if (!aiFeatures.ok) return err(aiFeatures.error);
  }

  let audience: {
    entries: Parameters<typeof replaceTaskAudience>[1]["entries"];
    excludedUserIds: string[];
  } | null = null;
  if (input.audience) {
    const resolved = await resolveWorkflowTaskAudience({
      organizationId: input.organizationId,
      audience: input.audience,
    });
    if (isErr(resolved)) return err(resolved.error);
    audience = resolved.value;
  }

  let ownerUserId = audience ? null : (input.ownerUserId ?? null);
  if (ownerUserId) {
    const [member] = await db
      .select({ userId: schema.organizationMemberships.userId })
      .from(schema.organizationMemberships)
      .where(
        and(
          eq(schema.organizationMemberships.userId, ownerUserId),
          eq(schema.organizationMemberships.organizationId, input.organizationId),
        ),
      )
      .limit(1);
    if (!member) {
      return err({
        code: "owner_not_found",
        message: "Assigned owner must be an organization member",
      });
    }
    const vendorAllowed = await refuseVendorOwnerUnlessFileTask({
      organizationId: input.organizationId,
      ownerUserId,
      fileTask: false,
    });
    if (isErr(vendorAllowed)) return err(vendorAllowed.error);
    // A task on chosen strings names no file, so its owner works on it through the project.
    if (
      isPersonTask &&
      !(await canWorkInProject({
        organizationId: input.organizationId,
        projectId: input.projectId,
        userId: ownerUserId,
      }))
    ) {
      return err({
        code: "owner_cannot_work_in_project",
        message: "The owner of a task on chosen strings must be able to work in the project.",
      });
    }
  }

  if (input.afterJobId && ownerUserId) {
    const earlierOwners = await earlierOwnerUserIds(db, {
      organizationId: input.organizationId,
      afterJobId: input.afterJobId,
      differentReviewer: input.differentReviewer,
    });
    if (earlierOwners.includes(ownerUserId)) {
      return err({
        code: "assignee_same_as_previous_review",
        message: "The assignee owns an earlier task this one comes after. Choose someone else.",
      });
    }
  }

  const jobId = `job_${randomUUID()}`;
  let status: "queued" | "waiting_for_review" = isPersonTask ? "waiting_for_review" : "queued";
  try {
    await db.transaction(async (tx) => {
      const budget = await assertOrganizationCanEnqueueTranslationJobInTransaction(
        tx,
        input.organizationId,
        { isPersonTask },
      );
      if (isErr(budget)) throw new OrganizationJobBudgetExceededError(budget.error);

      if (input.afterJobId) {
        const afterStatus = await statusForTaskAfter(tx, {
          organizationId: input.organizationId,
          projectId: input.projectId,
          afterJobId: input.afterJobId,
        });
        if (!afterStatus) throw new AfterJobNotFoundError();
        status = afterStatus;
      }

      await insertJobs(tx, {
        values: {
          id: jobId,
          organizationId: input.organizationId,
          projectId: input.projectId,
          createdByUserId: input.createdByUserId,
          ownerUserId,
          assigneeType: ownerUserId ? "user" : null,
          kind: input.kind,
          status,
          inputPayload: keyJobInputPayload(input.keysInput, { taskStep }),
          dueAt: input.dueAt ?? null,
          afterJobId: input.afterJobId ?? null,
          ...(audience && input.audience
            ? {
                assignmentMode: input.audience.mode,
                autoStrategy:
                  input.audience.mode === "auto" ? (input.audience.strategy ?? "least_busy") : null,
                excludedUserIds: audience.excludedUserIds,
                claimWithinHours: input.audience.claimWithinHours ?? null,
              }
            : {}),
          ...differentReviewerColumns(input.differentReviewer, input.afterJobId),
        },
      });
      await tx.insert(schema.translationJobDetails).values({ jobId, type: "keys" });
      if (audience) {
        await replaceTaskAudience(tx, {
          organizationId: input.organizationId,
          jobId,
          entries: audience.entries,
        });
      }

      const linked = await insertKeyJobKeys(tx, {
        organizationId: input.organizationId,
        projectId: input.projectId,
        jobId,
        selection: input.keysInput,
        translatesByAi: !isPersonTask,
      });
      if (isErr(linked)) throw new KeyJobSelectionFailure(linked.error);
      // One unfinished task per string, step and language (`task-overlap.ts`).
      if (isPersonTask) {
        await refuseTaskSharingStrings(tx, {
          organizationId: input.organizationId,
          projectId: input.projectId,
          jobId,
        });
      }

      if (!isPersonTask) {
        const usage = await reserveUsageEvent({
          db: tx,
          organizationId: input.organizationId,
          featureId: usageFeatureIds.translationJobs,
          operationKey: `job:${jobId}:translation_jobs`,
          source: "translation_job_create",
          jobId,
          quantity: 1,
        });
        if (isErr(usage)) throw new UsageReservationError(formatUsageControlError(usage.error));
      }
    });
  } catch (error) {
    if (error instanceof OrganizationJobBudgetExceededError) {
      return err({ code: error.budgetError.code, message: error.budgetError.message });
    }
    if (error instanceof KeyJobSelectionFailure) {
      const { code } = error.selectionError;
      return err({ code, message: keyJobSelectionMessages[code] });
    }
    if (error instanceof AfterJobNotFoundError) {
      return err({
        code: "after_job_not_found",
        message: "The earlier job is not in this project",
      });
    }
    if (error instanceof UsageReservationError) {
      return err({ code: "usage_limit_reached", message: error.message });
    }
    if (error instanceof StringsInActiveTaskFailure) {
      return err(error.toError());
    }
    throw error;
  }

  await enqueueJobCreatedActivity({
    actorCredentialId: null,
    actorKind: input.actorKind ?? "user",
    actorUserId: input.createdByUserId,
    jobId,
    kind: input.kind,
    organizationId: input.organizationId,
    projectId: input.projectId,
    status,
    // A key job for people is a proofread task, or a post-edit or translate one when the caller
    // says so.
    taskStep: taskStep ?? null,
    assignment:
      audience && input.audience
        ? taskAssignmentSummary({ mode: input.audience.mode, entries: audience.entries })
        : null,
  });

  if (isPersonTask) {
    // An `auto` task made open is given out now; a waiting one when it opens (`openWaitingTasks`).
    if (input.audience?.mode === "auto" && status === "waiting_for_review") {
      const outcome = await autoAssignTask({ organizationId: input.organizationId, jobId });
      if (outcome.kind === "assigned") ownerUserId = outcome.ownerUserId;
    }
    // A task for people runs no agent, so Reports records the strings it was given now.
    await startTaskAnalysis({
      organizationId: input.organizationId,
      projectId: input.projectId,
      jobId,
      step: isTranslateTask ? "translation" : "review",
      sourceLocale: input.keysInput.sourceLocale,
      targetLocales: input.keysInput.targetLocales,
      repositorySourceFileId: null,
    });
    return ok({ jobId, status, ownerUserId });
  }

  try {
    await input.jobQueue.enqueue({
      kind: "translation",
      jobId,
      projectId: input.projectId,
      type: "keys",
    });
  } catch (error) {
    await updateJobs(db, {
      set: {
        status: "failed",
        lastError: error instanceof Error ? error.message : "translation job queue unavailable",
      },
      where: and(eq(schema.jobs.projectId, input.projectId), eq(schema.jobs.id, jobId)),
    });
    await enqueueJobFailedActivity({
      actorCredentialId: null,
      actorKind: "user",
      actorUserId: input.createdByUserId,
      errorCode: "queue_unavailable",
      jobId,
      kind: input.kind,
      organizationId: input.organizationId,
      projectId: input.projectId,
      status: "failed",
    });
    return err({ code: "job_queue_unavailable", message: "Job queue is unavailable" });
  }
  return ok({ jobId, status, ownerUserId });
}
