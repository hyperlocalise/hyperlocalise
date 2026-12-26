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
import { createHash, randomUUID } from "node:crypto";

import { and, eq, inArray } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { PROJECT_ARCHIVED_ERROR, projectIsArchived } from "@/lib/projects/archived-project";
import { cancelledSet } from "@/lib/projects/jobs/cancel-native-job";
import {
  finishWorkflowTaskJob,
  insertPreparedWorkflowTask,
  prepareWorkflowTaskJob,
  workflowTaskInsertError,
  type CreateWorkflowTaskJobInput,
  type InsertedWorkflowTask,
  type PreparedWorkflowTask,
} from "@/lib/projects/jobs/create-workflow-task-job";
import {
  createFileTranslationJob,
  enqueueExistingFileTranslationJob,
} from "@/lib/projects/jobs/enqueue-file-translation-job";
import { memberCoversTaskLocales } from "@/lib/projects/jobs/task-audience";
import { openTasksWaitingFor } from "@/lib/projects/jobs/waiting-task";
import {
  isFileAwaitingSourceReview,
  SOURCE_REVIEW_PENDING_CODE,
  SOURCE_REVIEW_PENDING_FILE_MESSAGE,
} from "@/lib/projects/source-review/source-review";
import {
  assertOrganizationCanCreatePersonTasksInTransaction,
  checkOrganizationCanCreateJobs,
  OrganizationJobBudgetExceededError,
} from "@/lib/security/organization-operation-budget";
import type { GenerationTrigger } from "@/lib/translation/generation-provenance";
import type { JobQueue, TranslationJobEventData } from "@/lib/workflow/types";

import {
  expandJobTemplate,
  type ExpandedJobTemplateChain,
  type ExpandedJobTemplateStep,
} from "./expand-job-template";
import type { JobTemplateApplyBody, JobTemplateChain } from "./job-template-types";
import { getJobTemplate } from "./job-templates-service";

const logger = createLogger("apply-job-template");

/** How many tasks are checked at once before the insert. */
const PREPARE_CONCURRENCY = 8;

export type ApplyJobTemplateInput = {
  organizationId: string;
  templateId: string;
  body: JobTemplateApplyBody;
  /** Who applied it, kept as the maker of its tasks and AI jobs. */
  userId?: string | null;
  /** The visual workflow that applied it, kept on its tasks: its author is then their maker. */
  visualWorkflowId?: string;
  apiKeyId?: string | null;
  /** The same key and request returns the first apply's chains instead of making new ones. */
  idempotencyKey?: string;
  /** Starts the AI jobs of a template that begins with AI translation. */
  jobQueue: JobQueue<TranslationJobEventData>;
  /** Who started the AI jobs, kept in their generation provenance. */
  trigger?: GenerationTrigger;
  /** Only check and work out the chains; make nothing. */
  dryRun?: boolean;
  now?: Date;
};

export type ApplyJobTemplateResult = {
  template: { id: string; revision: number };
  chains: JobTemplateChain[];
  jobCount: number;
  /** True when the idempotency key returned an earlier apply. */
  replayed: boolean;
};

export type ApplyJobTemplateError = {
  code: string;
  message: string;
  details?: Record<string, unknown>;
};

/** SHA-256 of the apply request in a fixed field order, to refuse a key reused for another. */
export function hashJobTemplateApply(templateId: string, body: JobTemplateApplyBody): string {
  const steps = body.steps
    ? Object.keys(body.steps)
        .sort()
        .map((stepId) => [stepId, body.steps![stepId].assignment])
    : undefined;
  const canonical = {
    templateId,
    projectId: body.projectId,
    sourceFileIds: body.sourceFileIds,
    sourceLocale: body.sourceLocale,
    targetLocales: body.targetLocales,
    after: body.after,
    dueAt: body.dueAt ? new Date(body.dueAt).toISOString() : undefined,
    branch: body.branch,
    steps,
    revision: body.revision,
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

/**
 * Applies a job template: one chain of translate, post-edit and proofread tasks per file and
 * language, each after the one before, with an AI translation job per file first when the
 * template starts with one. A translate step is only ever a chain's first task. Every task is made in one transaction, so an apply makes all its tasks or none.
 * Nothing reads the template afterwards: the tasks are ordinary jobs.
 */
export async function applyJobTemplate(
  input: ApplyJobTemplateInput,
): Promise<Result<ApplyJobTemplateResult, ApplyJobTemplateError>> {
  const loaded = await getJobTemplate(input);
  if (isErr(loaded)) return loaded;
  const template = loaded.value;
  if (template.archivedAt) {
    return err({
      code: "job_template_archived",
      message: "This job template is archived. Restore it to apply it.",
    });
  }
  if (input.body.revision !== undefined && input.body.revision !== template.revision) {
    return err({
      code: "job_template_revision_conflict",
      message: "The job template changed since this was set up. Review it and try again.",
      details: { revision: template.revision },
    });
  }

  const requestHash = hashJobTemplateApply(template.id, input.body);
  if (input.idempotencyKey && !input.dryRun) {
    const replay = await findApplication(input.organizationId, input.idempotencyKey, requestHash);
    if (replay) return replay;
  }

  const [project] = await db
    .select({
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, input.body.projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  if (!project) {
    return err({ code: "project_not_found", message: "Choose a project in this organization." });
  }
  if (await projectIsArchived(input.body.projectId)) return err(PROJECT_ARCHIVED_ERROR);
  const sourceLocale = input.body.sourceLocale ?? project.sourceLocale;
  if (!sourceLocale) {
    return err({
      code: "job_source_locale_not_in_project",
      message: "Set the project's source language, or say which to translate from.",
    });
  }
  const targetLocales = input.body.targetLocales?.length
    ? input.body.targetLocales
    : (project.targetLocales ?? []);
  const sourceFileIds = [...new Set(input.body.sourceFileIds)];

  const expanded = expandJobTemplate({
    template,
    sourceFileIds,
    targetLocales: [...new Set(targetLocales)],
    after: input.body.after,
    dueAt: input.body.dueAt ? new Date(input.body.dueAt) : undefined,
    overrides: input.body.steps,
    now: input.now ?? new Date(),
    newChainId: () => `chain_${randomUUID()}`,
  });
  if (isErr(expanded)) return expanded;

  // A step names one person for every language. Where that person's project access does not
  // cover a chain's language, its task is made without an owner instead of given to them.
  const uncovered = await directAssigneesOutsideLocales({
    organizationId: input.organizationId,
    projectId: input.body.projectId,
    chains: expanded.value.chains,
  });

  // Check every task before making anything; each chain's first task comes after the job given.
  type PlannedTask = { chain: ExpandedJobTemplateChain; index: number };
  const planned: PlannedTask[] = expanded.value.chains.flatMap((chain) =>
    chain.steps.map((_, index) => ({ chain, index })),
  );
  const preparedResults = await mapWithConcurrency(
    planned,
    PREPARE_CONCURRENCY,
    ({ chain, index }) =>
      prepareWorkflowTaskJob(
        taskInput({
          organizationId: input.organizationId,
          projectId: input.body.projectId,
          createdByUserId: input.userId ?? null,
          visualWorkflowId: input.visualWorkflowId,
          sourceLocale,
          branch: input.body.branch,
          chain,
          step: chain.steps[index],
          afterJobId: index === 0 ? input.body.after : undefined,
          leaveUnassigned: isUncovered(uncovered, chain.steps[index], chain.targetLocale),
        }),
      ),
  );
  const prepared: PreparedWorkflowTask[] = [];
  for (const [position, result] of preparedResults.entries()) {
    if (isErr(result)) {
      const { chain, index } = planned[position];
      return err({
        ...result.error,
        details: {
          stepId: chain.steps[index].stepId,
          sourceFileId: chain.sourceFileId,
          targetLocale: chain.targetLocale,
        },
      });
    }
    prepared.push(result.value);
  }

  if (expanded.value.aiHead) {
    for (const sourceFileId of sourceFileIds) {
      const waits = await isFileAwaitingSourceReview({
        projectId: input.body.projectId,
        storedFileId: sourceFileId,
        branchName: input.body.branch,
      });
      if (waits) {
        return err({
          code: SOURCE_REVIEW_PENDING_CODE,
          message: SOURCE_REVIEW_PENDING_FILE_MESSAGE,
          details: { sourceFileId },
        });
      }
    }
  }

  // Check the hourly rate for the whole apply before making anything, AI jobs included, so a
  // dry run gives the same answer and a refused apply uses up none of the hour's jobs.
  const rate = await checkOrganizationCanCreateJobs(
    db,
    input.organizationId,
    expanded.value.jobCount,
  );
  if (isErr(rate)) return rate;

  if (input.dryRun) {
    return ok({
      template: { id: template.id, revision: template.revision },
      chains: chainsOf(planned, prepared, new Map(), null),
      jobCount: expanded.value.jobCount,
      replayed: false,
    });
  }

  // A template that starts with AI translation makes one AI job per file, for every language.
  const aiJobIds = new Map<string, string>();
  if (expanded.value.aiHead) {
    for (const sourceFileId of sourceFileIds) {
      const created = await createFileTranslationJob({
        organizationId: input.organizationId,
        projectId: input.body.projectId,
        createdByUserId: input.userId ?? null,
        apiKeyId: input.apiKeyId ?? null,
        assigneeType: "agent",
        sourceFileId,
        sourceLocale,
        targetLocales,
        branchName: input.body.branch ?? null,
        metadata: {
          jobTemplateId: template.id,
          jobTemplateRevision: String(template.revision),
        },
      });
      if (!created.ok) {
        await cancelUnusedJobs(input.organizationId, [...aiJobIds.values()]);
        return err({ code: created.code, message: created.message, details: { sourceFileId } });
      }
      aiJobIds.set(sourceFileId, created.jobId);
    }
  }

  // Each task comes after the one before it in its chain, or the file's AI job.
  for (const [position, { chain, index }] of planned.entries()) {
    const afterJobId =
      index > 0
        ? prepared[position - 1].jobId
        : (aiJobIds.get(chain.sourceFileId) ?? input.body.after);
    prepared[position] = {
      ...prepared[position],
      input: { ...prepared[position].input, afterJobId },
    };
  }

  const chains = chainsOf(planned, prepared, aiJobIds, null);
  let inserted: InsertedWorkflowTask[];
  try {
    inserted = await db.transaction(async (tx) => {
      // Once for every task: the AI jobs made above already count among the hour's jobs.
      const budget = await assertOrganizationCanCreatePersonTasksInTransaction(
        tx,
        input.organizationId,
        prepared.length,
      );
      if (isErr(budget)) throw new OrganizationJobBudgetExceededError(budget.error);
      const rows: InsertedWorkflowTask[] = [];
      for (const task of prepared) {
        rows.push(await insertPreparedWorkflowTask(tx, task, { budgetChecked: true }));
      }
      if (input.idempotencyKey) {
        const insertedApplication = await tx
          .insert(schema.jobTemplateApplications)
          .values({
            organizationId: input.organizationId,
            templateId: template.id,
            idempotencyKey: input.idempotencyKey,
            requestHash,
            result: {
              template: { id: template.id, revision: template.revision },
              chains: withStatuses(chains, rows, aiJobIds),
              jobCount: expanded.value.jobCount,
            },
          })
          .onConflictDoNothing()
          .returning({ id: schema.jobTemplateApplications.id });
        if (insertedApplication.length === 0) {
          throw new ApplicationRaceError();
        }
      }
      return rows;
    });
  } catch (error) {
    await cancelUnusedJobs(input.organizationId, [...aiJobIds.values()]);
    if (error instanceof ApplicationRaceError && input.idempotencyKey) {
      const replay = await findApplication(input.organizationId, input.idempotencyKey, requestHash);
      if (replay) return replay;
    }
    return err(workflowTaskInsertError(error));
  }

  // An AI job that cannot start is cancelled and the tasks after it opened without machine
  // translation, instead of waiting for a job nothing will run: a cancelled job opens nothing by
  // itself (`waiting-task.ts`).
  const aiStatuses = new Map<string, string>();
  for (const jobId of aiJobIds.values()) {
    const enqueued = await enqueueExistingFileTranslationJob({
      organizationId: input.organizationId,
      jobId,
      jobQueue: input.jobQueue,
      trigger: input.trigger,
    });
    if (enqueued.ok) continue;
    logger.warn(
      { jobId, templateId: template.id, code: enqueued.code },
      "job template AI job could not start; cancelling it so its tasks open",
    );
    const cancelled = await cancelJobs(input.organizationId, [jobId], {
      code: "job_template_ai_translation_not_started",
      message: "AI translation could not start, so the tasks after it opened without it.",
    });
    aiStatuses.set(jobId, cancelled ? "cancelled" : "failed");
    if (cancelled) {
      await openTasksWaitingFor(db, {
        organizationId: input.organizationId,
        afterJobIds: [jobId],
      });
    }
  }
  for (const [position, task] of prepared.entries()) {
    await finishWorkflowTaskJob(task, inserted[position]);
  }

  const result: ApplyJobTemplateResult = {
    template: { id: template.id, revision: template.revision },
    chains: withStatuses(chains, inserted, aiJobIds, aiStatuses),
    jobCount: expanded.value.jobCount,
    replayed: false,
  };
  if (input.idempotencyKey && aiStatuses.size > 0) {
    await storeApplicationResult(input.organizationId, input.idempotencyKey, result);
  }
  return ok(result);
}

class ApplicationRaceError extends Error {}

function taskInput(input: {
  organizationId: string;
  projectId: string;
  createdByUserId: string | null;
  visualWorkflowId?: string;
  sourceLocale: string;
  branch?: string;
  chain: ExpandedJobTemplateChain;
  step: ExpandedJobTemplateStep;
  afterJobId?: string;
  /** Make the task with no owner although the step names one (`directAssigneesOutsideLocales`). */
  leaveUnassigned?: boolean;
}): CreateWorkflowTaskJobInput {
  const { step, chain } = input;
  const assignment = step.assignment;
  return {
    organizationId: input.organizationId,
    projectId: input.projectId,
    createdByUserId: input.createdByUserId,
    sourceFileId: chain.sourceFileId,
    sourceLocale: input.sourceLocale,
    targetLocales: [chain.targetLocale],
    step: step.step,
    titlePrefix: step.titlePrefix,
    dueAt: step.dueAt,
    afterJobId: input.afterJobId,
    metadata: input.visualWorkflowId
      ? { ...step.metadata, visualWorkflowId: input.visualWorkflowId }
      : step.metadata,
    branchName: input.branch ?? null,
    differentReviewer: step.differentReviewer,
    ...(assignment.mode === "direct" && !input.leaveUnassigned
      ? { assigneeWorkosUserId: assignment.workosUserId }
      : {}),
    ...(assignment.mode === "claim" || assignment.mode === "auto"
      ? {
          audience: {
            mode: assignment.mode,
            ...(assignment.mode === "auto" ? { strategy: assignment.strategy } : {}),
            entries: assignment.audience,
            excludeWorkosUserIds: [],
            claimWithinHours: step.claimWithinHours,
          },
        }
      : {}),
  };
}

/** Pairs of a direct step's person (WorkOS id) and a language their project access leaves out. */
type UncoveredAssignees = Set<string>;

function uncoveredKey(workosUserId: string, locale: string): string {
  return JSON.stringify([workosUserId, locale]);
}

function isUncovered(
  uncovered: UncoveredAssignees,
  step: ExpandedJobTemplateStep,
  locale: string,
): boolean {
  return (
    step.assignment.mode === "direct" &&
    uncovered.has(uncoveredKey(step.assignment.workosUserId, locale))
  );
}

/**
 * The direct assignees whose project access grants leave out a chain's language
 * (`memberCoversTaskLocales`). A person who is not a member is left to the task's own check.
 */
async function directAssigneesOutsideLocales(input: {
  organizationId: string;
  projectId: string;
  chains: ExpandedJobTemplateChain[];
}): Promise<UncoveredAssignees> {
  const pairs = new Map<string, { workosUserId: string; locale: string }>();
  for (const chain of input.chains) {
    for (const step of chain.steps) {
      if (step.assignment.mode !== "direct") continue;
      const { workosUserId } = step.assignment;
      pairs.set(uncoveredKey(workosUserId, chain.targetLocale), {
        workosUserId,
        locale: chain.targetLocale,
      });
    }
  }
  const uncovered: UncoveredAssignees = new Set();
  if (pairs.size === 0) return uncovered;
  const workosUserIds = [...new Set([...pairs.values()].map((pair) => pair.workosUserId))];
  const members = await db
    .select({ id: schema.users.id, workosUserId: schema.users.workosUserId })
    .from(schema.users)
    .innerJoin(
      schema.organizationMemberships,
      eq(schema.organizationMemberships.userId, schema.users.id),
    )
    .where(
      and(
        inArray(schema.users.workosUserId, workosUserIds),
        eq(schema.organizationMemberships.organizationId, input.organizationId),
      ),
    );
  const localIds = new Map(members.map((member) => [member.workosUserId, member.id]));
  const checks = await mapWithConcurrency(
    [...pairs.entries()],
    PREPARE_CONCURRENCY,
    async ([key, pair]) => {
      const userId = localIds.get(pair.workosUserId);
      const covered =
        !userId ||
        (await memberCoversTaskLocales({
          organizationId: input.organizationId,
          projectId: input.projectId,
          userId,
          locales: [pair.locale],
        }));
      return { key, covered };
    },
  );
  for (const check of checks) {
    if (!check.covered) uncovered.add(check.key);
  }
  return uncovered;
}

function chainsOf(
  planned: { chain: ExpandedJobTemplateChain; index: number }[],
  prepared: PreparedWorkflowTask[],
  aiJobIds: Map<string, string>,
  status: string | null,
): JobTemplateChain[] {
  const chains = new Map<string, JobTemplateChain>();
  for (const [position, { chain, index }] of planned.entries()) {
    let entry = chains.get(chain.chainId);
    if (!entry) {
      const aiJobId = aiJobIds.get(chain.sourceFileId);
      entry = {
        chainId: chain.chainId,
        sourceFileId: chain.sourceFileId,
        targetLocale: chain.targetLocale,
        jobs: aiJobId
          ? [{ id: aiJobId, stepId: null, kind: "translation", status: "queued", after: null }]
          : [],
      };
      chains.set(chain.chainId, entry);
    }
    entry.jobs.push({
      id: prepared[position].jobId,
      stepId: chain.steps[index].stepId,
      // A translate task is a translation job; post-edit and proofread tasks are proofread jobs.
      kind: chain.steps[index].step === "translate" ? "translation" : "proofread",
      status: status ?? "planned",
      after: prepared[position].input.afterJobId ?? null,
    });
  }
  return [...chains.values()];
}

function withStatuses(
  chains: JobTemplateChain[],
  inserted: InsertedWorkflowTask[],
  aiJobIds: Map<string, string>,
  aiStatuses: Map<string, string> = new Map(),
): JobTemplateChain[] {
  const aiIds = new Set(aiJobIds.values());
  let position = 0;
  return chains.map((chain) => ({
    ...chain,
    jobs: chain.jobs.map((job) => {
      if (aiIds.has(job.id)) return { ...job, status: aiStatuses.get(job.id) ?? job.status };
      const status = inserted[position]?.status ?? job.status;
      position += 1;
      return { ...job, status };
    }),
  }));
}

async function findApplication(
  organizationId: string,
  idempotencyKey: string,
  requestHash: string,
): Promise<Result<ApplyJobTemplateResult, ApplyJobTemplateError> | null> {
  const [row] = await db
    .select({
      requestHash: schema.jobTemplateApplications.requestHash,
      result: schema.jobTemplateApplications.result,
    })
    .from(schema.jobTemplateApplications)
    .where(
      and(
        eq(schema.jobTemplateApplications.organizationId, organizationId),
        eq(schema.jobTemplateApplications.idempotencyKey, idempotencyKey),
      ),
    )
    .limit(1);
  if (!row) return null;
  if (row.requestHash !== requestHash) {
    return err({
      code: "idempotency_key_conflict",
      message: "This idempotency key was already used to apply a different request.",
    });
  }
  const stored = row.result as Omit<ApplyJobTemplateResult, "replayed">;
  return ok({ ...stored, replayed: true });
}

/** Cancels AI jobs made for an apply that then failed, so they never run. */
async function cancelUnusedJobs(organizationId: string, jobIds: string[]): Promise<void> {
  await cancelJobs(organizationId, jobIds, {
    code: "job_template_apply_failed",
    message: "The job template could not be applied.",
  });
}

/** Cancels the jobs; true when the update went through. Best effort: never throws. */
async function cancelJobs(
  organizationId: string,
  jobIds: string[],
  reason: { code: string; message: string },
): Promise<boolean> {
  if (jobIds.length === 0) return true;
  try {
    await updateJobs(db, {
      set: cancelledSet(reason.code, reason.message),
      where: and(eq(schema.jobs.organizationId, organizationId), inArray(schema.jobs.id, jobIds)),
    });
    return true;
  } catch (error) {
    logger.warn(
      { jobIds, code: reason.code, error: error instanceof Error ? error.name : "unknown" },
      "job template could not cancel jobs",
    );
    return false;
  }
}

/** Replaces the stored result, so a retry with the same key replays the jobs' real statuses. */
async function storeApplicationResult(
  organizationId: string,
  idempotencyKey: string,
  result: ApplyJobTemplateResult,
): Promise<void> {
  const { replayed: _replayed, ...stored } = result;
  try {
    await db
      .update(schema.jobTemplateApplications)
      .set({ result: stored })
      .where(
        and(
          eq(schema.jobTemplateApplications.organizationId, organizationId),
          eq(schema.jobTemplateApplications.idempotencyKey, idempotencyKey),
        ),
      );
  } catch (error) {
    logger.warn(
      { templateId: result.template.id, error: error instanceof Error ? error.name : "unknown" },
      "job template could not update the stored apply result",
    );
  }
}
