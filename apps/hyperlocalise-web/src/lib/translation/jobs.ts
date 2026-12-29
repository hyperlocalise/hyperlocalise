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
import {
  failureCauseDetails,
  failureCauseMessage,
  workspaceKeyFailureCause,
  type FailureCause,
  type FailureCounts,
} from "@/lib/job-events/failure-cause";
import { loadResultBeforeRetry, partialResultFiles } from "@/lib/translation/earlier-output-files";
import { classifyModelFailure } from "@/lib/translation/model-failure";
import { combineStringResults } from "./string-translation-by-model";
import type { TranslationModelChoice } from "./translation-model-choice";
import { loadTranslationModelGroups } from "./translation-model-groups";
import { and, eq, isNull, or } from "drizzle-orm";

import {
  stringTranslationJobInputSchema,
  type StringTranslationJobInput,
} from "@/api/routes/project/job.schema";
import { PRODUCT_USAGE_ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { serverAnalytics } from "@/lib/analytics/server";
import { db, schema } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import type { TranslationJobEventData } from "@/lib/workflow/types";
import {
  isProjectTranslationKeyHidden,
  persistStringJobTranslations,
} from "@/lib/projects/translations/project-translation-service";
import { trackStringTranslationTokenUsage } from "@/lib/billing/agent-runtime-usage";
import {
  completeAndTrackBillableUsage,
  formatUsageControlError,
} from "@/lib/billing/usage-control";
import { isErr } from "@/lib/primitives/result/results";
import { captureAnalysis, captureCompletions, captureJobStatus } from "@/lib/reporting/capture";
import { defaultTranslationMemoryMatchResolution } from "@/lib/providers/capabilities/match-resolution";
import { TranslationContextBuilder } from "@/lib/translation/context";
import {
  OrganizationModelResolver,
  StringTranslationOutputError,
} from "@/lib/translation/generation";
import {
  generationModelFromGatewayId,
  machineTranslationProvenance,
} from "@/lib/translation/generation-provenance";
import { recordModelGenerationProvenance } from "@/lib/translation/generation-provenance-store";
import type {
  StringTranslationGenerator,
  StringTranslationJobResult,
  TranslationFileSettings,
} from "@/lib/translation/domain";
import { billLaraUsage } from "@/lib/translation/lara-string-translation";
import {
  MachineTranslationStringError,
  translationFailureCounts,
} from "@/lib/translation/machine-translation-string-engine";
import { effectivePlaceholderPatternsSql } from "@/lib/projects/files/effective-placeholder-patterns";
import { safeErrorLogFields } from "@/lib/safe-error-log-fields";

export type ClaimedTranslationJob = {
  id: string;
  projectId: string;
  // Only AI key jobs are queued, and they run in keyTranslationJobWorkflow.
  type: "string" | "file" | "keys";
  inputPayload: unknown;
  workflowRunId: string;
  knowledgeMemoryEnabled: boolean;
};

export type ClaimTranslationJobResult =
  | {
      kind: "claimed";
      job: ClaimedTranslationJob;
    }
  | {
      kind: "skipped";
      job: StoredTranslationJob;
    };

const TRANSLATION_FAILED_MESSAGE = "the AI model returned an error. Try again.";

/** Why a string job's model call gave no translation to save. */
function stringJobFailureCause(error: unknown, credentialSource: "gateway" | "byok"): FailureCause {
  if (error instanceof StringTranslationOutputError) {
    const locales = [...error.localeProblems.keys(), ...error.failures.map(({ locale }) => locale)];
    const causes = new Set(locales.map((locale) => error.causeFor(locale)));
    return causes.size === 1 ? [...causes][0]! : "answer_rejected";
  }
  const cause = classifyModelFailure(error);
  return credentialSource === "byok" ? workspaceKeyFailureCause(cause) : cause;
}

/** Causes that come with an answer the provider has already charged us for. */
const ANSWER_CAUSES: ReadonlySet<FailureCause> = new Set([
  "answer_rejected",
  "empty_answer",
  "validation_failed",
]);

/** The key of a stored string, and its file's format and placeholders. */
async function loadStoredKey(input: {
  projectId: string;
  translationKeyId: string;
}): Promise<{ key: string; fileSettings: TranslationFileSettings } | undefined> {
  const keys = schema.projectTranslationKeys;
  const files = schema.repositorySourceFiles;
  const [row] = await db
    .select({
      key: keys.key,
      sourcePath: files.sourcePath,
      messageFormat: files.messageFormat,
      placeholderPatterns: effectivePlaceholderPatternsSql(
        files.placeholderPatterns,
        keys.projectId,
      ),
    })
    .from(keys)
    .leftJoin(files, eq(files.id, keys.repositorySourceFileId))
    .where(and(eq(keys.id, input.translationKeyId), eq(keys.projectId, input.projectId)))
    .limit(1);
  if (!row) return undefined;
  const { key, ...fileSettings } = row;
  return { key, fileSettings };
}

export type TranslationJobExecutionResult =
  | {
      ok: true;
      result: StringTranslationJobResult;
    }
  | {
      ok: false;
      code: string;
      message: string;
      failedLocales?: string[];
      cause?: FailureCause;
      failureCounts?: FailureCounts;
      /** Set when asking again would only pay for the same rejected answer. */
      final?: true;
      /** The tokens of answers that could not be used, by model. */
      spent?: Pick<StringTranslationJobResult, "tokenUsage" | "otherModelUsage">;
    };

type StoredTranslationJob = NonNullable<Awaited<ReturnType<TranslationJobRepository["getStored"]>>>;

/**
 * Records a finished string job for Reports: the word count and match band of its one source
 * string for every requested target locale, then a completion for each requested locale that got
 * a translation. Locales the model left out still count as workload, and locales it was not asked
 * for are ignored. The analysis is written here, just before the completions that need it, rather
 * than before translating, so it never delays the job. AI cost is not recorded here: billing
 * prices it (`completeAndTrackBillableUsage`).
 */
async function recordStringJobReporting(input: {
  organizationId: string;
  projectId: string;
  jobId: string;
  sourceLocale: string;
  sourceText: string;
  segmentId: string;
  targetLocales: string[];
  translations: StringTranslationJobResult["translations"];
}) {
  const sourceEntries = { [input.segmentId]: input.sourceText };
  const translated = new Set(
    input.translations
      .filter((translation) => translation.text.trim())
      .map((translation) => translation.locale),
  );
  for (const targetLocale of new Set(input.targetLocales)) {
    await captureAnalysis({
      organizationId: input.organizationId,
      projectId: input.projectId,
      jobId: input.jobId,
      sourceLocale: input.sourceLocale,
      targetLocale,
      sourceEntries,
    });
    if (!translated.has(targetLocale)) continue;
    await captureCompletions({
      organizationId: input.organizationId,
      jobId: input.jobId,
      targetLocale,
      sourceEntries,
      provenance: "automated",
      source: "ai",
    });
  }
}

class TranslationJobRepository {
  async getStored(jobId: string, projectId: string) {
    const [job] = await db
      .select({
        id: schema.jobs.id,
        projectId: schema.jobs.projectId,
        type: schema.translationJobDetails.type,
        status: schema.jobs.status,
        inputPayload: schema.jobs.inputPayload,
        outcomeKind: schema.translationJobDetails.outcomeKind,
        outcomePayload: schema.jobs.outcomePayload,
        lastError: schema.jobs.lastError,
        workflowRunId: schema.jobs.workflowRunId,
        completedAt: schema.jobs.completedAt,
      })
      .from(schema.jobs)
      .innerJoin(
        schema.translationJobDetails,
        eq(schema.translationJobDetails.jobId, schema.jobs.id),
      )
      .where(
        and(
          eq(schema.jobs.kind, "translation"),
          eq(schema.jobs.id, jobId),
          eq(schema.jobs.projectId, projectId),
        ),
      )
      .limit(1);

    return job ? { ...job, projectId: job.projectId ?? projectId } : undefined;
  }

  async claim(input: {
    event: TranslationJobEventData;
    runId: string;
  }): Promise<ClaimTranslationJobResult> {
    const attachedJob = await updateJobs(db, {
      set: { workflowRunId: input.runId },
      where: and(
        eq(schema.jobs.kind, "translation"),
        eq(schema.jobs.id, input.event.jobId),
        eq(schema.jobs.projectId, input.event.projectId),
        isNull(schema.jobs.workflowRunId),
      ),
      returning: {
        id: schema.jobs.id,
        projectId: schema.jobs.projectId,
        runId: schema.jobs.workflowRunId,
      },
    }).then(async ([job]) => {
      if (job) {
        const storedJob = await this.getStored(job.id, job.projectId ?? input.event.projectId);
        if (!storedJob) {
          throw new Error(
            `translation job ${input.event.jobId} was not found in project ${input.event.projectId}`,
          );
        }

        return {
          id: storedJob.id,
          projectId: storedJob.projectId,
          type: storedJob.type,
          runId: input.runId,
          ownedByCurrentRun: true,
        };
      }

      const existingJob = await this.getStored(input.event.jobId, input.event.projectId);
      if (!existingJob) {
        throw new Error(
          `translation job ${input.event.jobId} was not found in project ${input.event.projectId}`,
        );
      }

      return {
        id: existingJob.id,
        projectId: existingJob.projectId,
        type: existingJob.type,
        runId: existingJob.workflowRunId,
        ownedByCurrentRun: existingJob.workflowRunId === input.runId,
      };
    });

    if (!attachedJob.runId) {
      throw new Error(
        `translation job ${input.event.jobId} does not have an associated workflow run id`,
      );
    }

    if (!attachedJob.ownedByCurrentRun) {
      const existingJob = await this.getStored(input.event.jobId, input.event.projectId);
      if (!existingJob) {
        throw new Error(
          `translation job ${input.event.jobId} was not found in project ${input.event.projectId}`,
        );
      }

      return { kind: "skipped", job: existingJob };
    }

    const [claimedJob] = await updateJobs(db, {
      set: {
        status: "running",
        lastError: null,
        outcomePayload: null,
        completedAt: null,
      },
      where: and(
        eq(schema.jobs.kind, "translation"),
        eq(schema.jobs.id, input.event.jobId),
        eq(schema.jobs.projectId, input.event.projectId),
        or(eq(schema.jobs.status, "queued"), eq(schema.jobs.status, "running")),
        eq(schema.jobs.workflowRunId, attachedJob.runId),
      ),
      returning: {
        id: schema.jobs.id,
        projectId: schema.jobs.projectId,
        inputPayload: schema.jobs.inputPayload,
      },
    });

    if (!claimedJob) {
      const existingJob = await this.getStored(input.event.jobId, input.event.projectId);
      if (!existingJob) {
        throw new Error(
          `translation job ${input.event.jobId} was not found in project ${input.event.projectId}`,
        );
      }

      return { kind: "skipped", job: existingJob };
    }

    await db
      .update(schema.translationJobDetails)
      .set({ outcomeKind: null })
      .where(eq(schema.translationJobDetails.jobId, input.event.jobId));

    return {
      kind: "claimed",
      job: {
        id: claimedJob.id,
        projectId: claimedJob.projectId ?? input.event.projectId,
        type: attachedJob.type,
        inputPayload: claimedJob.inputPayload,
        workflowRunId: attachedJob.runId,
        knowledgeMemoryEnabled: input.event.knowledgeMemoryEnabled === true,
      },
    };
  }
}

class TranslationJobExecutor {
  constructor(
    private readonly contextBuilder = new TranslationContextBuilder(),
    private readonly modelResolver = new OrganizationModelResolver(),
  ) {}

  async execute(
    claimedJob: ClaimedTranslationJob,
    translateStringJobOverride?: StringTranslationGenerator,
  ): Promise<TranslationJobExecutionResult> {
    if (claimedJob.type !== "string") {
      return {
        ok: false,
        code: "unsupported_job_type",
        message: `translation job type ${claimedJob.type} is not supported`,
      };
    }

    const parsedInput = stringTranslationJobInputSchema.safeParse(claimedJob.inputPayload);
    if (!parsedInput.success) {
      return {
        ok: false,
        code: "invalid_string_translation_job_input",
        message: "invalid stored string translation job input",
      };
    }

    if (parsedInput.data.translationKeyId) {
      const isHidden = await isProjectTranslationKeyHidden({
        projectId: claimedJob.projectId,
        translationKeyId: parsedInput.data.translationKeyId,
      });
      if (isHidden) {
        return {
          ok: false,
          code: "translation_key_hidden",
          message: "Hidden source strings are skipped by translation jobs",
        };
      }
    }

    const contextResult = await this.contextBuilder.build(
      claimedJob.projectId,
      parsedInput.data,
      undefined,
      {
        knowledgeMemoryEnabled: claimedJob.knowledgeMemoryEnabled,
        translationMemoryMatchResolution: defaultTranslationMemoryMatchResolution,
      },
    );

    if (!contextResult.ok) {
      return {
        ok: false,
        code: contextResult.code,
        message: contextResult.message,
      };
    }

    await updateJobs(db, {
      set: { contextSnapshot: contextResult.context.toSnapshot() },
      where: and(
        eq(schema.jobs.id, claimedJob.id),
        eq(schema.jobs.projectId, claimedJob.projectId),
      ),
    });
    await captureJobStatus({
      jobId: claimedJob.id,
      status: "running",
    });

    if (translateStringJobOverride) {
      const result = await translateStringJobOverride(
        contextResult.context.toStringTranslationInput(
          contextResult.context.project.name,
          contextResult.context.project.translationContext,
        ),
      );

      return { ok: true, result };
    }

    const [project] = await db
      .select({ organizationId: schema.projects.organizationId })
      .from(schema.projects)
      .where(eq(schema.projects.id, claimedJob.projectId))
      .limit(1);
    if (!project) {
      return {
        ok: false,
        code: "translation_project_not_found",
        message: `translation project ${claimedJob.projectId} was not found`,
      };
    }
    const modelGroups = await loadTranslationModelGroups({
      organizationId: project.organizationId,
      metadata: parsedInput.data.metadata,
      targetLocales: parsedInput.data.targetLocales,
    });
    const runs: Array<{ locales: string[]; execution: TranslationJobExecutionResult }> = [];
    for (const { model, locales } of modelGroups) {
      const execution = await this.translateOnModel({
        claimedJob,
        organizationId: project.organizationId,
        jobInput: parsedInput.data,
        context: contextResult,
        model,
        locales,
        isOnlyModel: modelGroups.length === 1,
      });
      runs.push({ locales, execution });
    }
    const execution = runs.length === 1 ? runs[0]!.execution : combineModelRuns(runs);
    // A finished job is charged when it completes. A failed one never gets there, and its step may
    // run again with new calls, so each run is charged here.
    if (!execution.ok && execution.spent) {
      await trackStringTranslationTokenUsage({
        organizationId: project.organizationId,
        source: "translation_job_failed",
        projectId: claimedJob.projectId,
        tokenUsage: execution.spent.tokenUsage,
        otherModelUsage: execution.spent.otherModelUsage,
      });
    }
    return execution;
  }

  /** Translates the string into the languages that share one model, in one call. */
  private async translateOnModel(input: {
    claimedJob: ClaimedTranslationJob;
    organizationId: string;
    jobInput: StringTranslationJobInput;
    context: Extract<Awaited<ReturnType<TranslationContextBuilder["build"]>>, { ok: true }>;
    model: TranslationModelChoice | null;
    locales: string[];
    isOnlyModel: boolean;
  }): Promise<TranslationJobExecutionResult> {
    const { claimedJob, jobInput, context, model, locales } = input;
    const organizationGenerator = await this.modelResolver.resolve(
      claimedJob.projectId,
      undefined,
      model,
    );
    if (!organizationGenerator.ok) {
      return {
        ok: false,
        code: organizationGenerator.code,
        message: organizationGenerator.message,
      };
    }

    await recordModelGenerationProvenance(
      claimedJob.id,
      organizationGenerator.engine === "machine_translation"
        ? machineTranslationProvenance(
            organizationGenerator.modelId,
            organizationGenerator.credentialSource,
          )
        : {
            model: generationModelFromGatewayId(
              organizationGenerator.modelId,
              organizationGenerator.credentialSource,
            ),
            ...context.use,
            customInstructions: Boolean(jobInput.context?.trim()),
          },
      input.isOnlyModel ? undefined : locales,
    );

    try {
      const request = context.context.toStringTranslationInput(
        organizationGenerator.project.name,
        organizationGenerator.project.translationContext,
      );
      const { translationKeyId } = jobInput;
      const storedKey = translationKeyId
        ? await loadStoredKey({ projectId: claimedJob.projectId, translationKeyId })
        : undefined;
      const result = await organizationGenerator.translateStringJob({
        ...request,
        ...(input.isOnlyModel ? {} : { jobInput: { ...request.jobInput, targetLocales: locales } }),
        ...(organizationGenerator.engine === "machine_translation" && storedKey
          ? { fileSettings: storedKey.fileSettings }
          : {}),
        origin: {
          flow: "string_job",
          key: storedKey?.key,
          organizationId: input.organizationId,
          projectId: claimedJob.projectId,
          jobId: claimedJob.id,
        },
      });
      return { ok: true, result };
    } catch (error) {
      if (error instanceof MachineTranslationStringError) {
        const { failures } = error;
        return {
          ok: false,
          code: "translation_execution_failed",
          message: error.message,
          failedLocales: failures.map((failure) => failure.locale),
          ...failureCauseDetails(translationFailureCounts(failures)),
          ...(failures.some(({ cause }) => ANSWER_CAUSES.has(cause)) ? { final: true } : {}),
        };
      }
      const cause = stringJobFailureCause(error, organizationGenerator.credentialSource);
      const failedLocales = [...new Set(locales)];
      return {
        ok: false,
        code: "translation_execution_failed",
        message: failureCauseMessage(cause) ?? TRANSLATION_FAILED_MESSAGE,
        failedLocales,
        cause,
        failureCounts: { [cause]: failedLocales.length },
        ...(error instanceof StringTranslationOutputError
          ? {
              spent: { tokenUsage: error.tokenUsage, otherModelUsage: error.otherModelUsage },
              // The engine already asked again as often as it may.
              ...(error.failures.some((failure) => ANSWER_CAUSES.has(failure.cause))
                ? { final: true as const }
                : {}),
            }
          : {}),
      };
    }
  }
}

/**
 * One result for a string whose languages used several models. It succeeds with the languages that
 * worked and names the others, or fails when no model translated anything.
 */
export function combineModelRuns(
  runs: ReadonlyArray<{ locales: string[]; execution: TranslationJobExecutionResult }>,
): TranslationJobExecutionResult {
  const combined = combineStringResults(
    runs.flatMap(({ execution }) => {
      if (execution.ok) return [execution.result];
      return execution.spent ? [{ translations: [], ...execution.spent }] : [];
    }),
    runs.flatMap(({ locales, execution }) => {
      if (execution.ok) return [];
      const cause = execution.cause ?? "locale_prepare_failed";
      return [...new Set(locales)].map((locale) => ({ locale, cause }));
    }),
  );
  if (combined.translations.length > 0) {
    return { ok: true, result: combined };
  }
  const failures = combined.failures ?? [];
  const failed = runs.flatMap(({ execution }) => (execution.ok ? [] : [execution]));
  return {
    ok: false,
    code: failed[0]?.code ?? "translation_execution_failed",
    message: failed[0]?.message ?? TRANSLATION_FAILED_MESSAGE,
    failedLocales: failures.map(({ locale }) => locale),
    ...failureCauseDetails(translationFailureCounts(failures)),
    ...(failed.some(({ final }) => final) ? { final: true } : {}),
    ...(combined.tokenUsage
      ? { spent: { tokenUsage: combined.tokenUsage, otherModelUsage: combined.otherModelUsage } }
      : {}),
  };
}

class TranslationJobCompletionService {
  constructor(private readonly repository = new TranslationJobRepository()) {}

  async complete(input: {
    jobId: string;
    projectId: string;
    workflowRunId: string;
    result: StringTranslationJobResult;
  }) {
    // Languages without a usable translation are recorded as a key job records its own.
    const {
      failures = [],
      laraCharacters,
      otherModelUsage: _otherModelUsage,
      ...outcome
    } = input.result;
    const didSucceed = await db.transaction(async (tx) => {
      const [updatedJob] = await updateJobs(tx, {
        set: {
          status: "succeeded",
          outcomePayload:
            failures.length > 0
              ? {
                  ...outcome,
                  failedLocales: failures.map((failure) => failure.locale),
                  ...failureCauseDetails(translationFailureCounts(failures)),
                }
              : outcome,
          lastError: null,
          completedAt: new Date(),
        },
        where: and(
          eq(schema.jobs.kind, "translation"),
          eq(schema.jobs.id, input.jobId),
          eq(schema.jobs.projectId, input.projectId),
          eq(schema.jobs.workflowRunId, input.workflowRunId),
        ),
        returning: { id: schema.jobs.id, organizationId: schema.jobs.organizationId },
      });

      if (!updatedJob) {
        return false;
      }

      await tx
        .update(schema.translationJobDetails)
        .set({ outcomeKind: "string_result" })
        .where(eq(schema.translationJobDetails.jobId, input.jobId));
      await billLaraUsage(tx, {
        organizationId: updatedJob.organizationId,
        workKey: `job:${input.jobId}:run:${input.workflowRunId}`,
        characters: laraCharacters,
        projectId: input.projectId,
        jobId: input.jobId,
      });

      return true;
    });

    if (!didSucceed) {
      throw new Error(
        `translation job ${input.jobId} is not owned by workflow run ${input.workflowRunId}`,
      );
    }

    const parsedInput = stringTranslationJobInputSchema.safeParse(
      (await this.repository.getStored(input.jobId, input.projectId))?.inputPayload,
    );

    if (parsedInput.success) {
      const [project] = await db
        .select({ organizationId: schema.projects.organizationId })
        .from(schema.projects)
        .where(eq(schema.projects.id, input.projectId))
        .limit(1);

      if (project?.organizationId) {
        try {
          await persistStringJobTranslations({
            organizationId: project.organizationId,
            projectId: input.projectId,
            jobId: input.jobId,
            sourceLocale: parsedInput.data.sourceLocale,
            translations: input.result.translations,
            translationKeyId: parsedInput.data.translationKeyId,
          });
        } catch (error) {
          console.warn("[translation-job] string translation persistence failed", {
            jobId: input.jobId,
            projectId: input.projectId,
            organizationId: project.organizationId,
            translationKeyId: parsedInput.data.translationKeyId,
            ...safeErrorLogFields(error),
          });
        }
        await recordStringJobReporting({
          organizationId: project.organizationId,
          projectId: input.projectId,
          jobId: input.jobId,
          sourceLocale: parsedInput.data.sourceLocale,
          sourceText: parsedInput.data.sourceText,
          segmentId: parsedInput.data.translationKeyId ?? "source",
          targetLocales: parsedInput.data.targetLocales,
          translations: input.result.translations,
        });
      }
    }
    await captureJobStatus({
      jobId: input.jobId,
      status: "succeeded",
    });

    const operationKey = `job:${input.jobId}:translation_jobs`;
    const tokenUsage =
      input.result.tokenUsage && input.result.tokenUsage.totalTokens > 0
        ? input.result.tokenUsage
        : null;
    const [projectForUsage] = await db
      .select({ organizationId: schema.projects.organizationId })
      .from(schema.projects)
      .where(eq(schema.projects.id, input.projectId))
      .limit(1);
    const organizationId = projectForUsage?.organizationId;
    if (!organizationId) {
      throw new Error(`translation job ${input.jobId} has no organization for usage tracking`);
    }

    const trackUsageResult = await completeAndTrackBillableUsage({
      organizationId,
      operationKey,
      autumnEventName: "translation_job.completed",
      unit: "job",
      meter: { lineItemId: "ai.translate.tokens" },
      tokenUsage: tokenUsage ?? null,
      aiCreditModelId: tokenUsage?.modelId,
      aiCreditCredentialSource: tokenUsage?.credentialSource,
      otherModelUsage: input.result.otherModelUsage,
      jobId: input.jobId,
      aiCreditSource: "translation_job_complete",
    });
    if (isErr(trackUsageResult)) {
      console.error("[translation-job] Autumn usage tracking failed after job succeeded", {
        jobId: input.jobId,
        operationKey,
        error: formatUsageControlError(trackUsageResult.error),
      });
    }

    const succeededJob = await this.repository.getStored(input.jobId, input.projectId);
    if (!succeededJob) {
      throw new Error(`translation job ${input.jobId} was not found in project ${input.projectId}`);
    }

    return succeededJob;
  }

  async fail(input: {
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
  }) {
    const settled = await db.transaction(async (tx) => {
      // A run that retried the unfinished languages of a succeeded job does not fail it: the job is
      // succeeded again with the files it had. Matches Fail in
      // internal/filetranslation/joblifecycle/fail.go.
      const before = await loadResultBeforeRetry(tx, input.jobId);
      const finished = before?.unfinishedLocales.length === 0;
      const failedLocales = before?.unfinishedLocales ?? input.failedLocales ?? [];
      const status = before ? ("succeeded" as const) : ("failed" as const);
      const [updatedJob] = await updateJobs(tx, {
        set: {
          status,
          outcomePayload: finished
            ? partialResultFiles(before)
            : {
                ...(before ? partialResultFiles(before) : {}),
                code: input.code,
                message: input.message,
                ...(failedLocales.length > 0 ? { failedLocales } : {}),
                ...(input.followUpJobId ? { followUpJobId: input.followUpJobId } : {}),
                ...(input.cause ? { cause: input.cause } : {}),
                ...(input.failureCounts ? { failureCounts: input.failureCounts } : {}),
                ...(input.stage ? { stage: input.stage } : {}),
              },
          lastError: before ? null : input.message,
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
        return null;
      }

      await tx
        .update(schema.translationJobDetails)
        .set({ outcomeKind: before ? "file_result" : "error" })
        .where(eq(schema.translationJobDetails.jobId, input.jobId));

      return status;
    });

    if (!settled) {
      throw new Error(
        `translation job ${input.jobId} is not owned by workflow run ${input.workflowRunId}`,
      );
    }
    // A job that stopped holds its unfinished strings no more, so Reports recounts its days.
    await captureJobStatus({
      jobId: input.jobId,
      status: settled,
    });

    serverAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.translationJobFailed, {
      status: "failed",
      source: "translation_job",
    });

    const failedJob = await this.repository.getStored(input.jobId, input.projectId);
    if (!failedJob) {
      throw new Error(`translation job ${input.jobId} was not found in project ${input.projectId}`);
    }

    return failedJob;
  }
}

export class TranslationJobService {
  private readonly repository = new TranslationJobRepository();
  private readonly executor = new TranslationJobExecutor();
  private readonly completion = new TranslationJobCompletionService();

  claim(input: { event: TranslationJobEventData; runId: string }) {
    return this.repository.claim(input);
  }

  execute(
    claimedJob: ClaimedTranslationJob,
    translateStringJobOverride?: StringTranslationGenerator,
  ) {
    return this.executor.execute(claimedJob, translateStringJobOverride);
  }

  complete(input: {
    jobId: string;
    projectId: string;
    workflowRunId: string;
    result: StringTranslationJobResult;
  }) {
    return this.completion.complete(input);
  }

  fail(input: {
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
  }) {
    return this.completion.fail(input);
  }
}

const defaultJobService = new TranslationJobService();

export async function claimTranslationJob(input: {
  event: TranslationJobEventData;
  runId: string;
}) {
  return defaultJobService.claim(input);
}

export async function executeClaimedTranslationJob(
  claimedJob: ClaimedTranslationJob,
  translateStringJobOverride?: StringTranslationGenerator,
) {
  return defaultJobService.execute(claimedJob, translateStringJobOverride);
}

export async function completeTranslationJob(input: {
  jobId: string;
  projectId: string;
  workflowRunId: string;
  result: StringTranslationJobResult;
}) {
  return defaultJobService.complete(input);
}

export async function failTranslationJob(input: {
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
}) {
  return defaultJobService.fail(input);
}
