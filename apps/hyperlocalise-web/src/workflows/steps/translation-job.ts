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
import { getStepMetadata } from "workflow";

import type { FailureCounts } from "@/lib/job-events/failure-cause";

import type {
  PretranslationOverride,
  PretranslationPolicy,
} from "@/lib/projects/pretranslation-policy";
import type { AiFeaturesError } from "@/lib/billing/ai-features";
import type { LaraCharacters } from "@/lib/billing/lara-characters";
import type { LaraCreditHoldError } from "@/lib/billing/lara-credit-hold";
import type { DatabaseClient } from "@/lib/database/client";
import type {
  SandboxTranslationContext,
  StringTranslationJobResult,
} from "@/lib/translation/domain";
import type { GlossaryValidationFailure } from "@/lib/glossary/validate-glossary-terms-in-translation";
import type { CliBilledTokenUsage, CliTokenUsage } from "@/lib/translation/cli-token-usage";
import type { ClaimedTranslationJob } from "@/lib/translation/jobs";
import type { RecordJobEventsInput } from "@/lib/job-events/job-events-writer";
import type {
  TranslationModelChoice,
  TranslationModelGroup,
} from "@/lib/translation/translation-model-choice";
import type { TranslationJobEventData } from "@/lib/workflow/types";

const EXECUTE_TRANSLATION_JOB_MAX_RETRIES = 3;

export async function claimTranslationJobStep(input: {
  event: TranslationJobEventData;
  runId: string;
}) {
  "use step";
  const { claimTranslationJob } = await import("@/lib/translation/jobs");
  return claimTranslationJob(input);
}

/**
 * Workflow DevKit serializes step returns with devalue. `Result` is a class
 * instance (`ok(undefined)`), so return a plain object instead.
 */
export type AiFeaturesAllowedStepResult = { ok: true } | { ok: false; error: AiFeaturesError };

export async function ensureAiFeaturesAllowedStep(input: {
  modelSource?: "managed" | "byok";
  organizationId: string;
  projectId: string;
}): Promise<AiFeaturesAllowedStepResult> {
  "use step";
  const { ensureAiFeaturesAllowed } = await import("@/lib/billing/ai-features");
  const result = await ensureAiFeaturesAllowed({ ...input, capability: "translation" });
  if (!result.ok) {
    return { ok: false, error: result.error };
  }
  return { ok: true };
}

/** The models a job translates its languages on, read once so that the whole run keeps them. */
export async function resolveTranslationModelGroupsStep(input: {
  organizationId: string;
  metadata: Record<string, string> | undefined;
  targetLocales: string[];
}): Promise<{ ok: true; groups: TranslationModelGroup[] } | { ok: false; code: string }> {
  "use step";
  const { resolveTranslationModelGroups } =
    await import("@/lib/translation/translation-model-groups");
  const groups = await resolveTranslationModelGroups(input);
  return groups.ok ? { ok: true, groups: groups.value } : { ok: false, code: groups.error.code };
}

/** The credit held for a job, or null when it needs none. See `holdLaraCredit`. */
export type HoldLaraCreditStepResult =
  | { ok: true; holdId: string | null }
  | { ok: false; error: LaraCreditHoldError };

/** Holds what a job's strings cost with Lara Think. `characters` is counted once per language. */
export async function holdLaraCreditStep(input: {
  organizationId: string;
  jobId: string;
  workflowRunId: string;
  /** Which of the job's models this is, when its languages use several. */
  part?: number;
  model: TranslationModelChoice | null;
  characters: number;
}): Promise<HoldLaraCreditStepResult> {
  "use step";
  const { holdLaraCredit } = await import("@/lib/billing/lara-credit-hold");
  const held = await holdLaraCredit({
    organizationId: input.organizationId,
    workKey: [`job:${input.jobId}:run:${input.workflowRunId}`, input.part || null]
      .filter(Boolean)
      .join(":"),
    model: input.model,
    characters: () => input.characters,
  });
  return held.ok ? { ok: true, holdId: held.value } : { ok: false, error: held.error };
}

/** Gives back what `holdLaraCredit` held, once the job's usage is recorded or the job stopped. */
export async function releaseLaraCreditStep(input: { organizationId: string; holdId: string }) {
  "use step";
  const { releaseLaraCredit } = await import("@/lib/billing/lara-credit-hold");
  await releaseLaraCredit(input);
}

export async function executeClaimedTranslationJobStep(job: ClaimedTranslationJob) {
  "use step";
  const [{ executeClaimedTranslationJob }, { isPermanentModelFailure }] = await Promise.all([
    import("@/lib/translation/jobs"),
    import("@/lib/translation/model-failure"),
  ]);
  const execution = await executeClaimedTranslationJob(job);
  // A failed call is tried again while the step has attempts left, unless asking cannot help.
  if (
    !execution.ok &&
    execution.cause &&
    !execution.final &&
    !isPermanentModelFailure(execution.cause) &&
    getStepMetadata().attempt <= EXECUTE_TRANSLATION_JOB_MAX_RETRIES
  ) {
    throw new Error(`string translation failed: ${execution.cause}`);
  }
  return execution;
}
executeClaimedTranslationJobStep.maxRetries = EXECUTE_TRANSLATION_JOB_MAX_RETRIES;

export async function completeTranslationJobStep(input: {
  jobId: string;
  projectId: string;
  workflowRunId: string;
  result: StringTranslationJobResult;
}) {
  "use step";
  const { completeTranslationJob } = await import("@/lib/translation/jobs");
  return completeTranslationJob(input);
}

/** Records what Lara translated in one run of a job. A record that is refused fails no job. */
async function recordJobLaraUsage(
  database: DatabaseClient,
  usage: {
    jobId: string;
    workflowRunId: string;
    projectId?: string;
    characters: LaraCharacters | undefined;
  },
) {
  if (!usage.characters) return;
  const { recordLaraUsage } = await import("@/lib/billing/lara-usage");
  const { isErr } = await import("@/lib/primitives/result/results");
  const { eq } = await import("drizzle-orm");
  const { schema } = await import("@/lib/database/client");
  const [job] = await database
    .select({ organizationId: schema.jobs.organizationId })
    .from(schema.jobs)
    .where(eq(schema.jobs.id, usage.jobId))
    .limit(1);
  if (!job) return;
  const recorded = await recordLaraUsage(database, {
    organizationId: job.organizationId,
    workKey: `job:${usage.jobId}:run:${usage.workflowRunId}`,
    characters: usage.characters,
    projectId: usage.projectId,
    jobId: usage.jobId,
  });
  if (isErr(recorded)) {
    console.error("[translation-job] Lara usage was not recorded", {
      jobId: usage.jobId,
      workflowRunId: usage.workflowRunId,
      error: recorded.error,
    });
  }
}

export async function failTranslationJobStep(input: {
  jobId: string;
  projectId: string;
  workflowRunId: string;
  code: string;
  message: string;
  failedLocales?: string[];
  followUpJobId?: string | null;
  /** Why most strings failed, and how many failed for each reason. */
  cause?: string;
  failureCounts?: FailureCounts;
  /** The part of the run that crashed. */
  stage?: string;
  /** Source characters of the Lara translations kept, by language. */
  laraCharacters?: LaraCharacters;
}) {
  "use step";
  const { failTranslationJob } = await import("@/lib/translation/jobs");
  const { laraCharacters, ...failure } = input;
  const failedJob = await failTranslationJob(failure);
  if (laraCharacters) {
    // The job failed, but the strings Lara translated before that stay in the project.
    const { db } = await import("@/lib/database/client");
    await recordJobLaraUsage(db, {
      jobId: input.jobId,
      workflowRunId: input.workflowRunId,
      projectId: input.projectId,
      characters: laraCharacters,
    });
  }
  const { recordJobEvents } = await import("@/lib/job-events/job-events-writer");
  await recordJobEvents({
    jobId: input.jobId,
    workflowRunId: input.workflowRunId,
    events: [
      {
        type: "job_failed",
        payload: {
          code: input.code,
          failedLocales: input.failedLocales ?? [],
          followUpJobId: input.followUpJobId ?? null,
          ...(input.cause ? { cause: input.cause } : {}),
          ...(input.failureCounts ? { failureCounts: input.failureCounts } : {}),
          ...(input.stage ? { stage: input.stage } : {}),
        },
      },
    ],
  });
  return failedJob;
}

export async function recordJobEventsStep(input: RecordJobEventsInput) {
  "use step";
  const { recordJobEvents } = await import("@/lib/job-events/job-events-writer");
  await recordJobEvents(input);
}

export async function markEmailTranslationJobRunning(input: {
  jobId: string;
  workflowRunId: string;
}) {
  "use step";
  const { and, eq, isNull, or } = await import("drizzle-orm");
  const { db, schema } = await import("@/lib/database/client");
  const { updateJobs } = await import("@/lib/job-change-events/job-writes");

  const [updatedJob] = await updateJobs(db, {
    set: {
      status: "running",
      workflowRunId: input.workflowRunId,
      lastError: null,
      outcomePayload: null,
      completedAt: null,
    },
    where: and(
      eq(schema.jobs.id, input.jobId),
      eq(schema.jobs.kind, "translation"),
      or(isNull(schema.jobs.workflowRunId), eq(schema.jobs.workflowRunId, input.workflowRunId)),
      // Do not claim terminal jobs: legacy rows may have null workflowRunId, and replays must not
      // reset succeeded/failed jobs that already share this workflowRunId.
      or(eq(schema.jobs.status, "queued"), eq(schema.jobs.status, "running")),
    ),
    returning: { id: schema.jobs.id },
  });

  if (!updatedJob) {
    throw new Error(
      `translation job ${input.jobId} is not owned by workflow run ${input.workflowRunId}`,
    );
  }
}

export async function markEmailTranslationJobSucceeded(input: {
  jobId: string;
  workflowRunId: string;
  sourceFilename: string;
  outputFilename: string;
  targetLocale: string;
  tokenUsage?: CliTokenUsage | null;
  laraCharacters?: LaraCharacters;
}) {
  "use step";
  const { and, eq } = await import("drizzle-orm");
  const { db, schema } = await import("@/lib/database/client");
  const { updateJobs } = await import("@/lib/job-change-events/job-writes");

  const succeededJob = await db.transaction(async (tx) => {
    const [updatedJob] = await updateJobs(tx, {
      set: {
        status: "succeeded",
        outcomePayload: {
          kind: "email_file_result",
          sourceFilename: input.sourceFilename,
          outputFilename: input.outputFilename,
          targetLocale: input.targetLocale,
        },
        lastError: null,
        completedAt: new Date(),
      },
      where: and(
        eq(schema.jobs.id, input.jobId),
        eq(schema.jobs.kind, "translation"),
        eq(schema.jobs.workflowRunId, input.workflowRunId),
      ),
      returning: { id: schema.jobs.id, organizationId: schema.jobs.organizationId },
    });

    if (!updatedJob) {
      throw new Error(
        `translation job ${input.jobId} is not owned by workflow run ${input.workflowRunId}`,
      );
    }

    await tx
      .update(schema.translationJobDetails)
      .set({ outcomeKind: "file_result" })
      .where(eq(schema.translationJobDetails.jobId, input.jobId));

    await recordJobLaraUsage(tx, {
      jobId: input.jobId,
      workflowRunId: input.workflowRunId,
      characters: input.laraCharacters,
    });

    return updatedJob;
  });

  const { completeAndTrackBillableUsage, formatUsageControlError } =
    await import("@/lib/billing/usage-control");
  const { loadSandboxByokCredentialForJob } = await import("@/lib/translation/sandbox-byok");
  const { withCliBillingMetadata } = await import("@/lib/translation/cli-token-usage");
  const { isErr } = await import("@/lib/primitives/result/results");
  const operationKey = `job:${input.jobId}:translation_jobs`;
  const byok =
    // Without token usage, as after a Lara or image job, there is no model to bill.
    !input.tokenUsage || (input.tokenUsage.modelId && input.tokenUsage.credentialSource)
      ? null
      : await loadSandboxByokCredentialForJob(input.jobId);
  const billedTokenUsage = withCliBillingMetadata(input.tokenUsage, byok);
  const trackUsageResult = await completeAndTrackBillableUsage({
    organizationId: succeededJob.organizationId,
    operationKey,
    autumnEventName: "translation_job.completed",
    unit: "job",
    meter: { lineItemId: "ai.translate.tokens" },
    tokenUsage: billedTokenUsage,
    aiCreditModelId: billedTokenUsage?.modelId,
    aiCreditCredentialSource: billedTokenUsage?.credentialSource,
    jobId: input.jobId,
    aiCreditSource: "email_translation_job_complete",
  });

  if (isErr(trackUsageResult)) {
    console.error("[email-translation-job] Autumn usage tracking failed after job succeeded", {
      jobId: input.jobId,
      operationKey,
      error: formatUsageControlError(trackUsageResult.error),
    });
  }
}

export async function markEmailTranslationJobFailed(input: {
  jobId: string;
  workflowRunId: string;
  reason: string;
}) {
  "use step";
  const { and, eq } = await import("drizzle-orm");
  const { db, schema } = await import("@/lib/database/client");
  const { updateJobs } = await import("@/lib/job-change-events/job-writes");

  const failedJob = await db.transaction(async (tx) => {
    const [updatedJob] = await updateJobs(tx, {
      set: {
        status: "failed",
        outcomePayload: {
          kind: "email_file_error",
          message: input.reason,
        },
        lastError: input.reason,
        completedAt: new Date(),
      },
      where: and(
        eq(schema.jobs.id, input.jobId),
        eq(schema.jobs.kind, "translation"),
        eq(schema.jobs.workflowRunId, input.workflowRunId),
      ),
      returning: {
        id: schema.jobs.id,
        kind: schema.jobs.kind,
        organizationId: schema.jobs.organizationId,
        projectId: schema.jobs.projectId,
      },
    });

    if (!updatedJob) {
      throw new Error(
        `translation job ${input.jobId} is not owned by workflow run ${input.workflowRunId}`,
      );
    }

    await tx
      .update(schema.translationJobDetails)
      .set({ outcomeKind: "error" })
      .where(eq(schema.translationJobDetails.jobId, input.jobId));

    return updatedJob;
  });

  const { enqueueJobFailedActivity } = await import("@/lib/activity-log/job-automation-events");
  await enqueueJobFailedActivity({
    actorCredentialId: null,
    actorKind: "system",
    actorUserId: null,
    errorCode: "email_file_error",
    jobId: failedJob.id,
    kind: failedJob.kind,
    organizationId: failedJob.organizationId,
    projectId: failedJob.projectId,
    status: "failed",
  });

  const { PRODUCT_USAGE_ANALYTICS_EVENTS } = await import("@/lib/analytics/events");
  const { serverAnalytics } = await import("@/lib/analytics/server");
  serverAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.translationJobFailed, {
    status: "failed",
    source: "email_translation_job",
  });
}

export async function getProjectOrganizationStep(projectId: string): Promise<string> {
  "use step";
  const { eq } = await import("drizzle-orm");
  const { db, schema } = await import("@/lib/database/client");

  const [project] = await db
    .select({ organizationId: schema.projects.organizationId })
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId))
    .limit(1);

  if (!project) {
    throw new Error(`project ${projectId} not found`);
  }

  return project.organizationId;
}

export async function getStoredFileStep(fileId: string, organizationId: string) {
  "use step";
  const { and, eq } = await import("drizzle-orm");
  const { db, schema } = await import("@/lib/database/client");

  const [file] = await db
    .select()
    .from(schema.storedFiles)
    .where(
      and(eq(schema.storedFiles.id, fileId), eq(schema.storedFiles.organizationId, organizationId)),
    )
    .limit(1);

  if (!file) {
    throw new Error(`stored file ${fileId} not found`);
  }

  return file;
}

/**
 * The project path of a stored file. Branches share stored files, so `branchName` picks whose
 * path it is; `main` is preferred without one.
 */
export async function getRepositorySourcePathForStoredFileStep(
  fileId: string,
  organizationId: string,
  branchName?: string | null,
) {
  "use step";
  const { getRepositorySourceFileVersionForStoredFile } =
    await import("@/lib/file-storage/records");
  const version = await getRepositorySourceFileVersionForStoredFile({
    fileId,
    organizationId,
    branchName,
  });

  return version?.sourcePath ?? null;
}

/** The project file's custom placeholder patterns; empty for files outside a project. */
export async function getPlaceholderPatternsForStoredFileStep(
  fileId: string,
  organizationId: string,
  branchName?: string | null,
): Promise<string[]> {
  "use step";
  const { getRepositorySourceFilePlaceholderPatternsForStoredFile } =
    await import("@/lib/file-storage/records");
  return getRepositorySourceFilePlaceholderPatternsForStoredFile({
    fileId,
    organizationId,
    branchName,
  });
}

/** `.xlsx` bytes for a legacy `.xls` source, or `null` when the workbook cannot be read. */
export async function convertXlsSourceForSandboxStep(
  content: Buffer,
): Promise<{ content: Buffer; contentType: string } | null> {
  "use step";
  const { convertXlsToXlsx } = await import("@/lib/translation/xlsx/xls-workbook");
  const { XLSX_CONTENT_TYPE } = await import("@/lib/translation/xlsx/xlsx-workbook");
  const converted = convertXlsToXlsx(content);
  return converted.ok
    ? { content: Buffer.from(converted.value), contentType: XLSX_CONTENT_TYPE }
    : null;
}

export async function getStoredFileContentStep(fileId: string, organizationId: string) {
  "use step";
  const { and, eq } = await import("drizzle-orm");
  const { db, schema } = await import("@/lib/database/client");
  const { readStoredFileBytes } = await import("@/lib/file-storage/stored-file-store");

  const [file] = await db
    .select({
      id: schema.storedFiles.id,
      organizationId: schema.storedFiles.organizationId,
      storageKey: schema.storedFiles.storageKey,
    })
    .from(schema.storedFiles)
    .where(
      and(eq(schema.storedFiles.id, fileId), eq(schema.storedFiles.organizationId, organizationId)),
    )
    .limit(1);

  if (!file) {
    throw new Error(`stored file ${fileId} not found`);
  }

  const content = await readStoredFileBytes(file);
  if (!content) {
    throw new Error(`stored file ${fileId} content not found`);
  }
  return content;
}

/** The source file with source text edited in the project written in, so a job translates it. */
export async function applyProjectSourceTextStep(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  /** A step gets a `Buffer` argument back as a plain `Uint8Array`. */
  content: Uint8Array;
  jobId?: string;
}) {
  "use step";
  const { applyProjectSourceText } = await import("@/lib/projects/files/source-text-editing");
  let repositorySourceFileId: string | undefined;
  if (input.jobId) {
    const { eq } = await import("drizzle-orm");
    const { db, schema } = await import("@/lib/database/client");
    const [details] = await db
      .select({ sourceFileVersionId: schema.translationJobDetails.sourceFileVersionId })
      .from(schema.translationJobDetails)
      .where(eq(schema.translationJobDetails.jobId, input.jobId))
      .limit(1);
    if (details?.sourceFileVersionId) {
      const [version] = await db
        .select({
          repositorySourceFileId: schema.repositorySourceFileVersions.repositorySourceFileId,
          organizationId: schema.repositorySourceFileVersions.organizationId,
          projectId: schema.repositorySourceFileVersions.projectId,
        })
        .from(schema.repositorySourceFileVersions)
        .where(eq(schema.repositorySourceFileVersions.id, details.sourceFileVersionId))
        .limit(1);
      if (
        version?.repositorySourceFileId &&
        version.organizationId === input.organizationId &&
        version.projectId === input.projectId
      ) {
        repositorySourceFileId = version.repositorySourceFileId;
      }
    }
  }
  const content = Buffer.from(
    input.content.buffer,
    input.content.byteOffset,
    input.content.byteLength,
  );
  return (await applyProjectSourceText({ ...input, content, repositorySourceFileId })).content;
}

export async function storeOutputFileStep(input: {
  organizationId: string;
  projectId: string;
  jobId: string;
  filename: string;
  contentType: string;
  content: Buffer;
}) {
  "use step";
  const { createStoredFile } = await import("@/lib/file-storage/records");
  return createStoredFile({
    organizationId: input.organizationId,
    projectId: input.projectId,
    createdByUserId: null,
    role: "output",
    sourceKind: "job_output",
    sourceJobId: input.jobId,
    filename: input.filename,
    contentType: input.contentType,
    content: input.content,
    metadata: {},
  });
}

/**
 * Records one language's match analysis for Reports and fills its strings from the memory, in
 * one step so a large memory is matched once per language.
 */
/** Retries of a language's memory step whose memory-match Lambda failed; one more attempt follows. */
const PREPARE_FILE_LOCALE_MEMORY_MAX_RETRIES = 2;

export async function prepareFileLocaleMemoryStep(input: {
  organizationId: string;
  projectId: string;
  jobId: string;
  sourceLocale: string;
  targetLocale: string;
  sourceEntries: Record<string, string>;
  reuseMemory: boolean;
  memoryThreshold?: number;
  /** The parts the language's matching ran in before this step, if it ran in parts. */
  matchedChunks?: number;
  /** Strings the project already has translated, which are not work for this job. */
  savedKeys?: string[];
}): Promise<{ prefilled: Record<string, string>; scoresByKey: Record<string, number> }> {
  "use step";
  const { prepareFileLocaleMemory } = await import("@/lib/translation/file-locale-memory");
  // Step results are stored with the run; the match details the workflow never reads would only
  // bloat them, as a large file holds a match per string.
  // A failed memory-match Lambda is retried; the last attempt goes on without fuzzy matches.
  const { attempt } = getStepMetadata();
  return prepareFileLocaleMemory({
    ...input,
    retryMatchFailures: attempt <= PREPARE_FILE_LOCALE_MEMORY_MAX_RETRIES,
  });
}
prepareFileLocaleMemoryStep.maxRetries = PREPARE_FILE_LOCALE_MEMORY_MAX_RETRIES;

/** How many parts a language's memory matching runs in; see `planFileLocaleMemory`. */
export async function planFileLocaleMemoryStep(input: {
  projectId: string;
  sourceLocale: string;
  targetLocale: string;
  textCount: number;
}): Promise<{ chunks: number }> {
  "use step";
  const { planFileLocaleMemory } = await import("@/lib/translation/file-locale-memory");
  return planFileLocaleMemory(input);
}

/** Matches one part of a language's texts and keeps the matches; see `matchFileLocaleMemoryChunk`. */
export async function matchFileLocaleMemoryChunkStep(input: {
  jobId: string;
  organizationId?: string;
  projectId: string;
  sourceLocale: string;
  targetLocale: string;
  chunk: number;
  chunkCount: number;
  texts: string[];
}): Promise<void> {
  "use step";
  const { matchFileLocaleMemoryChunk } = await import("@/lib/translation/file-locale-memory");
  const { attempt } = getStepMetadata();
  await matchFileLocaleMemoryChunk({
    ...input,
    retryMatchFailures: attempt <= PREPARE_FILE_LOCALE_MEMORY_MAX_RETRIES,
  });
}
matchFileLocaleMemoryChunkStep.maxRetries = PREPARE_FILE_LOCALE_MEMORY_MAX_RETRIES;

/** The project's pre-translation settings with the job's overrides. */
export async function resolveFilePretranslationPolicyStep(input: {
  organizationId: string;
  projectId: string;
  override?: PretranslationOverride;
  ignoreTranslationMemory?: boolean;
}): Promise<PretranslationPolicy> {
  "use step";
  const { loadProjectPretranslationPolicy } =
    await import("@/lib/projects/load-project-pretranslation-policy");
  const { resolvePretranslationPolicy } = await import("@/lib/projects/pretranslation-policy");
  return resolvePretranslationPolicy(await loadProjectPretranslationPolicy(input), input.override, {
    ignoreTranslationMemory: input.ignoreTranslationMemory,
  });
}

export async function loadProjectTranslationsAsPrefilledEntriesStep(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  jobId?: string;
}) {
  "use step";
  const { loadProjectTranslationsAsPrefilledEntries } =
    await import("@/lib/projects/translations/project-translation-service");
  // Only file writers read the segment sources, so they stay out of the step's saved result.
  const { editedSegmentSources: _sources, ...prefill } =
    await loadProjectTranslationsAsPrefilledEntries(input);
  return prefill;
}

export async function persistFileTranslationMemoryEntriesStep(input: {
  projectId: string;
  jobId: string;
  sourceLocale: string;
  targetLocale: string;
  sourcePath: string;
  sourceFileHash: string;
  sourceEntries: Record<string, string>;
  targetEntries: Record<string, string>;
}) {
  "use step";
  const { persistFileTranslationMemoryEntries } = await import("@/lib/translation/file-memory");
  return persistFileTranslationMemoryEntries(input);
}

export async function persistFileProjectTranslationsStep(input: {
  organizationId: string;
  projectId: string;
  jobId: string;
  sourcePath: string;
  sourceLocale: string;
  targetLocale: string;
  sourceEntries: Record<string, string>;
  targetEntries: Record<string, string>;
  approvedKeys?: string[];
  lockKeys?: string[];
  /** Keys holding the translation memory's text, saved with the `memory` origin. */
  memoryKeys?: string[];
  /** The job's key for each stored key spelled otherwise in the file. */
  fileKeyByStoredKey?: Record<string, string>;
}) {
  "use step";
  const { persistFileJobTranslations } =
    await import("@/lib/projects/translations/project-translation-service");
  return persistFileJobTranslations(input);
}

export async function persistDocumentVariantBytesStep(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  content: Buffer;
  contentType: string;
  filename: string;
  repositorySourceFileId?: string | null;
  sourceJobId?: string | null;
}) {
  "use step";
  const { getImageVariant, replaceImageVariantBytes } =
    await import("@/lib/projects/files/image-variant-service");
  const { FileTranslationWorkflowError } = await import("@/workflows/file-translation-partial");
  const result = await replaceImageVariantBytes({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    targetLocale: input.targetLocale,
    content: input.content,
    contentType: input.contentType,
    filename: input.filename,
    repositorySourceFileId: input.repositorySourceFileId,
    sourceJobId: input.sourceJobId,
    provenance: "translation_job",
  });
  if (!result.ok) {
    if (result.error.code === "approved_locked") {
      const existing = await getImageVariant({
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourcePath: input.sourcePath,
        targetLocale: input.targetLocale,
      });
      if (existing?.storedFileId) {
        return existing;
      }
    }
    throw new FileTranslationWorkflowError(
      "document_variant_failed",
      "failed to persist document variant",
    );
  }
  return result.value;
}

export async function completeFileTranslationJobStep(input: {
  jobId: string;
  projectId: string;
  workflowRunId: string;
  outputFiles: Array<{ fileId: string; locale: string; filename: string }>;
  /** Tokens the job spent, one entry for each model. */
  tokenUsage?: CliBilledTokenUsage[];
  /** Source characters of the Lara translations kept, by language. */
  laraCharacters?: LaraCharacters;
  failedLocales?: string[];
  followUpJobId?: string | null;
  message?: string;
  code?: string;
  /** Why most strings of the failed languages failed, and how many for each reason. */
  cause?: string;
  failureCounts?: FailureCounts;
}) {
  "use step";
  const { and, eq } = await import("drizzle-orm");
  const { db, schema } = await import("@/lib/database/client");
  const { updateJobs } = await import("@/lib/job-change-events/job-writes");

  const { loadEarlierIncompleteFiles, loadEarlierOutputFiles, partialResultFiles } =
    await import("@/lib/translation/earlier-output-files");

  const didSucceed = await db.transaction(async (tx) => {
    const earlierOutputFiles = await loadEarlierOutputFiles(tx, {
      jobId: input.jobId,
      coveredLocales: [
        ...input.outputFiles.map((file) => file.locale),
        ...(input.failedLocales ?? []),
      ],
    });
    const incompleteFiles = await loadEarlierIncompleteFiles(tx, {
      jobId: input.jobId,
      locales: input.failedLocales ?? [],
    });
    const [updatedJob] = await updateJobs(tx, {
      set: {
        status: "succeeded",
        outcomePayload: {
          ...partialResultFiles({
            outputFiles: [...earlierOutputFiles, ...input.outputFiles],
            incompleteFiles,
          }),
          ...(input.failedLocales && input.failedLocales.length > 0
            ? { failedLocales: input.failedLocales }
            : {}),
          ...(input.followUpJobId ? { followUpJobId: input.followUpJobId } : {}),
          ...(input.message ? { message: input.message } : {}),
          ...(input.code ? { code: input.code } : {}),
          ...(input.cause ? { cause: input.cause } : {}),
          ...(input.failureCounts ? { failureCounts: input.failureCounts } : {}),
        },
        lastError: null,
        completedAt: new Date(),
      },
      where: and(
        eq(schema.jobs.kind, "translation"),
        eq(schema.jobs.id, input.jobId),
        eq(schema.jobs.projectId, input.projectId),
        eq(schema.jobs.workflowRunId, input.workflowRunId),
      ),
      returning: { id: schema.jobs.id },
    });

    if (!updatedJob) {
      return false;
    }

    await tx
      .update(schema.translationJobDetails)
      .set({ outcomeKind: "file_result" })
      .where(eq(schema.translationJobDetails.jobId, input.jobId));

    await recordJobLaraUsage(tx, {
      jobId: input.jobId,
      workflowRunId: input.workflowRunId,
      projectId: input.projectId,
      characters: input.laraCharacters,
    });

    return true;
  });

  if (!didSucceed) {
    throw new Error(
      `translation job ${input.jobId} is not owned by workflow run ${input.workflowRunId}`,
    );
  }

  const { recordJobEvents } = await import("@/lib/job-events/job-events-writer");
  await recordJobEvents({
    jobId: input.jobId,
    workflowRunId: input.workflowRunId,
    events: [
      {
        type: "job_succeeded",
        payload: {
          completedLocales: input.outputFiles.map((file) => file.locale),
          failedLocales: input.failedLocales ?? [],
          followUpJobId: input.followUpJobId ?? null,
        },
      },
    ],
  });

  const { captureJobStatus } = await import("@/lib/reporting/capture");
  await captureJobStatus({
    jobId: input.jobId,
    status: "succeeded",
  });
  const { completeAndTrackBillableUsage, formatUsageControlError } =
    await import("@/lib/billing/usage-control");
  const { billedModelUsage } = await import("@/lib/translation/cli-token-usage");
  const { isErr } = await import("@/lib/primitives/result/results");
  const operationKey = `job:${input.jobId}:translation_jobs`;
  // An earlier run may have been charged for its tokens already.
  const [retry] = await db
    .select({ id: schema.jobEvents.id })
    .from(schema.jobEvents)
    .where(and(eq(schema.jobEvents.jobId, input.jobId), eq(schema.jobEvents.type, "job_retried")))
    .limit(1);
  const [jobForUsage] = await db
    .select({ organizationId: schema.jobs.organizationId })
    .from(schema.jobs)
    .where(eq(schema.jobs.id, input.jobId))
    .limit(1);
  if (!jobForUsage?.organizationId) {
    throw new Error(`translation job ${input.jobId} has no organization for usage tracking`);
  }

  const trackUsageResult = await completeAndTrackBillableUsage({
    organizationId: jobForUsage.organizationId,
    operationKey,
    autumnEventName: "translation_job.completed",
    unit: "job",
    meter: { lineItemId: "ai.translate.tokens" },
    ...billedModelUsage(input.tokenUsage ?? []),
    ...(retry ? { runKey: input.workflowRunId } : {}),
    jobId: input.jobId,
    aiCreditSource: "translation_job_complete",
  });

  if (isErr(trackUsageResult)) {
    console.error("[file-translation-job] Autumn usage tracking failed after job succeeded", {
      jobId: input.jobId,
      operationKey,
      error: formatUsageControlError(trackUsageResult.error),
    });
  }
}

export type LocalizeImageVariantForJobStepResult = {
  fileId: string;
  locale: string;
  filename: string;
  /** Glossary rules the localized image broke; empty when it passed or was not checked. */
  glossaryFailures: GlossaryValidationFailure[];
  /** Whether glossary QA read the localized image. */
  glossaryChecked: boolean;
};

export async function localizeImageVariantForJobStep(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  sourceLocale?: string | null;
  sourceStoredFileId: string;
  /** The job's version branch; its variant is never stored over another branch's. */
  branchName?: string | null;
  sourceJobId: string;
  createdByUserId?: string | null;
  /** Project context assembled for the job: glossary, guidelines, project context. */
  context?: SandboxTranslationContext | null;
  /** The job's translation instructions. */
  instructions?: string | null;
  /** Text read off the source image, for glossary matching and QA. */
  sourceText?: string | null;
  /** Glossary feedback from a previous attempt that failed QA. */
  retryFeedback?: string | null;
}): Promise<LocalizeImageVariantForJobStepResult> {
  "use step";
  const { getRepositorySourceFileVersionForStoredFile } =
    await import("@/lib/file-storage/records");
  const { getImageVariant, localizeAndStoreImageVariant, readStoredImageText } =
    await import("@/lib/projects/files/image-variant-service");
  const { localizedImageOutputFilename } = await import("@/lib/agents/image-localization");
  const { buildImageTranslationContextLines, checkableImageGlossaryTerms, validateImageGlossary } =
    await import("@/lib/projects/files/image-translation-context");

  const version = await getRepositorySourceFileVersionForStoredFile({
    fileId: input.sourceStoredFileId,
    organizationId: input.organizationId,
    branchName: input.branchName,
  });

  const filename = localizedImageOutputFilename(
    input.sourcePath.split("/").at(-1) ?? "image.png",
    input.targetLocale,
    "image/png",
  );

  const result = await localizeAndStoreImageVariant({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    targetLocale: input.targetLocale,
    sourceLocale: input.sourceLocale,
    sourceStoredFileId: input.sourceStoredFileId,
    repositorySourceFileId: version?.repositorySourceFileId ?? null,
    contextLines: buildImageTranslationContextLines({
      context: input.context,
      targetLocale: input.targetLocale,
      instructions: input.instructions,
      retryFeedback: input.retryFeedback,
    }),
    provenance: "translation_job",
    sourceJobId: input.sourceJobId,
    createdByUserId: input.createdByUserId,
  });

  if (!result.ok) {
    if (result.error.code === "approved_locked") {
      const existing = await getImageVariant({
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourcePath: input.sourcePath,
        targetLocale: input.targetLocale,
      });

      if (!existing?.storedFileId) {
        throw new Error("image localization failed: approved_locked");
      }

      // An approved image was reviewed by a person; QA does not second-guess it.
      return {
        fileId: existing.storedFileId,
        locale: input.targetLocale,
        filename,
        glossaryFailures: [],
        glossaryChecked: false,
      };
    }

    throw new Error(`image localization failed: ${result.error.code}`);
  }

  if (!result.value.storedFileId) {
    throw new Error("image localization produced no stored file");
  }

  const sourceText = input.sourceText ?? "";
  const checkable = checkableImageGlossaryTerms({
    context: input.context,
    targetLocale: input.targetLocale,
    sourceText,
  });
  let glossaryFailures: GlossaryValidationFailure[] = [];
  let glossaryChecked = false;
  if (checkable.length > 0) {
    const targetText = await readStoredImageText({
      organizationId: input.organizationId,
      projectId: input.projectId,
      storedFileId: result.value.storedFileId,
    });
    if (targetText.ok) {
      glossaryChecked = true;
      glossaryFailures = validateImageGlossary({
        context: input.context,
        targetLocale: input.targetLocale,
        sourceText,
        targetText: targetText.value,
      });
    }
  }

  return {
    fileId: result.value.storedFileId,
    locale: input.targetLocale,
    filename,
    glossaryFailures,
    glossaryChecked,
  };
}

/** Text read off a project image, for glossary matching; empty when none could be read. */
export async function readImageSourceTextForJobStep(input: {
  organizationId: string;
  projectId: string;
  storedFileId: string;
  sourceLocale: string;
  targetLocales: string[];
}): Promise<string> {
  "use step";
  const { readStoredImageText } = await import("@/lib/projects/files/image-variant-service");
  const { listGlossaryTermsForProject } = await import("@/lib/glossary/query-glossary-terms");
  const { projectSearchesGuidelines } =
    await import("@/lib/knowledge-memory/live-project-guidelines");
  const { resolveWorkspaceKnowledgeFlag } = await import("@/lib/flags/workspace-flags");
  // Reviewed text layers are free to read. Extraction is a model call, so it runs
  // only when the project has glossary terms or guidelines to match.
  const hasGlossaryTerms =
    (
      await listGlossaryTermsForProject({
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourceLocale: input.sourceLocale,
        targetLocales: input.targetLocales,
        maxPairs: 1,
      })
    ).length > 0;
  const allowExtraction =
    hasGlossaryTerms ||
    ((await resolveWorkspaceKnowledgeFlag({ organizationId: input.organizationId }).catch(
      () => false,
    )) &&
      (await projectSearchesGuidelines(input)));
  const result = await readStoredImageText({
    organizationId: input.organizationId,
    projectId: input.projectId,
    storedFileId: input.storedFileId,
    allowExtraction,
  });
  return result.ok ? result.value : "";
}

export async function localizeVideoVariantForJobStep(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  sourceLocale?: string | null;
  sourceStoredFileId: string;
  /** The job's version branch; its variant is never stored over another branch's. */
  branchName?: string | null;
  sourceJobId: string;
  createdByUserId?: string | null;
}) {
  "use step";
  const { getRepositorySourceFileVersionForStoredFile } =
    await import("@/lib/file-storage/records");
  const { getVideoVariant, localizeAndStoreVideoVariant } =
    await import("@/lib/projects/files/video-variant-service");
  const { localizedVideoOutputFilename } = await import("@/lib/agents/video-localization");

  const version = await getRepositorySourceFileVersionForStoredFile({
    fileId: input.sourceStoredFileId,
    organizationId: input.organizationId,
    branchName: input.branchName,
  });

  const filename = localizedVideoOutputFilename(
    input.sourcePath.split("/").at(-1) ?? "video.mp4",
    input.targetLocale,
  );

  const result = await localizeAndStoreVideoVariant({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    targetLocale: input.targetLocale,
    sourceLocale: input.sourceLocale,
    sourceStoredFileId: input.sourceStoredFileId,
    repositorySourceFileId: version?.repositorySourceFileId ?? null,
    provenance: "translation_job",
    sourceJobId: input.sourceJobId,
    createdByUserId: input.createdByUserId,
  });

  if (!result.ok) {
    if (result.error.code === "approved_locked") {
      const existing = await getVideoVariant({
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourcePath: input.sourcePath,
        targetLocale: input.targetLocale,
      });

      if (!existing?.storedFileId) {
        throw new Error("video localization failed: approved_locked");
      }

      return {
        fileId: existing.storedFileId,
        locale: input.targetLocale,
        filename,
      };
    }

    throw new Error(`video localization failed: ${result.error.code}`);
  }

  if (!result.value.storedFileId) {
    throw new Error("video localization produced no stored file");
  }

  return {
    fileId: result.value.storedFileId,
    locale: input.targetLocale,
    filename,
  };
}

/**
 * Records strings as work for the job in Reports after it started: the project had a translation,
 * which failed a check, so the model or a person has to do it again.
 */
export async function captureFileAnalysisStep(input: {
  organizationId: string;
  projectId: string;
  jobId: string;
  sourceLocale: string;
  targetLocale: string;
  sourceEntries: Record<string, string>;
}) {
  "use step";
  const { captureAnalysis } = await import("@/lib/reporting/capture");
  await captureAnalysis({
    ...input,
    // A file job's memory units are keyed by the string key they were translated under.
    segmentContexts: Object.fromEntries(
      Object.keys(input.sourceEntries).map((key) => [key, { segmentKey: key }]),
    ),
  });
}

export async function captureFileCompletionsStep(input: {
  organizationId: string;
  jobId: string;
  targetLocale: string;
  sourceEntries: Record<string, string>;
  targetEntries: Record<string, string>;
  /** Strings whose text was taken from the translation memory; the rest came from the model. */
  memoryKeys?: string[];
}) {
  "use step";
  const { captureCompletions } = await import("@/lib/reporting/capture");
  const memoryKeys = new Set(input.memoryKeys ?? []);
  await captureCompletions({
    organizationId: input.organizationId,
    jobId: input.jobId,
    targetLocale: input.targetLocale,
    provenance: "automated",
    source: "ai",
    sources: Object.fromEntries(
      Object.keys(input.targetEntries)
        .filter((key) => memoryKeys.has(key))
        .map((key) => [key, "memory" as const]),
    ),
    sourceEntries: Object.fromEntries(
      Object.entries(input.sourceEntries).filter(([key]) => input.targetEntries[key]?.trim()),
    ),
  });
}
