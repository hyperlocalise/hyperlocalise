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

import { and, desc, eq, isNull } from "drizzle-orm";
import { tool } from "ai";
import { z } from "zod";

import * as schema from "@/lib/database/schema";
import { isJobCreateAllowed } from "@/api/auth/capability-guards";
import {
  ensureRepositorySourceFileVersionForStoredFile,
  getStoredFileForJobScope,
} from "@/lib/file-storage/records";
import {
  maxTranslationMetadataEntries,
  targetLocalesSchema,
} from "@/api/routes/project/job.schema";
import { PROJECT_ARCHIVED_ERROR, projectIsArchived } from "@/lib/projects/archived-project";
import {
  isFileAwaitingSourceReview,
  SOURCE_REVIEW_PENDING_CODE,
  SOURCE_REVIEW_PENDING_FILE_MESSAGE,
} from "@/lib/projects/source-review/source-review";
import {
  inferSupportedFileTranslationFileFormat,
  supportedFileTranslationFileFormats,
} from "@/lib/translation/file-formats";
import { withoutTranslationModelMetadata } from "@/lib/translation/translation-model-choice";
import { createReviewJobEventQueue, createTranslationJobEventQueue } from "@/lib/workflow/queues";
import {
  formatUsageControlError,
  reserveUsageEvent,
  usageFeatureIds,
} from "@/lib/billing/usage-control";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import {
  enqueueJobCreatedActivity,
  enqueueJobFailedActivity,
} from "@/lib/activity-log/job-automation-events";
import { assertOrganizationCanEnqueueTranslationJobInTransaction } from "@/lib/security/organization-operation-budget";
import type { DatabaseTransaction } from "@/lib/database/client";
import { insertJobs, updateJobs } from "@/lib/job-change-events/job-writes";

import {
  toolAccessibleJobsWhere,
  toolCanAccessStoredFile,
  toolCanAccessProject,
} from "@/lib/agent-runtime/tools/tool-access";
import type { ToolContext } from "@/lib/agent-contracts/tool-context";

const jobKinds = [
  "translation",
  "research",
  "review",
  "proofread",
  "sync",
  "asset_management",
] as const;
type JobKind = (typeof jobKinds)[number];
type JobRecord = typeof schema.jobs.$inferSelect;

function queuedJobUsageBilling(kind: JobKind) {
  switch (kind) {
    case "translation":
      return {
        featureId: usageFeatureIds.translationJobs,
        source: "translation_job_create",
        operationKeySuffix: "translation_jobs",
      } as const;
    case "research":
      return {
        featureId: usageFeatureIds.agentRuns,
        source: "research_job_create",
        operationKeySuffix: "research",
      } as const;
    default:
      return {
        featureId: usageFeatureIds.agentRuns,
        source: `${kind}_job_create`,
        operationKeySuffix: kind,
      } as const;
  }
}

const jobQueue = createTranslationJobEventQueue();
const reviewJobQueue = createReviewJobEventQueue();

type JobCreationError =
  | { code: "job_permission_denied"; message: string }
  | { code: "job_insert_failed"; message: string }
  | { code: "job_idempotency_conflict"; message: string }
  | { code: "organization_job_budget_exceeded"; message: string }
  | { code: "usage_event_reservation_failed"; message: string }
  | { code: typeof SOURCE_REVIEW_PENDING_CODE; message: string };

export type TranslationJobError =
  | { code: "translation_job_permission_denied"; message: string }
  | { code: "translation_job_project_missing"; message: string }
  | { code: "translation_job_project_inaccessible"; message: string }
  | { code: "translation_job_project_archived"; message: string }
  | { code: "translation_job_invalid_input"; message: string }
  | { code: "translation_job_source_file_missing"; message: string }
  | { code: "translation_job_source_file_format_unsupported"; message: string }
  | { code: "translation_job_queue_unavailable"; message: string }
  | JobCreationError;

export type CreateTranslationJobToolError =
  | TranslationJobError
  | { code: "review_job_project_missing"; message: string }
  | { code: "review_job_queue_unavailable"; message: string };

class JobCreationRollbackError extends Error {
  constructor(readonly jobError: JobCreationError) {
    super(jobError.message);
  }
}

function formatCreateTranslationJobToolError(error: CreateTranslationJobToolError): string {
  return error.message;
}

function jobInsertFailedError(): JobCreationError {
  return { code: "job_insert_failed", message: "Failed to create job: no row returned." };
}

function jobCreatePermissionDeniedError(): JobCreationError {
  return {
    code: "job_permission_denied",
    message: "You do not have permission to create jobs.",
  };
}

function assertAgentJobCreateAllowed(ctx: ToolContext): Result<void, JobCreationError> {
  if (!isJobCreateAllowed(ctx.membershipRole)) {
    return err(jobCreatePermissionDeniedError());
  }

  return ok(undefined);
}

async function assertAgentOrganizationJobBudget(
  tx: DatabaseTransaction,
  organizationId: string,
): Promise<Result<void, JobCreationError>> {
  const budget = await assertOrganizationCanEnqueueTranslationJobInTransaction(tx, organizationId);
  if (isErr(budget)) {
    return err({
      code: "organization_job_budget_exceeded",
      message: budget.error.message,
    });
  }

  return ok(undefined);
}

function usageReservationFailedError(message: string): JobCreationError {
  return { code: "usage_event_reservation_failed", message };
}

function rollbackJobCreation(error: JobCreationError): never {
  throw new JobCreationRollbackError(error);
}

async function reserveQueuedJobUsage(input: {
  db: Parameters<typeof reserveUsageEvent>[0]["db"];
  ctx: ToolContext;
  job: Pick<JobRecord, "id">;
  kind: JobKind;
  interactionId?: string | null;
}): Promise<Result<void, JobCreationError>> {
  const billing = queuedJobUsageBilling(input.kind);
  const usageEventResult = await reserveUsageEvent({
    db: input.db,
    organizationId: input.ctx.organizationId,
    featureId: billing.featureId,
    operationKey: `job:${input.job.id}:${billing.operationKeySuffix}`,
    source: billing.source,
    jobId: input.job.id,
    interactionId:
      input.interactionId === undefined
        ? input.ctx.conversationId
        : (input.interactionId ?? undefined),
    quantity: 1,
  });

  if (isErr(usageEventResult)) {
    return err(usageReservationFailedError(formatUsageControlError(usageEventResult.error)));
  }

  return ok(undefined);
}

export function createUnavailableJobKindTool(capability: string) {
  return tool({
    description: `Explain that ${capability} jobs are not available yet. Use this when the user asks Hyperlocalise to create or run that kind of durable job.`,
    inputSchema: z.object({
      request: z.string().optional().describe("The user's request, if useful for the response."),
    }),
    execute: async () => ({
      success: false,
      code: "job_kind_unavailable",
      error: `${capability} jobs are not available yet. Hyperlocalise can create and run translation jobs today; this request needs a future worker before it can be queued safely.`,
    }),
  });
}

const baseJobSelect = {
  id: schema.jobs.id,
  organizationId: schema.jobs.organizationId,
  projectId: schema.jobs.projectId,
  kind: schema.jobs.kind,
  status: schema.jobs.status,
  inputPayload: schema.jobs.inputPayload,
  outcomePayload: schema.jobs.outcomePayload,
  lastError: schema.jobs.lastError,
  workflowRunId: schema.jobs.workflowRunId,
  interactionId: schema.jobs.interactionId,
  contextSnapshot: schema.jobs.contextSnapshot,
  createdAt: schema.jobs.createdAt,
  updatedAt: schema.jobs.updatedAt,
  completedAt: schema.jobs.completedAt,
};

function createJobId() {
  return `job_${randomUUID()}`;
}

function getJobProjectId(ctx: ToolContext, projectId?: string | null) {
  return projectId ?? ctx.projectId;
}

async function getJobDetails(ctx: ToolContext, jobId: string) {
  const [job] = await ctx.db
    .select({
      ...baseJobSelect,
      translationType: schema.translationJobDetails.type,
      translationOutcomeKind: schema.translationJobDetails.outcomeKind,
      reviewCriteria: schema.reviewJobDetails.criteria,
      reviewTargetLocale: schema.reviewJobDetails.targetLocale,
      reviewConfig: schema.reviewJobDetails.config,
      syncConnectorKind: schema.syncJobDetails.connectorKind,
      syncDirection: schema.syncJobDetails.direction,
      syncExternalIdentifiers: schema.syncJobDetails.externalIdentifiers,
      assetType: schema.assetManagementJobDetails.assetType,
      assetOperation: schema.assetManagementJobDetails.operation,
      assetConfig: schema.assetManagementJobDetails.config,
    })
    .from(schema.jobs)
    .leftJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .leftJoin(schema.reviewJobDetails, eq(schema.reviewJobDetails.jobId, schema.jobs.id))
    .leftJoin(schema.syncJobDetails, eq(schema.syncJobDetails.jobId, schema.jobs.id))
    .leftJoin(
      schema.assetManagementJobDetails,
      eq(schema.assetManagementJobDetails.jobId, schema.jobs.id),
    )
    .where(and(eq(schema.jobs.id, jobId), await toolAccessibleJobsWhere(ctx)))
    .limit(1);

  if (!job) {
    return err({ code: "job_not_found" as const, jobId });
  }

  return ok({
    id: job.id,
    organizationId: job.organizationId,
    projectId: job.projectId,
    kind: job.kind,
    status: job.status,
    inputPayload: job.inputPayload,
    outcomePayload: job.outcomePayload,
    lastError: job.lastError,
    workflowRunId: job.workflowRunId,
    interactionId: job.interactionId,
    contextSnapshot: job.contextSnapshot,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    completedAt: job.completedAt,
    details:
      job.kind === "translation"
        ? { type: job.translationType, outcomeKind: job.translationOutcomeKind }
        : job.kind === "review" || job.kind === "proofread"
          ? {
              criteria: job.reviewCriteria,
              targetLocale: job.reviewTargetLocale,
              config: job.reviewConfig,
            }
          : job.kind === "sync"
            ? {
                connectorKind: job.syncConnectorKind,
                direction: job.syncDirection,
                externalIdentifiers: job.syncExternalIdentifiers,
              }
            : job.kind === "asset_management"
              ? {
                  assetType: job.assetType,
                  operation: job.assetOperation,
                  config: job.assetConfig,
                }
              : null,
  });
}

function queuedJobValues(
  ctx: ToolContext,
  input: {
    jobId?: string;
    kind: JobKind;
    projectId?: string | null;
    inputPayload: unknown;
    interactionId?: string | null;
  },
) {
  return {
    id: input.jobId ?? createJobId(),
    organizationId: ctx.organizationId,
    projectId: getJobProjectId(ctx, input.projectId),
    kind: input.kind,
    status: "queued" as const,
    inputPayload: input.inputPayload,
    interactionId: input.interactionId === undefined ? ctx.conversationId : input.interactionId,
    createdByUserId: ctx.localUserId,
  };
}

async function createQueuedJob(
  ctx: ToolContext,
  input: Parameters<typeof queuedJobValues>[1],
): Promise<Result<JobRecord, JobCreationError>> {
  const permissionResult = assertAgentJobCreateAllowed(ctx);
  if (isErr(permissionResult)) {
    return permissionResult;
  }

  try {
    const job = await ctx.db.transaction(async (tx) => {
      const budgetResult = await assertAgentOrganizationJobBudget(tx, ctx.organizationId);
      if (isErr(budgetResult)) {
        rollbackJobCreation(budgetResult.error);
      }

      const [createdJob] = await insertJobs(tx, {
        values: queuedJobValues(ctx, input),
        returning: "all",
      });

      if (!createdJob) {
        rollbackJobCreation(jobInsertFailedError());
      }

      const usageResult = await reserveQueuedJobUsage({
        db: tx,
        ctx,
        job: createdJob,
        kind: input.kind,
      });
      if (isErr(usageResult)) {
        rollbackJobCreation(usageResult.error);
      }

      return createdJob;
    });

    await enqueueJobCreatedActivity({
      actorCredentialId: null,
      actorKind: "agent",
      actorUserId: ctx.localUserId ?? null,
      jobId: job.id,
      kind: job.kind,
      organizationId: job.organizationId,
      projectId: job.projectId,
      status: job.status,
    });

    return ok(job);
  } catch (error) {
    if (error instanceof JobCreationRollbackError) {
      return err(error.jobError);
    }
    throw error;
  }
}

const createTranslationJobInputSchema = z.object({
  type: z.enum(["string", "file"]).describe("Translation job type."),
  sourceText: z.string().optional().describe("Source text for string jobs."),
  sourceFileId: z.string().optional().describe("Source file ID for file jobs."),
  fileFormat: z
    .enum(supportedFileTranslationFileFormats)
    .optional()
    .describe("File format for file jobs."),
  sourceLocale: z
    .string()
    .describe('BCP-47 source locale tag, or "auto" when the source locale is unknown.'),
  targetLocales: targetLocalesSchema.describe("List of BCP-47 target locale tags."),
  context: z.string().optional().describe("Optional job-level translation context."),
  metadata: z
    .record(z.string().max(100), z.string().max(1000))
    .refine((metadata) => Object.keys(metadata).length <= maxTranslationMetadataEntries, {
      message: `metadata must contain at most ${maxTranslationMetadataEntries} entries`,
    })
    .optional()
    .describe("Optional key-value metadata."),
  maxLength: z
    .number()
    .positive()
    .optional()
    .describe("Optional maximum string length for string jobs."),
});

export type CreateTranslationJobInput = z.infer<typeof createTranslationJobInputSchema>;

export type CreateTranslationJobError = TranslationJobError;

export type CreateTranslationJobResult = {
  jobId: string;
  type: CreateTranslationJobInput["type"];
  status: "queued" | "enqueued";
  workflowRunIds: string[];
};

type CreateTranslationJobOptions = {
  jobId?: string;
  interactionId?: string | null;
};

type TranslationJobRecordResult = {
  job: JobRecord;
  created: boolean;
};

type PreparedTranslationJobInput = {
  sourceFileId?: string;
  inputPayload: unknown;
};

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }

  if (value && typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, entryValue]) => entryValue !== undefined)
      .sort(([left], [right]) => left.localeCompare(right));

    return `{${entries
      .map(([key, entryValue]) => `${JSON.stringify(key)}:${canonicalJson(entryValue)}`)
      .join(",")}}`;
  }

  return JSON.stringify(value) ?? "undefined";
}

function translationJobInputError(message: string): TranslationJobError {
  return { code: "translation_job_invalid_input", message };
}

async function prepareTranslationJobInput(
  ctx: ToolContext,
  input: CreateTranslationJobInput,
): Promise<Result<PreparedTranslationJobInput, TranslationJobError>> {
  if (!isJobCreateAllowed(ctx.membershipRole)) {
    return err({
      code: "translation_job_permission_denied",
      message: "You do not have permission to create translation jobs.",
    });
  }

  if (!ctx.projectId) {
    return err({
      code: "translation_job_project_missing",
      message:
        "No project is attached to this conversation. Attach a project before creating a translation job.",
    });
  }

  if (!(await toolCanAccessProject(ctx, ctx.projectId))) {
    return err({
      code: "translation_job_project_inaccessible",
      message: "The attached project is not accessible in this workspace.",
    });
  }

  if (await projectIsArchived(ctx.projectId)) {
    return err({
      code: "translation_job_project_archived",
      message: PROJECT_ARCHIVED_ERROR.message,
    });
  }

  if (input.type === "string" && !input.sourceText?.trim()) {
    return err(translationJobInputError("sourceText is required for string translation jobs."));
  }

  const sourceFileId = input.type === "file" ? input.sourceFileId?.trim() : undefined;

  if (input.type === "file") {
    if (!sourceFileId) {
      return err(translationJobInputError("sourceFileId is required for file translation jobs."));
    }

    if (!input.fileFormat) {
      return err(translationJobInputError("fileFormat is required for file translation jobs."));
    }

    const sourceFile = await getStoredFileForJobScope({
      organizationId: ctx.organizationId,
      projectId: ctx.projectId,
      fileId: sourceFileId,
    });

    if (!sourceFile) {
      return err({
        code: "translation_job_source_file_missing",
        message: "Source file was not found for this organization or project.",
      });
    }

    if (!(await toolCanAccessStoredFile(ctx, sourceFile))) {
      return err({
        code: "translation_job_source_file_missing",
        message: "Source file was not found for this organization or project.",
      });
    }

    const inferredFileFormat = inferSupportedFileTranslationFileFormat(sourceFile.filename);
    if (!inferredFileFormat) {
      return err({
        code: "translation_job_source_file_format_unsupported",
        message: "Source file extension is not supported for translation jobs.",
      });
    }

    if (inferredFileFormat !== input.fileFormat) {
      return err(
        translationJobInputError(
          `fileFormat must match source file extension: expected ${inferredFileFormat}.`,
        ),
      );
    }
  }

  const inputPayload =
    input.type === "string"
      ? {
          sourceText: input.sourceText,
          sourceLocale: input.sourceLocale,
          targetLocales: input.targetLocales,
          metadata: withoutTranslationModelMetadata(input.metadata),
          context: input.context,
          maxLength: input.maxLength,
        }
      : {
          sourceFileId,
          fileFormat: input.fileFormat,
          sourceLocale: input.sourceLocale,
          targetLocales: input.targetLocales,
          metadata: withoutTranslationModelMetadata(input.metadata),
        };

  return ok(sourceFileId ? { sourceFileId, inputPayload } : { inputPayload });
}

async function createTranslationJobRecord(
  ctx: ToolContext,
  input: CreateTranslationJobInput,
  preparedInput: PreparedTranslationJobInput,
  options?: CreateTranslationJobOptions,
): Promise<Result<TranslationJobRecordResult, JobCreationError>> {
  try {
    const recordResult = await ctx.db.transaction(async (tx) => {
      const [createdJob] = await insertJobs(tx, {
        values: queuedJobValues(ctx, {
          jobId: options?.jobId,
          kind: "translation",
          inputPayload: preparedInput.inputPayload,
          interactionId: options?.interactionId,
        }),
        onConflict: { action: "doNothing" },
        returning: "all",
      });

      if (!createdJob) {
        if (!options?.jobId) {
          rollbackJobCreation(jobInsertFailedError());
        }

        const [existingJob] = await tx
          .select()
          .from(schema.jobs)
          .where(
            and(
              eq(schema.jobs.id, options.jobId),
              eq(schema.jobs.organizationId, ctx.organizationId),
              eq(schema.jobs.kind, "translation"),
            ),
          )
          .limit(1);

        if (!existingJob) {
          rollbackJobCreation(jobInsertFailedError());
        }

        if (canonicalJson(existingJob.inputPayload) !== canonicalJson(preparedInput.inputPayload)) {
          rollbackJobCreation({
            code: "job_idempotency_conflict",
            message: "The idempotency key is already associated with a different job payload.",
          });
        }

        return { job: existingJob, created: false };
      }

      const budgetResult = await assertAgentOrganizationJobBudget(tx, ctx.organizationId);
      if (isErr(budgetResult)) {
        rollbackJobCreation(budgetResult.error);
      }

      if (
        preparedInput.sourceFileId &&
        ctx.projectId &&
        (await isFileAwaitingSourceReview(
          { projectId: ctx.projectId, storedFileId: preparedInput.sourceFileId },
          tx,
        ))
      ) {
        rollbackJobCreation({
          code: SOURCE_REVIEW_PENDING_CODE,
          message: SOURCE_REVIEW_PENDING_FILE_MESSAGE,
        });
      }

      const sourceFileVersion = preparedInput.sourceFileId
        ? await ensureRepositorySourceFileVersionForStoredFile({
            db: tx,
            organizationId: ctx.organizationId,
            projectId: ctx.projectId,
            fileId: preparedInput.sourceFileId,
          })
        : null;

      await tx.insert(schema.translationJobDetails).values({
        jobId: createdJob.id,
        type: input.type,
        sourceFileVersionId: sourceFileVersion?.id ?? null,
      });

      const usageResult = await reserveQueuedJobUsage({
        db: tx,
        ctx,
        job: createdJob,
        kind: "translation",
        interactionId: options?.interactionId,
      });
      if (isErr(usageResult)) {
        rollbackJobCreation(usageResult.error);
      }

      return { job: createdJob, created: true };
    });

    if (recordResult.created) {
      await enqueueJobCreatedActivity({
        actorCredentialId: null,
        actorKind: "agent",
        actorUserId: ctx.localUserId ?? null,
        jobId: recordResult.job.id,
        kind: recordResult.job.kind,
        organizationId: recordResult.job.organizationId,
        projectId: recordResult.job.projectId,
        status: recordResult.job.status,
      });
    }

    return ok(recordResult);
  } catch (error) {
    if (error instanceof JobCreationRollbackError) {
      return err(error.jobError);
    }
    throw error;
  }
}

async function enqueueTranslationJob(input: {
  ctx: ToolContext;
  job: JobRecord;
  type: CreateTranslationJobInput["type"];
}): Promise<Result<{ workflowRunIds: string[] }, TranslationJobError>> {
  const projectId = input.job.projectId ?? input.ctx.projectId;
  if (!projectId) {
    return err({
      code: "translation_job_project_missing",
      message:
        "No project is attached to this conversation. Attach a project before creating a translation job.",
    });
  }

  if (input.job.workflowRunId) {
    return ok({ workflowRunIds: [input.job.workflowRunId] });
  }

  try {
    const claimed = await input.ctx.db.transaction(async (tx) => {
      const [lockedJob] = await tx
        .select({ workflowRunId: schema.jobs.workflowRunId })
        .from(schema.jobs)
        .where(
          and(
            eq(schema.jobs.id, input.job.id),
            eq(schema.jobs.organizationId, input.ctx.organizationId),
          ),
        )
        .limit(1)
        .for("update");

      if (lockedJob?.workflowRunId) {
        return { workflowRunIds: [lockedJob.workflowRunId] };
      }

      const result = await jobQueue.enqueue({
        kind: "translation",
        jobId: input.job.id,
        projectId,
        type: input.type,
      });

      const [claimedJob] = await updateJobs(tx, {
        set: { workflowRunId: result.ids[0] ?? null },
        where: and(
          eq(schema.jobs.id, input.job.id),
          eq(schema.jobs.organizationId, input.ctx.organizationId),
          eq(schema.jobs.status, "queued"),
          isNull(schema.jobs.workflowRunId),
        ),
        returning: { workflowRunId: schema.jobs.workflowRunId },
      });

      if (!claimedJob) {
        const [ownedJob] = await tx
          .select({ workflowRunId: schema.jobs.workflowRunId })
          .from(schema.jobs)
          .where(
            and(
              eq(schema.jobs.id, input.job.id),
              eq(schema.jobs.organizationId, input.ctx.organizationId),
            ),
          )
          .limit(1);

        return { workflowRunIds: ownedJob?.workflowRunId ? [ownedJob.workflowRunId] : [] };
      }

      return {
        workflowRunIds: claimedJob.workflowRunId ? [claimedJob.workflowRunId] : [],
      };
    });

    return ok(claimed);
  } catch (error) {
    const [failedJob] = await updateJobs(input.ctx.db, {
      set: {
        status: "failed",
        lastError: error instanceof Error ? error.message : "translation job queue unavailable",
      },
      where: and(
        eq(schema.jobs.id, input.job.id),
        eq(schema.jobs.organizationId, input.ctx.organizationId),
        eq(schema.jobs.status, "queued"),
        isNull(schema.jobs.workflowRunId),
      ),
      returning: { id: schema.jobs.id },
    });

    if (!failedJob) {
      const [ownedJob] = await input.ctx.db
        .select({ workflowRunId: schema.jobs.workflowRunId })
        .from(schema.jobs)
        .where(
          and(
            eq(schema.jobs.id, input.job.id),
            eq(schema.jobs.organizationId, input.ctx.organizationId),
          ),
        )
        .limit(1);

      if (ownedJob?.workflowRunId) {
        return ok({ workflowRunIds: [ownedJob.workflowRunId] });
      }
    }

    await enqueueJobFailedActivity({
      actorCredentialId: null,
      actorKind: "agent",
      actorUserId: input.ctx.localUserId ?? null,
      errorCode: "translation_job_queue_unavailable",
      jobId: input.job.id,
      kind: input.job.kind,
      organizationId: input.ctx.organizationId,
      projectId: input.job.projectId,
      status: "failed",
    });

    return err({
      code: "translation_job_queue_unavailable",
      message: "Translation job queue unavailable.",
    });
  }
}

/**
 * Create a translation job and link it to the interaction.
 *
 * PRODUCT.md requirement: "The agent creates one or more jobs when durable work is required."
 *
 * Implementation plan:
 * 1. Accept the same payload shape as `createJobBodySchema` in `job.schema.ts`:
 *    - `type`: "string" | "file"
 *    - For string: `sourceText`, `sourceLocale`, `targetLocales`, optional `context`, `metadata`, `maxLength`
 *    - For file: `sourceFileId`, `fileFormat`, `sourceLocale`, `targetLocales`, `metadata`
 * 2. Generate a job ID using the same pattern as `job.route.ts` (`job_${randomUUID()}`).
 * 3. Insert into `jobs` table with `kind = "translation"`, `status = "queued"`,
 *    `interactionId` set to the current conversation, `projectId` if available.
 * 4. Insert into `translationJobDetails` with the appropriate `type`.
 * 5. Enqueue the job via the translation job queue adapter (see `job.route.ts`).
 * 6. Return the created job ID and status.
 *
 * Example usage: user says "Please translate these release notes into Japanese and Vietnamese."
 */
export async function createTranslationJob(
  ctx: ToolContext,
  input: CreateTranslationJobInput,
  options?: CreateTranslationJobOptions,
): Promise<Result<CreateTranslationJobResult, CreateTranslationJobError>> {
  const preparedInputResult = await prepareTranslationJobInput(ctx, input);

  if (isErr(preparedInputResult)) {
    return err(preparedInputResult.error);
  }

  const jobResult = await createTranslationJobRecord(
    ctx,
    input,
    preparedInputResult.value,
    options,
  );

  if (isErr(jobResult)) {
    return err(jobResult.error);
  }

  const { job, created } = jobResult.value;

  if (!created) {
    if (job.status === "failed") {
      return err({
        code: "translation_job_queue_unavailable",
        message: job.lastError ?? "Translation job queue unavailable.",
      });
    }

    if (job.workflowRunId) {
      return ok({
        jobId: job.id,
        type: input.type,
        status: "enqueued",
        workflowRunIds: [job.workflowRunId],
      });
    }
  }

  const enqueueResult = await enqueueTranslationJob({
    ctx,
    job,
    type: input.type,
  });

  if (isErr(enqueueResult)) {
    return err(enqueueResult.error);
  }

  return ok({
    jobId: job.id,
    type: input.type,
    status: "enqueued",
    workflowRunIds: enqueueResult.value.workflowRunIds,
  });
}

export function createTranslationJobTool(ctx: ToolContext) {
  return tool({
    description: "Create a durable translation job (string or file) and enqueue it for execution.",
    inputSchema: createTranslationJobInputSchema,
    execute: async (input) => {
      const preparedInputResult = await prepareTranslationJobInput(ctx, input);

      if (isErr(preparedInputResult)) {
        return {
          success: false,
          error: formatCreateTranslationJobToolError(preparedInputResult.error),
        };
      }

      const jobResult = await createTranslationJobRecord(ctx, input, preparedInputResult.value);

      if (isErr(jobResult)) {
        return {
          success: false,
          error: formatCreateTranslationJobToolError(jobResult.error),
        };
      }

      const job = jobResult.value.job;

      const enqueueResult = await enqueueTranslationJob({
        ctx,
        job,
        type: input.type,
      });

      if (isErr(enqueueResult)) {
        return {
          success: false,
          jobId: job.id,
          status: "failed",
          error: formatCreateTranslationJobToolError(enqueueResult.error),
        };
      }

      return {
        success: true,
        jobId: job.id,
        status: "enqueued",
        workflowRunIds: enqueueResult.value.workflowRunIds,
      };
    },
  });
}

/**
 * Create a review job for quality inspection.
 *
 * PRODUCT.md requirement: Review jobs should support "human review, agent review, and TMS review loops."
 *
 * Implementation plan:
 * 1. Accept `criteria` (what to review for), optional `targetLocale`, optional `translationJobId`.
 * 2. Insert into `jobs` with `kind = "review"`, `status = "queued"`, linked to the interaction.
 * 3. Insert into `reviewJobDetails` with `criteria`, `targetLocale`, and any config.
 * 4. Enqueue via a review job queue (new queue type may be needed).
 * 5. Return the created job ID.
 *
 * Example usage: user asks "Can you review the Japanese translations for tone and consistency?"
 */
async function createReviewJobRecord(
  ctx: ToolContext,
  input: { criteria: string; targetLocale?: string; translationJobId?: string },
): Promise<Result<JobRecord, JobCreationError>> {
  const permissionResult = assertAgentJobCreateAllowed(ctx);
  if (isErr(permissionResult)) {
    return permissionResult;
  }

  try {
    const job = await ctx.db.transaction(async (tx) => {
      const budgetResult = await assertAgentOrganizationJobBudget(tx, ctx.organizationId);
      if (isErr(budgetResult)) {
        rollbackJobCreation(budgetResult.error);
      }

      const [createdJob] = await insertJobs(tx, {
        values: queuedJobValues(ctx, {
          kind: "review",
          inputPayload: input,
        }),
        returning: "all",
      });

      if (!createdJob) {
        rollbackJobCreation(jobInsertFailedError());
      }

      await tx.insert(schema.reviewJobDetails).values({
        jobId: createdJob.id,
        criteria: input.criteria,
        targetLocale: input.targetLocale,
        config: {
          translationJobId: input.translationJobId,
        },
      });

      return createdJob;
    });

    await enqueueJobCreatedActivity({
      actorCredentialId: null,
      actorKind: "agent",
      actorUserId: ctx.localUserId ?? null,
      jobId: job.id,
      kind: job.kind,
      organizationId: job.organizationId,
      projectId: job.projectId,
      status: job.status,
    });

    return ok(job);
  } catch (error) {
    if (error instanceof JobCreationRollbackError) {
      return err(error.jobError);
    }
    throw error;
  }
}

async function enqueueReviewJob(input: {
  ctx: ToolContext;
  job: JobRecord;
  projectId: string;
}): Promise<Result<void, CreateTranslationJobToolError>> {
  try {
    const result = await reviewJobQueue.enqueue({
      kind: "review",
      type: "native",
      jobId: input.job.id,
      projectId: input.projectId,
    });

    await updateJobs(input.ctx.db, {
      set: { workflowRunId: result.ids[0] ?? null },
      where: and(
        eq(schema.jobs.id, input.job.id),
        eq(schema.jobs.organizationId, input.ctx.organizationId),
      ),
    });

    return ok(undefined);
  } catch (error) {
    await updateJobs(input.ctx.db, {
      set: {
        status: "failed",
        lastError: error instanceof Error ? error.message : "review job queue unavailable",
      },
      where: and(
        eq(schema.jobs.id, input.job.id),
        eq(schema.jobs.organizationId, input.ctx.organizationId),
      ),
    });

    await enqueueJobFailedActivity({
      actorCredentialId: null,
      actorKind: "agent",
      actorUserId: input.ctx.localUserId ?? null,
      errorCode: "review_job_queue_unavailable",
      jobId: input.job.id,
      kind: input.job.kind,
      organizationId: input.ctx.organizationId,
      projectId: input.job.projectId,
      status: "failed",
    });

    return err({
      code: "review_job_queue_unavailable",
      message: "Review job queue unavailable.",
    });
  }
}

export function createReviewJobTool(ctx: ToolContext) {
  return tool({
    description:
      "Create a review job to inspect translations for quality, consistency, terminology, tone, or release readiness.",
    inputSchema: z.object({
      criteria: z
        .string()
        .describe("Review criteria, e.g. 'tone and consistency' or 'terminology compliance'."),
      targetLocale: z
        .string()
        .optional()
        .describe("Optional target locale to focus the review on."),
      translationJobId: z
        .string()
        .optional()
        .describe("Optional linked translation job ID to review."),
    }),
    execute: async (input) => {
      const projectId = getJobProjectId(ctx);
      if (!projectId) {
        return {
          success: false,
          error: formatCreateTranslationJobToolError({
            code: "review_job_project_missing",
            message:
              "No project is attached to this conversation. Attach a project before creating a review job.",
          }),
        };
      }

      const jobResult = await createReviewJobRecord(ctx, input);
      if (isErr(jobResult)) {
        return {
          success: false,
          error: formatCreateTranslationJobToolError(jobResult.error),
        };
      }

      const job = jobResult.value;
      const enqueueResult = await enqueueReviewJob({ ctx, job, projectId });
      if (isErr(enqueueResult)) {
        return {
          success: false,
          jobId: job.id,
          status: "failed",
          error: formatCreateTranslationJobToolError(enqueueResult.error),
        };
      }

      return { success: true, jobId: job.id, status: job.status };
    },
  });
}

/**
 * Create a research job for cultural or market evidence gathering.
 *
 * PRODUCT.md requirement: "Research jobs should collect localisation context, market context,
 * cultural-reference evidence, or terminology evidence."
 *
 * Implementation plan:
 * 1. Accept `scope` (what to research), `targetLocales`, optional `sourceText` or `assetId`.
 * 2. Insert into `jobs` with `kind = "research"`, `status = "queued"`, linked to the interaction.
 * 3. No dedicated detail table exists yet for research jobs; add one or store scope in `inputPayload`.
 * 4. Enqueue via a research job worker that gathers evidence and writes results back to `outcomePayload`.
 * 5. Return the created job ID.
 *
 * Example usage: user asks "Will this campaign line work in Brazil and Japan?"
 */
export function createResearchJobTool(ctx: ToolContext) {
  return tool({
    description:
      "Create a research job to gather cultural context, market guidance, or terminology evidence for target locales.",
    inputSchema: z.object({
      scope: z
        .string()
        .describe("Research scope, e.g. 'cultural reference viability' or 'competitor wording'."),
      targetLocales: z.array(z.string()).min(1).describe("Locales to research."),
      sourceText: z.string().optional().describe("Optional source text or claim to research."),
      assetId: z.string().optional().describe("Optional localization asset ID to research."),
    }),
    execute: async (input) => {
      const jobResult = await createQueuedJob(ctx, {
        kind: "research",
        inputPayload: input,
      });
      if (isErr(jobResult)) {
        return {
          success: false,
          error: formatCreateTranslationJobToolError(jobResult.error),
        };
      }

      const job = jobResult.value;
      return { success: true, jobId: job.id, status: job.status };
    },
  });
}

/**
 * Create a sync job for pulling or pushing data to external systems.
 *
 * PRODUCT.md requirement: Sync jobs should "pull from or push to repositories, TMS platforms, and other systems."
 *
 * Implementation plan:
 * 1. Accept `connectorKind`, `direction` ("pull" | "push"), `externalIdentifiers`.
 * 2. Insert into `jobs` with `kind = "sync"`, `status = "queued"`, linked to the interaction.
 * 3. Insert into `syncJobDetails` with connectorKind, direction, externalIdentifiers.
 * 4. Enqueue via a sync job worker.
 * 5. Return the created job ID.
 *
 * Example usage: user asks "Sync the latest strings from our TMS project."
 */
async function createSyncJobRecord(
  ctx: ToolContext,
  input: {
    connectorKind: string;
    direction: "pull" | "push";
    externalIdentifiers: Record<string, unknown>;
  },
): Promise<Result<JobRecord, JobCreationError>> {
  const permissionResult = assertAgentJobCreateAllowed(ctx);
  if (isErr(permissionResult)) {
    return permissionResult;
  }

  try {
    const job = await ctx.db.transaction(async (tx) => {
      const budgetResult = await assertAgentOrganizationJobBudget(tx, ctx.organizationId);
      if (isErr(budgetResult)) {
        rollbackJobCreation(budgetResult.error);
      }

      const [createdJob] = await insertJobs(tx, {
        values: queuedJobValues(ctx, {
          kind: "sync",
          inputPayload: input,
        }),
        returning: "all",
      });

      if (!createdJob) {
        rollbackJobCreation(jobInsertFailedError());
      }

      await tx.insert(schema.syncJobDetails).values({
        jobId: createdJob.id,
        connectorKind: input.connectorKind,
        direction: input.direction,
        externalIdentifiers: input.externalIdentifiers,
      });

      return createdJob;
    });

    await enqueueJobCreatedActivity({
      actorCredentialId: null,
      actorKind: "agent",
      actorUserId: ctx.localUserId ?? null,
      jobId: job.id,
      kind: job.kind,
      organizationId: job.organizationId,
      projectId: job.projectId,
      status: job.status,
    });

    return ok(job);
  } catch (error) {
    if (error instanceof JobCreationRollbackError) {
      return err(error.jobError);
    }
    throw error;
  }
}

export function createSyncJobTool(ctx: ToolContext) {
  return tool({
    description:
      "Create a sync job to pull from or push to repositories, TMS platforms, or other connected systems.",
    inputSchema: z.object({
      connectorKind: z.string().describe("Connector kind, e.g. 'github', 'tms', 'slack'."),
      direction: z.enum(["pull", "push"]).describe("Sync direction."),
      externalIdentifiers: z
        .record(z.string(), z.unknown())
        .describe(
          "External system identifiers, e.g. { repository: 'owner/repo', branch: 'main' }.",
        ),
    }),
    execute: async (input) => {
      const jobResult = await createSyncJobRecord(ctx, input);
      if (isErr(jobResult)) {
        return {
          success: false,
          error: formatCreateTranslationJobToolError(jobResult.error),
        };
      }

      const job = jobResult.value;
      return { success: true, jobId: job.id, status: job.status };
    },
  });
}

/**
 * Create an asset-management job for TM/glossary/asset updates.
 *
 * PRODUCT.md requirement: Asset management jobs should "create, import, export, dedupe, or update
 * TMs, glossaries, and localisation assets."
 *
 * Implementation plan:
 * 1. Accept `assetType` ("tm" | "glossary" | "localisation_asset"), `operation` ("create" | "import" | "export" | "dedupe" | "update").
 * 2. Insert into `jobs` with `kind = "asset_management"`, `status = "queued"`, linked to the interaction.
 * 3. Insert into `assetManagementJobDetails` with assetType, operation, and config.
 * 4. Enqueue via an asset-management worker.
 * 5. Return the created job ID.
 *
 * Example usage: user asks "Import the approved translations into the project glossary."
 */
async function createAssetManagementJobRecord(
  ctx: ToolContext,
  input: {
    assetType: "tm" | "glossary" | "localisation_asset";
    operation: "create" | "import" | "export" | "dedupe" | "update";
    config?: Record<string, unknown>;
  },
): Promise<Result<JobRecord, JobCreationError>> {
  const permissionResult = assertAgentJobCreateAllowed(ctx);
  if (isErr(permissionResult)) {
    return permissionResult;
  }

  try {
    const job = await ctx.db.transaction(async (tx) => {
      const budgetResult = await assertAgentOrganizationJobBudget(tx, ctx.organizationId);
      if (isErr(budgetResult)) {
        rollbackJobCreation(budgetResult.error);
      }

      const [createdJob] = await insertJobs(tx, {
        values: queuedJobValues(ctx, {
          kind: "asset_management",
          inputPayload: input,
        }),
        returning: "all",
      });

      if (!createdJob) {
        rollbackJobCreation(jobInsertFailedError());
      }

      await tx.insert(schema.assetManagementJobDetails).values({
        jobId: createdJob.id,
        assetType: input.assetType,
        operation: input.operation,
        config: input.config ?? {},
      });

      return createdJob;
    });

    await enqueueJobCreatedActivity({
      actorCredentialId: null,
      actorKind: "agent",
      actorUserId: ctx.localUserId ?? null,
      jobId: job.id,
      kind: job.kind,
      organizationId: job.organizationId,
      projectId: job.projectId,
      status: job.status,
    });

    return ok(job);
  } catch (error) {
    if (error instanceof JobCreationRollbackError) {
      return err(error.jobError);
    }
    throw error;
  }
}

export function createAssetManagementJobTool(ctx: ToolContext) {
  return tool({
    description:
      "Create an asset-management job to create, import, export, deduplicate, or update translation memories, glossaries, or localization assets.",
    inputSchema: z.object({
      assetType: z
        .enum(["tm", "glossary", "localisation_asset"])
        .describe("Type of asset to manage."),
      operation: z
        .enum(["create", "import", "export", "dedupe", "update"])
        .describe("Management operation."),
      config: z
        .record(z.string(), z.unknown())
        .optional()
        .describe("Operation-specific configuration."),
    }),
    execute: async (input) => {
      const jobResult = await createAssetManagementJobRecord(ctx, input);
      if (isErr(jobResult)) {
        return {
          success: false,
          error: formatCreateTranslationJobToolError(jobResult.error),
        };
      }

      const job = jobResult.value;
      return { success: true, jobId: job.id, status: job.status };
    },
  });
}

/**
 * List jobs linked to this interaction or a project.
 *
 * PRODUCT.md requirement: "The jobs list should be the source of truth for 'what work is running or complete'."
 *
 * Implementation plan:
 * 1. Accept optional `interactionId` and optional `projectId`.
 * 2. Query `jobs` filtered by `organizationId`, `interactionId`, or `projectId`.
 * 3. Join `translationJobDetails` for translation jobs to get `type` and `outcomeKind`.
 * 4. Return a list with id, kind, status, createdAt, completedAt.
 *
 * Example usage: user asks "What jobs did we create from this conversation?"
 */
export function createListJobsTool(ctx: ToolContext) {
  return tool({
    description:
      "List jobs associated with an interaction or project, showing their kind, status, and timestamps.",
    inputSchema: z.object({
      interactionId: z.string().optional().describe("Filter by interaction (conversation) ID."),
      projectId: z.string().optional().describe("Filter by project ID."),
      kind: z.enum(jobKinds).optional().describe("Filter by job kind."),
      limit: z
        .number()
        .int()
        .min(1)
        .max(50)
        .default(20)
        .describe("Maximum number of jobs to return."),
    }),
    execute: async (input) => {
      const filters = [await toolAccessibleJobsWhere(ctx)];

      if (input.interactionId) {
        filters.push(eq(schema.jobs.interactionId, input.interactionId));
      }

      if (input.projectId) {
        const accessibleProject = await toolCanAccessProject(ctx, input.projectId);
        if (!accessibleProject) {
          return { jobs: [] };
        }

        filters.push(eq(schema.jobs.projectId, input.projectId));
      }

      if (input.kind) {
        filters.push(eq(schema.jobs.kind, input.kind));
      }

      const jobs = await ctx.db
        .select({
          id: schema.jobs.id,
          projectId: schema.jobs.projectId,
          kind: schema.jobs.kind,
          status: schema.jobs.status,
          translationType: schema.translationJobDetails.type,
          translationOutcomeKind: schema.translationJobDetails.outcomeKind,
          createdAt: schema.jobs.createdAt,
          updatedAt: schema.jobs.updatedAt,
          completedAt: schema.jobs.completedAt,
        })
        .from(schema.jobs)
        .leftJoin(
          schema.translationJobDetails,
          eq(schema.translationJobDetails.jobId, schema.jobs.id),
        )
        .where(and(...filters))
        .orderBy(desc(schema.jobs.createdAt))
        .limit(input.limit);

      return {
        jobs: jobs.map((job) => {
          const baseJob = {
            id: job.id,
            projectId: job.projectId,
            kind: job.kind,
            status: job.status,
            createdAt: job.createdAt,
            updatedAt: job.updatedAt,
            completedAt: job.completedAt,
          };

          if (job.kind !== "translation") {
            return baseJob;
          }

          return {
            ...baseJob,
            details: {
              type: job.translationType,
              outcomeKind: job.translationOutcomeKind,
            },
          };
        }),
      };
    },
  });
}

/**
 * Get detailed status of a specific job.
 *
 * PRODUCT.md requirement: "Users should be able to inspect job inputs, context, output, and errors."
 *
 * Implementation plan:
 * 1. Accept `jobId`.
 * 2. Query `jobs` by ID and organization.
 * 3. Join the kind-specific detail table to get type-specific data.
 * 4. Return full job record including `inputPayload`, `outcomePayload`, `lastError`, `contextSnapshot`.
 *
 * Example usage: user asks "Is the Japanese translation job done yet?"
 */
export function createGetJobStatusTool(ctx: ToolContext) {
  return tool({
    description:
      "Get detailed status and results for a specific job, including inputs, outputs, and errors.",
    inputSchema: z.object({
      jobId: z.string().describe("The job ID to look up."),
    }),
    execute: async ({ jobId }) => {
      const jobResult = await getJobDetails(ctx, jobId);

      if (isErr(jobResult)) {
        return { job: null, error: `Job ${jobId} not found.` };
      }

      return { job: jobResult.value };
    },
  });
}
