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

import { and, eq, inArray } from "drizzle-orm";

import { canUseUnscopedStoredFileAsJobSource } from "@/api/auth/team-access";
import {
  enqueueJobCreatedActivity,
  taskAssignmentSummary,
} from "@/lib/activity-log/job-automation-events";
import { db, schema, type DatabaseTransaction } from "@/lib/database/client";
import { insertJobs } from "@/lib/job-change-events/job-writes";
import {
  ensureRepositorySourceFileVersionForStoredFile,
  getStoredFileForJobScope,
} from "@/lib/file-storage/records";
import { validateJobLocalesAgainstProject } from "@/lib/i18n/project-job-locales";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { PROJECT_ARCHIVED_ERROR, projectIsArchived } from "@/lib/projects/archived-project";
import { startTaskAnalysis } from "@/lib/reporting/task-analysis-start";
import {
  assertOrganizationCanEnqueueTranslationJobInTransaction,
  OrganizationJobBudgetExceededError,
} from "@/lib/security/organization-operation-budget";
import { inferSupportedTranslationFileFormat } from "@/lib/translation/file-formats";
import type { VisualTaskStep } from "@/lib/visual-workflows/schema/types";

import { autoAssignTask, type TaskAutoStrategy } from "./auto-assign-task";
import { mergeNativeFileTranslationJobMetadata } from "./enqueue-file-translation-job";
import {
  differentReviewerColumns,
  earlierOwnerUserIds,
  type DifferentReviewer,
} from "./different-reviewer";
import { refuseVendorOwnerUnlessFileTask } from "./job-owner";
import {
  replaceTaskAudience,
  validateTaskAudience,
  type TaskAudienceEntryInput,
  type TaskAudienceRole,
} from "./task-audience";
import {
  refuseTaskSharingStrings,
  StringsInActiveTaskFailure,
  type STRINGS_IN_ACTIVE_TASK_CODE,
} from "./task-overlap";
import { statusForTaskAfter } from "./waiting-task";

export type CreateWorkflowTaskJobInput = {
  organizationId: string;
  projectId: string;
  sourceFileId: string;
  sourceLocale: string;
  targetLocales: string[];
  step: VisualTaskStep;
  assigneeWorkosUserId?: string;
  title?: string;
  /** With no title: what goes before the file's title, instead of the step's name. */
  titlePrefix?: string;
  dueAt?: Date;
  /** Who made it: told when it is done, cancelled or left unclaimed. */
  createdByUserId?: string | null;
  /** The job this task comes after: the task waits until that job is marked done. */
  afterJobId?: string;
  metadata?: Record<string, string>;
  branchName?: string | null;
  /**
   * Instead of one assignee, people and teams the task is for (`task-audience.ts`). With `claim`
   * the first of them to claim it owns it; with `auto` the platform gives it to one of them when
   * it opens (`auto-assign-task.ts`).
   */
  audience?: {
    mode: "claim" | "auto";
    /** With `auto`; least busy when left out. */
    strategy?: TaskAutoStrategy;
    /** People by WorkOS user id and teams, each narrowed to some workspace roles if given. */
    entries: WorkflowTaskAudienceEntry[];
    /** People never given the task, by WorkOS user id. */
    excludeWorkosUserIds: string[];
    claimWithinHours?: number;
  };
  /**
   * Never give the task to whoever owns the task it comes after, checked whenever someone is
   * given it or claims it. A named assignee who owns that task is refused.
   */
  differentReviewer?: boolean | DifferentReviewer;
};

export type WorkflowTaskAudienceEntry =
  | { kind: "user"; workosUserId: string; roles?: TaskAudienceRole[] }
  | { kind: "team"; teamId: string; roles?: TaskAudienceRole[] };

export type CreateWorkflowTaskJobError = {
  code:
    | "project_not_found"
    | "source_file_not_found"
    | "unsupported_source_file_format"
    | "assignee_not_found"
    | "invalid_task_audience"
    | "job_source_locale_not_in_project"
    | "job_target_locale_not_in_project"
    | "translate_task_cannot_wait"
    | "assignee_same_as_previous_review"
    | "after_job_not_found"
    | "task_job_create_failed"
    | typeof STRINGS_IN_ACTIVE_TASK_CODE
    | (string & {});
  message: string;
  details?: Record<string, unknown>;
};

const STEP_TITLE_PREFIX: Record<VisualTaskStep, string> = {
  translate: "Translate",
  edit: "Post-edit",
  proofread: "Proofread",
};

export class AfterJobNotFoundError extends Error {}

/**
 * Creates a job a person works on in the editor: translating from scratch, post-editing machine
 * output, or proofreading. Like a proofread job made in the app, it waits for review from the
 * start, is never queued for the translation agent, reserves no AI usage and takes none of the
 * organization's open job slots; the hourly creation rate applies. A post-edit or proofread task
 * that comes after an unfinished job starts as waiting instead (`waiting-task.ts`).
 */
export async function createWorkflowTaskJob(
  input: CreateWorkflowTaskJobInput,
): Promise<
  Result<
    { jobId: string; ownerUserId: string | null; status: "queued" | "waiting_for_review" },
    CreateWorkflowTaskJobError
  >
> {
  const prepared = await prepareWorkflowTaskJob(input);
  if (isErr(prepared)) {
    return prepared;
  }
  let inserted: InsertedWorkflowTask;
  try {
    inserted = await db.transaction((tx) => insertPreparedWorkflowTask(tx, prepared.value));
  } catch (error) {
    return err(workflowTaskInsertError(error));
  }
  return ok(await finishWorkflowTaskJob(prepared.value, inserted));
}

/**
 * A task checked and ready to insert: everything `createWorkflowTaskJob` works out before its
 * transaction. Several prepared tasks can be inserted in one transaction, as applying a job
 * template does (`apply-job-template.ts`).
 */
export type PreparedWorkflowTask = {
  input: CreateWorkflowTaskJobInput;
  jobId: string;
  title: string;
  fileFormat: string;
  metadata: Record<string, string>;
  ownerUserId: string | null;
  audience: { entries: TaskAudienceEntryInput[]; excludedUserIds: string[] } | null;
};

export type InsertedWorkflowTask = {
  status: "queued" | "waiting_for_review";
  repositorySourceFileId: string | null;
};

/** Checks a task and works out what to insert, without writing anything. */
export async function prepareWorkflowTaskJob(
  input: CreateWorkflowTaskJobInput,
): Promise<Result<PreparedWorkflowTask, CreateWorkflowTaskJobError>> {
  if (input.afterJobId && input.step === "translate") {
    return err({
      code: "translate_task_cannot_wait",
      message: "Only a post-edit or proofread task can come after another task.",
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
  if (!project) {
    return err({ code: "project_not_found", message: "Choose a project in this organization." });
  }
  if (await projectIsArchived(input.projectId)) return err(PROJECT_ARCHIVED_ERROR);

  const localeValidation = validateJobLocalesAgainstProject(project, {
    sourceLocale: input.sourceLocale,
    targetLocales: input.targetLocales,
  });
  if (isErr(localeValidation)) {
    return err(localeValidation.error);
  }

  const sourceFile = await getStoredFileForJobScope({
    organizationId: input.organizationId,
    projectId: input.projectId,
    fileId: input.sourceFileId,
  });
  if (
    !sourceFile ||
    !canUseUnscopedStoredFileAsJobSource({
      projectId: sourceFile.projectId,
      createdByUserId: sourceFile.createdByUserId,
    })
  ) {
    return err({ code: "source_file_not_found", message: "Source file not found." });
  }
  const fileFormat = inferSupportedTranslationFileFormat(sourceFile.filename);
  if (!fileFormat) {
    return err({
      code: "unsupported_source_file_format",
      message: "Unsupported source file format.",
    });
  }

  let audience: { entries: TaskAudienceEntryInput[]; excludedUserIds: string[] } | null = null;
  if (input.audience) {
    const resolved = await resolveWorkflowTaskAudience({
      organizationId: input.organizationId,
      audience: input.audience,
    });
    if (isErr(resolved)) {
      return err(resolved.error);
    }
    audience = resolved.value;
  }

  let ownerUserId: string | null = null;
  if (input.assigneeWorkosUserId && !audience) {
    const [owner] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .innerJoin(
        schema.organizationMemberships,
        eq(schema.organizationMemberships.userId, schema.users.id),
      )
      .where(
        and(
          eq(schema.users.workosUserId, input.assigneeWorkosUserId),
          eq(schema.organizationMemberships.organizationId, input.organizationId),
        ),
      )
      .limit(1);
    if (!owner) {
      return err({
        code: "assignee_not_found",
        message: "The assignee must be a member of this organization.",
      });
    }
    // Every task made here is on a file, so a vendor may own it, a translate task included
    // (`job-owner.ts`).
    const vendorAllowed = await refuseVendorOwnerUnlessFileTask({
      organizationId: input.organizationId,
      ownerUserId: owner.id,
      fileTask: true,
    });
    if (isErr(vendorAllowed)) {
      return err(vendorAllowed.error);
    }
    ownerUserId = owner.id;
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

  const sourcePath =
    sourceFile.metadata &&
    typeof sourceFile.metadata === "object" &&
    !Array.isArray(sourceFile.metadata) &&
    typeof sourceFile.metadata.sourcePath === "string"
      ? sourceFile.metadata.sourcePath
      : undefined;
  const metadata = mergeNativeFileTranslationJobMetadata(sourceFile.filename, {
    ...(sourcePath ? { sourcePath } : {}),
    ...input.metadata,
    workflowTaskStep: input.step,
  });
  const title =
    input.title?.trim() ||
    `${input.titlePrefix?.trim() || STEP_TITLE_PREFIX[input.step]}: ${metadata.title}`;
  const jobId = `job_${randomUUID()}`;
  return ok({ input, jobId, title, fileFormat, metadata, ownerUserId, audience });
}

/**
 * Inserts a prepared task in a transaction the caller holds. Throws `OrganizationJobBudgetExceededError`
 * or `AfterJobNotFoundError`, which `workflowTaskInsertError` turns into an error, so the caller's
 * transaction rolls back. A task may come after a job inserted earlier in the same transaction.
 * A caller inserting many tasks checks the budget once for all of them
 * (`assertOrganizationCanCreatePersonTasksInTransaction`) and passes `budgetChecked`.
 */
export async function insertPreparedWorkflowTask(
  tx: DatabaseTransaction,
  prepared: PreparedWorkflowTask,
  options?: { budgetChecked?: boolean },
): Promise<InsertedWorkflowTask> {
  const { input, jobId, title, fileFormat, metadata, ownerUserId, audience } = prepared;
  let repositorySourceFileId: string | null = null;
  let status: "queued" | "waiting_for_review" = "waiting_for_review";
  if (!options?.budgetChecked) {
    const budget = await assertOrganizationCanEnqueueTranslationJobInTransaction(
      tx,
      input.organizationId,
      { isPersonTask: true },
    );
    if (isErr(budget)) {
      throw new OrganizationJobBudgetExceededError(budget.error);
    }
  }

  const branchName = input.branchName?.trim() || undefined;
  const sourceFileVersion = await ensureRepositorySourceFileVersionForStoredFile({
    db: tx,
    organizationId: input.organizationId,
    projectId: input.projectId,
    fileId: input.sourceFileId,
    branchName,
  });
  repositorySourceFileId = sourceFileVersion?.repositorySourceFileId ?? null;

  if (input.afterJobId) {
    const afterStatus = await statusForTaskAfter(tx, {
      organizationId: input.organizationId,
      projectId: input.projectId,
      afterJobId: input.afterJobId,
    });
    if (!afterStatus) {
      throw new AfterJobNotFoundError();
    }
    status = afterStatus;
  }

  await insertJobs(tx, {
    values: {
      id: jobId,
      organizationId: input.organizationId,
      projectId: input.projectId,
      createdByUserId: input.createdByUserId ?? null,
      ownerUserId,
      assigneeType: ownerUserId ? "user" : null,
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
      kind: input.step === "translate" ? "translation" : "proofread",
      status,
      inputPayload: {
        sourceFileId: input.sourceFileId,
        fileFormat,
        sourceLocale: input.sourceLocale,
        targetLocales: input.targetLocales,
        metadata: { ...metadata, title },
        ...(branchName ? { branch: branchName } : {}),
      },
    },
  });
  await tx.insert(schema.translationJobDetails).values({
    jobId,
    type: "file",
    sourceFileVersionId: sourceFileVersion?.id ?? null,
  });
  // One unfinished task per string, step and language (`task-overlap.ts`).
  await refuseTaskSharingStrings(tx, {
    organizationId: input.organizationId,
    projectId: input.projectId,
    jobId,
  });
  if (audience) {
    await replaceTaskAudience(tx, {
      organizationId: input.organizationId,
      jobId,
      entries: audience.entries,
    });
  }
  return { status, repositorySourceFileId };
}

/** The error a failed `insertPreparedWorkflowTask` stands for. */
export function workflowTaskInsertError(error: unknown): CreateWorkflowTaskJobError {
  if (error instanceof OrganizationJobBudgetExceededError) {
    return { code: error.budgetError.code, message: error.budgetError.message };
  }
  if (error instanceof AfterJobNotFoundError) {
    return {
      code: "after_job_not_found",
      message: "The task to come after was not found in this project.",
    };
  }
  if (error instanceof StringsInActiveTaskFailure) {
    return error.toError();
  }
  return { code: "task_job_create_failed", message: "Unable to create the task." };
}

/**
 * What follows a committed insert: the activity log, giving an open `auto` task out, and the
 * task's Reports analysis. Returns the task's owner.
 */
export async function finishWorkflowTaskJob(
  prepared: PreparedWorkflowTask,
  inserted: InsertedWorkflowTask,
): Promise<{ jobId: string; ownerUserId: string | null; status: "queued" | "waiting_for_review" }> {
  const { input, jobId, audience } = prepared;
  const { status, repositorySourceFileId } = inserted;
  let ownerUserId = prepared.ownerUserId;

  await enqueueJobCreatedActivity({
    actorCredentialId: null,
    actorKind: "agent",
    actorUserId: null,
    jobId,
    kind: input.step === "translate" ? "translation" : "proofread",
    organizationId: input.organizationId,
    projectId: input.projectId,
    status,
    taskStep: input.step,
    assignment:
      audience && input.audience
        ? taskAssignmentSummary({ mode: input.audience.mode, entries: audience.entries })
        : null,
  });

  // An `auto` task made open is given out now; a waiting one when it opens (`openWaitingTasks`).
  if (input.audience?.mode === "auto" && status === "waiting_for_review") {
    const outcome = await autoAssignTask({ organizationId: input.organizationId, jobId });
    if (outcome.kind === "assigned") {
      ownerUserId = outcome.ownerUserId;
    }
  }

  // The task runs no agent, so Reports records its strings now, in the background.
  if (repositorySourceFileId) {
    await startTaskAnalysis({
      organizationId: input.organizationId,
      projectId: input.projectId,
      jobId,
      // Translate tasks are translation work; post-edit and proofread tasks are review work, as
      // the task's kind says, so a save in them is found by the open-task lookup for that step.
      step: input.step === "translate" ? "translation" : "review",
      sourceLocale: input.sourceLocale,
      targetLocales: input.targetLocales,
      repositorySourceFileId,
    });
  }

  return { jobId, ownerUserId, status };
}

/** Local user ids of workspace members, by WorkOS user id. Unknown ids are left out. */
async function localUserIdsByWorkosId(input: {
  organizationId: string;
  workosUserIds: string[];
}): Promise<Map<string, string>> {
  if (input.workosUserIds.length === 0) {
    return new Map();
  }
  const rows = await db
    .select({ id: schema.users.id, workosUserId: schema.users.workosUserId })
    .from(schema.users)
    .innerJoin(
      schema.organizationMemberships,
      eq(schema.organizationMemberships.userId, schema.users.id),
    )
    .where(
      and(
        inArray(schema.users.workosUserId, input.workosUserIds),
        eq(schema.organizationMemberships.organizationId, input.organizationId),
      ),
    );
  return new Map(rows.map((row) => [row.workosUserId, row.id]));
}

/** The workflow step's people (WorkOS ids) and teams, each with its roles, as audience entries. */
export async function resolveWorkflowTaskAudience(input: {
  organizationId: string;
  audience: NonNullable<CreateWorkflowTaskJobInput["audience"]>;
}): Promise<
  Result<
    { entries: TaskAudienceEntryInput[]; excludedUserIds: string[] },
    CreateWorkflowTaskJobError
  >
> {
  const workosUserIds = input.audience.entries.flatMap((entry) =>
    entry.kind === "user" ? [entry.workosUserId] : [],
  );
  const people = await localUserIdsByWorkosId({
    organizationId: input.organizationId,
    workosUserIds,
  });
  const missing = workosUserIds.filter((id) => !people.has(id));
  if (missing.length > 0) {
    return err({
      code: "assignee_not_found",
      message: "Every person to assign must be a member of this organization.",
    });
  }
  const validated = await validateTaskAudience({
    organizationId: input.organizationId,
    entries: input.audience.entries.map((entry) => {
      const roles = entry.roles && entry.roles.length > 0 ? entry.roles : null;
      return entry.kind === "user"
        ? { kind: "user" as const, userId: people.get(entry.workosUserId)!, roles }
        : { kind: "team" as const, teamId: entry.teamId, roles };
    }),
  });
  if (isErr(validated)) {
    return err(validated.error);
  }
  const excluded = await localUserIdsByWorkosId({
    organizationId: input.organizationId,
    workosUserIds: input.audience.excludeWorkosUserIds,
  });
  return ok({ entries: validated.value, excludedUserIds: [...new Set(excluded.values())] });
}
