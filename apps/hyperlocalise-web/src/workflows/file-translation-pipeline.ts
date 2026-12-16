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
import { createWebhook, sleep } from "workflow";

import type { JobEventInput } from "@/lib/job-events/job-events-contract";
import type { PretranslationPolicy } from "@/lib/projects/pretranslation-policy";
import type { SandboxTranslationContext } from "@/lib/translation/domain";
import {
  FILE_TRANSLATION_PIPELINE_CHECK_INTERVAL,
  FILE_TRANSLATION_PIPELINE_ROUNDS,
  FILE_TRANSLATION_PIPELINE_STALL_LIMIT_MS,
} from "@/lib/translation/file-translation-pipeline/file-translation-pipeline-plan";
import type { PipelineCursor } from "@/lib/translation/file-translation-pipeline/file-translation-pipeline-store";

import {
  failStalledPipelineRoundStep,
  matchPipelineMemoryChunkStep,
  persistPipelineLocaleBatchStep,
  pipelineRoundStatusStep,
  pipelineSummaryStep,
  planPipelineMemoryStep,
  planPipelineRoundStep,
  preparePipelineLocaleStep,
  reviewPipelineBatchStep,
  sendPipelineWindowStep,
  setPipelineRunStateStep,
} from "./steps/file-translation-pipeline";

export type FileTranslationPipelineInput = {
  jobId: string;
  workflowRunId: string;
  organizationId: string;
  projectId: string;
  sourceLocale: string;
  targetLocales: string[];
  repositorySourcePath: string | null;
  sourceFileHash: string;
  ignoreTranslationMemory: boolean;
  pretranslation: PretranslationPolicy;
  context: SandboxTranslationContext;
  instructions: string | null;
  placeholderPatterns: string[];
  preparationConcurrency: number;
  recordEvents: (events: JobEventInput[]) => Promise<void>;
};

export type FileTranslationPipelineResult =
  | { status: "cancelled" }
  | {
      status: "translated";
      /** Languages with strings the model never answered acceptably; they get a follow-up job. */
      failedLocales: string[];
      projectAcceptedCount: number;
      projectMatchedKeyCount: number;
      tokenUsage: { inputTokens: number; outputTokens: number; totalTokens: number };
    };

/**
 * Translates a key-value file through the queued chunk pipeline and saves the results. The
 * caller renders each language's file from Postgres afterwards with `hl run`, every string
 * already filled. Runs inside the file translation workflow: every call here is a step or a
 * wait, and none passes the file's strings.
 */
export async function runFileTranslationPipeline(
  input: FileTranslationPipelineInput,
): Promise<FileTranslationPipelineResult> {
  const started = Date.now();
  const glossaryTerms = input.context.glossaryTerms ?? [];

  // Prepare each language against the memory and the project, a few at a time.
  const feedbackByLocale: Record<string, string[]> = {};
  const reusedEvents: JobEventInput[] = [];
  for (
    let offset = 0;
    offset < input.targetLocales.length;
    offset += input.preparationConcurrency
  ) {
    await Promise.all(
      input.targetLocales
        .slice(offset, offset + input.preparationConcurrency)
        .map(async (targetLocale) => {
          let matchedChunks: number | undefined;
          if (!input.ignoreTranslationMemory) {
            const memoryPlan = await planPipelineMemoryStep({
              jobId: input.jobId,
              projectId: input.projectId,
              sourceLocale: input.sourceLocale,
              targetLocale,
            });
            if (memoryPlan.chunks > 1) {
              for (let chunk = 0; chunk < memoryPlan.chunks; chunk += 1) {
                await matchPipelineMemoryChunkStep({
                  jobId: input.jobId,
                  projectId: input.projectId,
                  sourceLocale: input.sourceLocale,
                  targetLocale,
                  chunk,
                  chunkCount: memoryPlan.chunks,
                });
              }
              matchedChunks = memoryPlan.chunks;
            }
          }
          const prepared = await preparePipelineLocaleStep({
            organizationId: input.organizationId,
            projectId: input.projectId,
            jobId: input.jobId,
            workflowRunId: input.workflowRunId,
            sourceLocale: input.sourceLocale,
            targetLocale,
            repositorySourcePath: input.repositorySourcePath,
            ignoreTranslationMemory: input.ignoreTranslationMemory,
            pretranslation: input.pretranslation,
            matchedChunks,
            glossaryTerms,
            placeholderPatterns: input.placeholderPatterns,
          });
          if (prepared.feedback.length > 0) feedbackByLocale[targetLocale] = prepared.feedback;
          if (prepared.reusedCount > 0) {
            reusedEvents.push({
              type: "translations_reused",
              locale: targetLocale,
              payload: {
                reusedCount: prepared.reusedCount,
                totalCount: prepared.reusedCount + prepared.pendingCount + prepared.heldCount,
              },
            });
          }
        }),
    );
  }
  await input.recordEvents(reusedEvents);

  // Rounds of model answers. Each round's answers are checked; those sent back are asked again.
  for (let round = 1; round <= FILE_TRANSLATION_PIPELINE_ROUNDS; round += 1) {
    const planned = await planPipelineRoundStep({
      jobId: input.jobId,
      workflowRunId: input.workflowRunId,
      round,
      context: input.context,
      instructions: input.instructions,
      placeholderPatterns: input.placeholderPatterns,
      feedbackByLocale,
    });
    if (planned.chunkCount === 0) break;

    const settled = await waitForPipelineRound({
      jobId: input.jobId,
      workflowRunId: input.workflowRunId,
      round,
    });
    if (settled === "cancelled") {
      await setPipelineRunStateStep({ jobId: input.jobId, status: "cancelled", resumeUrl: null });
      return { status: "cancelled" };
    }

    await setPipelineRunStateStep({ jobId: input.jobId, status: "reviewing", resumeUrl: null });
    const finalRound = round === FILE_TRANSLATION_PIPELINE_ROUNDS;
    for (const locale of Object.keys(feedbackByLocale)) delete feedbackByLocale[locale];
    let retryCount = 0;
    let cursor: PipelineCursor = null;
    do {
      const reviewed = await reviewPipelineBatchStep({
        jobId: input.jobId,
        round,
        finalRound,
        after: cursor,
        glossaryTerms,
        placeholderPatterns: input.placeholderPatterns,
        strictTerminology: input.pretranslation.strictTerminology,
      });
      retryCount += reviewed.retryCount;
      for (const [locale, lines] of Object.entries(reviewed.feedbackByLocale)) {
        feedbackByLocale[locale] = [...(feedbackByLocale[locale] ?? []), ...lines].slice(0, 20);
      }
      cursor = reviewed.next;
    } while (cursor);
    if (retryCount === 0) break;
    for (const locale of Object.keys(feedbackByLocale)) {
      await input.recordEvents([{ type: "locale_retrying", locale, payload: {} }]);
    }
  }

  // Save every language's finished strings, a batch at a time.
  await setPipelineRunStateStep({ jobId: input.jobId, status: "finalizing" });
  let projectAcceptedCount = 0;
  let projectMatchedKeyCount = 0;
  for (const locale of input.targetLocales) {
    let afterOrdinal: number | null = -1;
    while (afterOrdinal !== null) {
      const persisted = await persistPipelineLocaleBatchStep({
        organizationId: input.organizationId,
        projectId: input.projectId,
        jobId: input.jobId,
        locale,
        sourceLocale: input.sourceLocale,
        sourcePath: input.repositorySourcePath,
        sourceFileHash: input.sourceFileHash,
        afterOrdinal,
      });
      if (input.repositorySourcePath) {
        projectAcceptedCount += persisted.savedCount;
        projectMatchedKeyCount += persisted.matchedKeyCount;
      }
      afterOrdinal = persisted.next;
    }
  }

  const summary = await pipelineSummaryStep(input.jobId);
  const failedLocales = summary.locales
    .filter((locale) => locale.failed > 0)
    .map((locale) => locale.locale);
  console.info("file_translation.run.finalized", {
    jobId: input.jobId,
    workflowRunId: input.workflowRunId,
    path: "pipeline",
    localeCount: input.targetLocales.length,
    failedLocaleCount: failedLocales.length,
    stringCount: summary.locales[0]?.total ?? 0,
    reusedCount: summary.locales.reduce((sum, locale) => sum + locale.reused, 0),
    translatedCount: summary.locales.reduce((sum, locale) => sum + locale.translated, 0),
    reviewCount: summary.locales.reduce((sum, locale) => sum + locale.review, 0),
    failedCount: summary.locales.reduce((sum, locale) => sum + locale.failed, 0),
    chunkCount: summary.usage.chunkCount,
    failedChunkCount: summary.usage.failedChunks,
    inputTokens: summary.usage.inputTokens,
    outputTokens: summary.usage.outputTokens,
    durationMs: Date.now() - started,
  });
  return {
    status: "translated",
    failedLocales,
    projectAcceptedCount,
    projectMatchedKeyCount,
    tokenUsage: {
      inputTokens: summary.usage.inputTokens,
      outputTokens: summary.usage.outputTokens,
      totalTokens: summary.usage.inputTokens + summary.usage.outputTokens,
    },
  };
}

/**
 * Waits for a round's chunks to settle without holding a function open: the Lambda calls the
 * webhook when the last chunk settles, and the workflow also wakes every couple of minutes to
 * refill the window, send chunks whose message looks lost and notice a cancelled job.
 */
async function waitForPipelineRound(input: {
  jobId: string;
  workflowRunId: string;
  round: number;
}): Promise<"settled" | "cancelled"> {
  const webhook = createWebhook();
  try {
    await setPipelineRunStateStep({ jobId: input.jobId, resumeUrl: webhook.url });
    const calls = webhook[Symbol.asyncIterator]();
    let pendingCall = calls.next();
    for (;;) {
      await sendPipelineWindowStep({ jobId: input.jobId, workflowRunId: input.workflowRunId });
      const status = await pipelineRoundStatusStep(input.jobId);
      if (
        !status ||
        status.workflowRunId !== input.workflowRunId ||
        (status.jobStatus !== null && status.jobStatus !== "running")
      ) {
        return "cancelled";
      }
      if (status.chunksSettled >= status.chunksTotal) return "settled";
      if (status.msSinceProgress > FILE_TRANSLATION_PIPELINE_STALL_LIMIT_MS) {
        await failStalledPipelineRoundStep({
          jobId: input.jobId,
          workflowRunId: input.workflowRunId,
          round: input.round,
          chunksSettled: status.chunksSettled,
          chunksTotal: status.chunksTotal,
        });
        return "settled";
      }
      const woke = await Promise.race([
        pendingCall.then(() => "called" as const),
        sleep(FILE_TRANSLATION_PIPELINE_CHECK_INTERVAL).then(() => "checked" as const),
      ]);
      if (woke === "called") pendingCall = calls.next();
    }
  } finally {
    webhook.dispose();
  }
}
