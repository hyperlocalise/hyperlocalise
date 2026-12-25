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
import { PROJECT_ARCHIVED_ERROR, projectIsArchived } from "@/lib/projects/archived-project";
import type { PretranslationOverride } from "@/lib/projects/pretranslation-policy";
import { randomUUID } from "node:crypto";

import { and, eq, ne } from "drizzle-orm";

import { canUseUnscopedStoredFileAsJobSource } from "@/api/auth/team-access";
import {
  enqueueJobCreatedActivity,
  enqueueJobFailedActivity,
} from "@/lib/activity-log/job-automation-events";
import { ensureTranslationAiFeaturesAllowed } from "@/lib/billing/ai-features";
import { db, schema } from "@/lib/database/client";
import { insertJobs, updateJobs } from "@/lib/job-change-events/job-writes";
import {
  formatUsageControlError,
  reserveUsageEvent,
  usageFeatureIds,
} from "@/lib/billing/usage-control";
import {
  ensureRepositorySourceFileVersionForStoredFile,
  getStoredFileForJobScope,
} from "@/lib/file-storage/records";
import { validateJobLocalesAgainstProject } from "@/lib/i18n/project-job-locales";
import { isErr } from "@/lib/primitives/result/results";
import { getRepositorySourceFileImportSettings } from "@/lib/projects/files/source-file-import-settings";
import {
  excelLocalesWithoutTargetColumn,
  sourcePathImportKind,
} from "@/lib/projects/files/source-file-import-settings-schema";
import {
  excelTargetColumnMissingMessage,
  formatJobFailureReason,
} from "@/lib/projects/jobs/job-failure-details";
import {
  isFileAwaitingSourceReview,
  SOURCE_REVIEW_PENDING_CODE,
  SOURCE_REVIEW_PENDING_FILE_MESSAGE,
} from "@/lib/projects/source-review/source-review";
import {
  assertOrganizationCanEnqueueTranslationJobInTransaction,
  OrganizationJobBudgetExceededError,
} from "@/lib/security/organization-operation-budget";
import {
  inferSupportedTranslationFileFormat,
  type SupportedTranslationFileFormat,
} from "@/lib/translation/file-formats";
import type { GenerationTrigger } from "@/lib/translation/generation-provenance";
import { createLogger } from "@/lib/log";
import { safeErrorLogFields } from "@/lib/safe-error-log-fields";
import type { JobQueue, TranslationJobEventData } from "@/lib/workflow/types";

import { nativeFileJobSourceDisplayFields } from "./native-job-source-file-display";

const logger = createLogger("enqueue-file-translation-job");

export type CreateFileTranslationJobInput = {
  organizationId: string;
  projectId: string;
  createdByUserId?: string | null;
  apiKeyId?: string | null;
  ownerUserId?: string | null;
  assigneeType?: "user" | "agent" | null;
  sourceFileId: string;
  sourceLocale: string;
  targetLocales: string[];
  fileFormat?: SupportedTranslationFileFormat;
  metadata?: Record<string, string>;
  context?: string;
  idempotency?: { key: string; requestHash: string };
  ignoreTranslationMemory?: boolean;
  /** This job's changes to the project's pre-translation settings. */
  pretranslation?: PretranslationOverride;
  branchName?: string | null;
  dueAt?: Date | null;
};

function resolveFileTranslationJobAssignee(input: {
  assigneeType?: "user" | "agent" | null;
  ownerUserId?: string | null;
}): { assigneeType: "user" | "agent" | null; ownerUserId: string | null } {
  if (input.assigneeType === "agent") {
    return { assigneeType: "agent", ownerUserId: null };
  }
  if (input.assigneeType === "user" || input.ownerUserId) {
    return { assigneeType: "user", ownerUserId: input.ownerUserId ?? null };
  }
  return { assigneeType: null, ownerUserId: input.ownerUserId ?? null };
}

export type CreateFileTranslationJobResult =
  | {
      ok: true;
      jobId: string;
      projectId: string;
      sourceFileVersionId: string | null;
    }
  | { ok: false; code: string; message: string };

export type EnqueueFileTranslationJobInput = CreateFileTranslationJobInput & {
  jobQueue: JobQueue<TranslationJobEventData>;
};

export type EnqueueFileTranslationJobResult =
  | { ok: true; jobId: string }
  | { ok: false; code: string; message: string };

export type EnqueueExistingFileTranslationJobInput = {
  organizationId: string;
  jobId: string;
  jobQueue: JobQueue<TranslationJobEventData>;
  /** Who started the translation, kept in the job's generation provenance. */
  trigger?: GenerationTrigger;
};

export type EnqueueExistingFileTranslationJobResult =
  | { ok: true; jobId: string; projectId: string }
  | { ok: false; code: string; message: string };

function jobActivityActor(input: { apiKeyId?: string | null; createdByUserId?: string | null }) {
  if (input.apiKeyId) {
    return {
      actorCredentialId: input.apiKeyId,
      actorKind: "api_key" as const,
      actorUserId: input.createdByUserId ?? null,
    };
  }
  if (input.createdByUserId) {
    return {
      actorCredentialId: null,
      actorKind: "user" as const,
      actorUserId: input.createdByUserId,
    };
  }
  return {
    actorCredentialId: null,
    actorKind: "agent" as const,
    actorUserId: null,
  };
}

/**
 * Refuses a translation of a workbook whose Import filters leave a target locale with no column
 * to write to (no header row and no mapped target column): the job would fail once it ran.
 * The app's job route uses it too, and go-svc's `checkExcelTargetColumns` refuses the same jobs.
 */
export async function checkExcelTargetColumns(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  branchName?: string;
  sourceLocale: string;
  targetLocales: string[];
}): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
  if (sourcePathImportKind(input.sourcePath) !== "excel") {
    return { ok: true };
  }
  const saved = await getRepositorySourceFileImportSettings({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    branchName: input.branchName,
  });
  if (!saved) {
    return { ok: true };
  }
  const missing = excelLocalesWithoutTargetColumn(
    saved.importSettings.excel,
    input.sourceLocale,
    input.targetLocales,
  );
  if (missing.length === 0) {
    return { ok: true };
  }
  return {
    ok: false,
    code: "excel_target_column_missing",
    message: formatJobFailureReason(excelTargetColumnMissingMessage(missing)),
  };
}

/** Human-readable native file job title: `{filename} · {YYYY-MM-DD HH:mm}` (UTC). */
export function buildNativeFileTranslationJobTitle(
  filename: string,
  at: Date = new Date(),
): string {
  const trimmed = filename.trim() || "file";
  const year = at.getUTCFullYear();
  const month = String(at.getUTCMonth() + 1).padStart(2, "0");
  const day = String(at.getUTCDate()).padStart(2, "0");
  const hours = String(at.getUTCHours()).padStart(2, "0");
  const minutes = String(at.getUTCMinutes()).padStart(2, "0");
  return `${trimmed} · ${year}-${month}-${day} ${hours}:${minutes}`;
}

/** Default `metadata.title` from filename/time; caller-supplied title still wins. */
export function mergeNativeFileTranslationJobMetadata(
  filename: string,
  metadata?: Record<string, string>,
  at: Date = new Date(),
): Record<string, string> {
  const display = nativeFileJobSourceDisplayFields({
    filename: metadata?.sourceFilename ?? filename,
    sourcePath: metadata?.sourcePath,
  });

  return {
    title: buildNativeFileTranslationJobTitle(display.sourceFilename, at),
    ...metadata,
    sourceFilename: display.sourceFilename,
    sourcePath: display.sourcePath,
  };
}

async function markFileTranslationJobEnqueueFailed(input: {
  organizationId: string;
  jobId: string;
  projectId?: string | null;
  error: unknown;
}) {
  try {
    const [failedJob] = await updateJobs(db, {
      set: {
        status: "failed",
        lastError:
          input.error instanceof Error ? input.error.message : "translation job queue unavailable",
      },
      where: and(
        eq(schema.jobs.organizationId, input.organizationId),
        eq(schema.jobs.id, input.jobId),
        ne(schema.jobs.status, "failed"),
        ...(input.projectId ? [eq(schema.jobs.projectId, input.projectId)] : []),
      ),
      returning: {
        apiKeyId: schema.jobs.apiKeyId,
        createdByUserId: schema.jobs.createdByUserId,
        id: schema.jobs.id,
        kind: schema.jobs.kind,
        projectId: schema.jobs.projectId,
      },
    });

    if (!failedJob) return;

    await enqueueJobFailedActivity({
      ...jobActivityActor(failedJob),
      errorCode: "translation_job_enqueue_failed",
      jobId: failedJob.id,
      kind: failedJob.kind,
      organizationId: input.organizationId,
      projectId: failedJob.projectId,
      status: "failed",
    });
  } catch (error) {
    // Best-effort cleanup; preserve the original enqueue failure response.
    logger.error(
      { jobId: input.jobId, projectId: input.projectId, ...safeErrorLogFields(error) },
      "unqueued file translation job could not be marked as failed",
    );
  }
}

async function enqueueFileTranslationJobEvent(input: {
  organizationId: string;
  jobId: string;
  projectId: string;
  jobQueue: JobQueue<TranslationJobEventData>;
}): Promise<EnqueueFileTranslationJobResult> {
  try {
    await input.jobQueue.enqueue({
      kind: "translation",
      jobId: input.jobId,
      projectId: input.projectId,
      type: "file",
    });

    return { ok: true, jobId: input.jobId };
  } catch (error) {
    logger.error(
      { jobId: input.jobId, projectId: input.projectId, ...safeErrorLogFields(error) },
      "file translation job could not be queued",
    );
    await markFileTranslationJobEnqueueFailed({
      organizationId: input.organizationId,
      jobId: input.jobId,
      projectId: input.projectId,
      error,
    });

    return {
      ok: false,
      code: "translation_job_enqueue_failed",
      message: error instanceof Error ? error.message : "Unable to enqueue translation job.",
    };
  }
}

/**
 * `startsAtOnce` refuses a file with nothing approved to translate. Without it the job waits for
 * someone to start it, by when the source text can be approved.
 */
export async function createFileTranslationJob(
  input: CreateFileTranslationJobInput,
  options: { startsAtOnce?: boolean } = {},
): Promise<CreateFileTranslationJobResult> {
  const findReplay = async () => {
    if (!input.idempotency) return null;
    const [row] = await db
      .select({
        jobId: schema.jobs.id,
        projectId: schema.jobs.projectId,
        sourceFileVersionId: schema.translationJobDetails.sourceFileVersionId,
        requestHash: schema.workflowTranslationJobIdempotencyKeys.requestHash,
      })
      .from(schema.workflowTranslationJobIdempotencyKeys)
      .innerJoin(
        schema.jobs,
        eq(schema.jobs.id, schema.workflowTranslationJobIdempotencyKeys.jobId),
      )
      .innerJoin(
        schema.translationJobDetails,
        eq(schema.translationJobDetails.jobId, schema.jobs.id),
      )
      .where(
        and(
          eq(schema.workflowTranslationJobIdempotencyKeys.organizationId, input.organizationId),
          eq(schema.workflowTranslationJobIdempotencyKeys.key, input.idempotency.key),
        ),
      )
      .limit(1);
    if (!row) return null;
    if (row.requestHash !== input.idempotency.requestHash) {
      return { conflict: true as const };
    }
    return { conflict: false as const, ...row };
  };
  const replay = await findReplay();
  if (replay?.conflict) {
    return {
      ok: false,
      code: "translation_job_idempotency_conflict",
      message: "This workflow step key was already used with different translation inputs.",
    };
  }
  if (replay && !replay.conflict) {
    return {
      ok: true,
      jobId: replay.jobId,
      projectId: replay.projectId ?? input.projectId,
      sourceFileVersionId: replay.sourceFileVersionId,
    };
  }
  const [project] = await db
    .select({
      id: schema.projects.id,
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
    return { ok: false, code: "project_not_found", message: "Project not found." };
  }
  if (await projectIsArchived(input.projectId)) {
    return { ok: false, ...PROJECT_ARCHIVED_ERROR };
  }

  const aiFeatures = await ensureTranslationAiFeaturesAllowed({
    organizationId: input.organizationId,
    projectId: input.projectId,
    metadata: input.metadata,
    targetLocales: input.targetLocales,
  });
  if (!aiFeatures.ok) {
    return {
      ok: false,
      code: aiFeatures.error.code,
      message: aiFeatures.error.message,
    };
  }

  const localeValidation = validateJobLocalesAgainstProject(project, {
    sourceLocale: input.sourceLocale,
    targetLocales: input.targetLocales,
  });
  if (isErr(localeValidation)) {
    return {
      ok: false,
      code: localeValidation.error.code,
      message: localeValidation.error.message,
    };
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
      actorUserId: input.createdByUserId,
    })
  ) {
    return { ok: false, code: "source_file_not_found", message: "Source file not found." };
  }

  const inferredFileFormat = inferSupportedTranslationFileFormat(sourceFile.filename);
  if (!inferredFileFormat) {
    return {
      ok: false,
      code: "unsupported_source_file_format",
      message: "Unsupported source file format.",
    };
  }

  const fileFormat = input.fileFormat ?? inferredFileFormat;
  if (fileFormat !== inferredFileFormat) {
    return {
      ok: false,
      code: "source_file_format_mismatch",
      message: "Source file format does not match the requested format.",
    };
  }

  const sourcePathFromFile =
    sourceFile.metadata &&
    typeof sourceFile.metadata === "object" &&
    !Array.isArray(sourceFile.metadata) &&
    typeof sourceFile.metadata.sourcePath === "string"
      ? sourceFile.metadata.sourcePath
      : null;

  const branchName = input.branchName?.trim() || undefined;
  if (
    options.startsAtOnce &&
    (await isFileAwaitingSourceReview({
      projectId: input.projectId,
      storedFileId: input.sourceFileId,
      branchName,
    }))
  ) {
    return {
      ok: false,
      code: SOURCE_REVIEW_PENDING_CODE,
      message: SOURCE_REVIEW_PENDING_FILE_MESSAGE,
    };
  }
  const excelTargetCheck = await checkExcelTargetColumns({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: sourcePathFromFile ?? sourceFile.filename,
    branchName,
    sourceLocale: input.sourceLocale,
    targetLocales: input.targetLocales,
  });
  if (!excelTargetCheck.ok) {
    return excelTargetCheck;
  }

  const inputPayload = {
    sourceFileId: input.sourceFileId,
    fileFormat,
    sourceLocale: input.sourceLocale,
    targetLocales: input.targetLocales,
    metadata: mergeNativeFileTranslationJobMetadata(sourceFile.filename, {
      ...(sourcePathFromFile ? { sourcePath: sourcePathFromFile } : {}),
      ...input.metadata,
    }),
    ...(input.ignoreTranslationMemory ? { ignoreTranslationMemory: true } : {}),
    ...(input.pretranslation && Object.keys(input.pretranslation).length > 0
      ? { pretranslation: input.pretranslation }
      : {}),
    ...(input.context ? { context: input.context } : {}),
    ...(branchName ? { branch: branchName } : {}),
  };

  const jobId = `job_${randomUUID()}`;

  try {
    const created = await db.transaction(async (tx) => {
      const jobBudget = await assertOrganizationCanEnqueueTranslationJobInTransaction(
        tx,
        input.organizationId,
      );
      if (isErr(jobBudget)) {
        throw new OrganizationJobBudgetExceededError(jobBudget.error);
      }

      const sourceFileVersion = await ensureRepositorySourceFileVersionForStoredFile({
        db: tx,
        organizationId: input.organizationId,
        projectId: input.projectId,
        fileId: input.sourceFileId,
        branchName,
      });

      const assignee = resolveFileTranslationJobAssignee(input);
      const [createdJob] = await insertJobs(tx, {
        values: {
          id: jobId,
          organizationId: input.organizationId,
          projectId: input.projectId,
          createdByUserId: input.createdByUserId ?? null,
          apiKeyId: input.apiKeyId ?? null,
          ownerUserId: assignee.ownerUserId,
          assigneeType: assignee.assigneeType,
          kind: "translation",
          status: "queued",
          inputPayload,
          dueAt: input.dueAt ?? null,
        },
        returning: {
          id: schema.jobs.id,
          projectId: schema.jobs.projectId,
        },
      });

      await tx.insert(schema.translationJobDetails).values({
        jobId,
        type: "file",
        sourceFileVersionId: sourceFileVersion?.id ?? null,
      });
      if (input.idempotency) {
        const [claimed] = await tx
          .insert(schema.workflowTranslationJobIdempotencyKeys)
          .values({
            organizationId: input.organizationId,
            key: input.idempotency.key,
            requestHash: input.idempotency.requestHash,
            jobId,
          })
          .onConflictDoNothing()
          .returning({ jobId: schema.workflowTranslationJobIdempotencyKeys.jobId });
        if (!claimed) throw new WorkflowTranslationJobIdempotencyRaceError();
      }

      const usageEventResult = await reserveUsageEvent({
        db: tx,
        organizationId: input.organizationId,
        featureId: usageFeatureIds.translationJobs,
        operationKey: `job:${jobId}:translation_jobs`,
        source: "translation_job_create",
        jobId,
        quantity: 1,
      });
      if (isErr(usageEventResult)) {
        throw new Error(formatUsageControlError(usageEventResult.error));
      }

      return {
        jobId: createdJob.id,
        projectId: createdJob.projectId ?? input.projectId,
        sourceFileVersionId: sourceFileVersion?.id ?? null,
      };
    });

    await enqueueJobCreatedActivity({
      ...jobActivityActor(input),
      jobId: created.jobId,
      kind: "translation",
      organizationId: input.organizationId,
      projectId: created.projectId,
      status: "queued",
    });

    return { ok: true, ...created };
  } catch (error) {
    if (error instanceof WorkflowTranslationJobIdempotencyRaceError) {
      const concurrent = await findReplay();
      if (concurrent && !concurrent.conflict) {
        return {
          ok: true,
          jobId: concurrent.jobId,
          projectId: concurrent.projectId ?? input.projectId,
          sourceFileVersionId: concurrent.sourceFileVersionId,
        };
      }
    }
    if (error instanceof OrganizationJobBudgetExceededError) {
      return {
        ok: false,
        code: error.budgetError.code,
        message: error.budgetError.message,
      };
    }

    return {
      ok: false,
      code: "translation_job_create_failed",
      message: error instanceof Error ? error.message : "Unable to create translation job.",
    };
  }
}

class WorkflowTranslationJobIdempotencyRaceError extends Error {}

/** What decides which models a stored job translates on: its metadata and its languages. */
function storedJobModelInput(inputPayload: unknown): {
  metadata: Record<string, unknown> | null;
  targetLocales: string[];
} {
  if (!inputPayload || typeof inputPayload !== "object") {
    return { metadata: null, targetLocales: [] };
  }
  const { metadata, targetLocales } = inputPayload as {
    metadata?: unknown;
    targetLocales?: unknown;
  };
  return {
    metadata:
      metadata && typeof metadata === "object" && !Array.isArray(metadata)
        ? (metadata as Record<string, unknown>)
        : null,
    targetLocales: Array.isArray(targetLocales)
      ? targetLocales.filter((locale) => typeof locale === "string")
      : [],
  };
}

export async function enqueueExistingFileTranslationJob(
  input: EnqueueExistingFileTranslationJobInput,
): Promise<EnqueueExistingFileTranslationJobResult> {
  const [job] = await db
    .select({
      id: schema.jobs.id,
      projectId: schema.jobs.projectId,
      kind: schema.jobs.kind,
      status: schema.jobs.status,
      inputPayload: schema.jobs.inputPayload,
      type: schema.translationJobDetails.type,
      externalProviderKind: schema.externalJobDetails.providerKind,
    })
    .from(schema.jobs)
    .leftJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .leftJoin(schema.externalJobDetails, eq(schema.externalJobDetails.jobId, schema.jobs.id))
    .where(
      and(eq(schema.jobs.id, input.jobId), eq(schema.jobs.organizationId, input.organizationId)),
    )
    .limit(1);

  if (!job) {
    return { ok: false, code: "job_not_found", message: "Job not found." };
  }

  if (job.externalProviderKind) {
    return {
      ok: false,
      code: "native_job_required",
      message: "Only native file translation jobs can be assigned to the translation agent.",
    };
  }

  if (job.kind !== "translation" || job.type !== "file" || !job.projectId) {
    return {
      ok: false,
      code: "file_translation_job_required",
      message: "Only native file translation jobs can be assigned to the translation agent.",
    };
  }

  if (job.status === "running") {
    return {
      ok: false,
      code: "job_already_running",
      message: "Job is already running.",
    };
  }

  if (job.status !== "queued") {
    return {
      ok: false,
      code: "job_not_enqueueable",
      message: `Job status "${job.status}" cannot be assigned to the translation agent.`,
    };
  }

  const aiFeatures = await ensureTranslationAiFeaturesAllowed({
    organizationId: input.organizationId,
    projectId: job.projectId,
    ...storedJobModelInput(job.inputPayload),
  });
  if (!aiFeatures.ok) {
    return {
      ok: false,
      code: aiFeatures.error.code,
      message: aiFeatures.error.message,
    };
  }

  await updateJobs(db, {
    set: {
      assigneeType: "agent",
      ownerUserId: null,
      ...(input.trigger ? { generationProvenance: { trigger: input.trigger } } : {}),
      updatedAt: new Date(),
    },
    where: and(eq(schema.jobs.id, job.id), eq(schema.jobs.organizationId, input.organizationId)),
  });

  const enqueued = await enqueueFileTranslationJobEvent({
    organizationId: input.organizationId,
    jobId: job.id,
    projectId: job.projectId,
    jobQueue: input.jobQueue,
  });
  if (!enqueued.ok) {
    return enqueued;
  }

  return { ok: true, jobId: job.id, projectId: job.projectId };
}

export async function enqueueFileTranslationJob(
  input: EnqueueFileTranslationJobInput,
): Promise<EnqueueFileTranslationJobResult> {
  const created = await createFileTranslationJob(input, { startsAtOnce: true });
  if (!created.ok) {
    return created;
  }

  return enqueueFileTranslationJobEvent({
    organizationId: input.organizationId,
    jobId: created.jobId,
    projectId: created.projectId,
    jobQueue: input.jobQueue,
  });
}
