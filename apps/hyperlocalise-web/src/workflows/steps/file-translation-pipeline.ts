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

import type { CliImportSettings } from "@/lib/projects/files/import-settings-cli";
import type { PretranslationPolicy } from "@/lib/projects/pretranslation-policy";
import type { SandboxTranslationContext } from "@/lib/translation/domain";
import type { PipelineCursor } from "@/lib/translation/file-translation-pipeline/file-translation-pipeline-store";
import type { TranslationModelChoice } from "@/lib/translation/translation-model-choice";

/**
 * Steps of the queued file translation pipeline. Each takes and returns IDs and counts: the
 * strings and answers stay in Postgres, so the workflow's history stays small however large the
 * file is.
 */

const MEMORY_MATCH_MAX_RETRIES = 2;

/**
 * The gateway model the pipeline translates with, or null when this job keeps the sandbox: the
 * pipeline is off, the workspace brings its own key, or no gateway key is set.
 */
export async function fileTranslationPipelineModelStep(input: {
  organizationId: string;
  model: TranslationModelChoice | null;
}): Promise<string | null> {
  "use step";
  const { fileTranslationPipelineQueueUrl } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-queue");
  if (!fileTranslationPipelineQueueUrl()) return null;
  const { loadSandboxByokCredential } = await import("@/lib/translation/sandbox-byok");
  const { resolveSandboxLlmProfile } = await import("@/lib/translation/sandbox-llm");
  const { env } = await import("@/lib/env");
  const byok = await loadSandboxByokCredential(input.organizationId, input.model);
  if (byok) return null;
  const profile = resolveSandboxLlmProfile(env, null);
  return profile.provider === "ai_gateway" ? profile.model : null;
}

/** Reads the file's strings in the sandbox and starts the job's pipeline with them. */
export async function startFileTranslationPipelineStep(input: {
  jobId: string;
  organizationId: string;
  workflowRunId: string;
  sandboxId: string;
  inputFilename: string;
  sourceLocale: string;
  targetLocales: string[];
  model: string;
  sourceExtension: string;
  importSettings: CliImportSettings | null;
  entriesOptions?: { sourcePath?: string; sourceLocale?: string; locale?: string };
}): Promise<{ stringCount: number }> {
  "use step";
  const started = Date.now();
  const { extractSandboxEntries, writeFileToSandbox } = await import("@/lib/translation/sandbox");
  const { IMPORT_SETTINGS_SANDBOX_FILENAME } =
    await import("@/lib/projects/files/import-settings-cli");
  const { hlEntriesPayloadToStringMap } = await import("@/lib/projects/files/hl-entries");
  const { createPipelineRun } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-store");

  if (input.importSettings) {
    await writeFileToSandbox(
      input.sandboxId,
      IMPORT_SETTINGS_SANDBOX_FILENAME,
      Buffer.from(JSON.stringify(input.importSettings), "utf8"),
    );
  }
  const result = await extractSandboxEntries(input.sandboxId, input.inputFilename, {
    ...input.entriesOptions,
    ...(input.importSettings ? { importSettingsPath: IMPORT_SETTINGS_SANDBOX_FILENAME } : {}),
  });
  if (!result.ok) {
    throw new Error(`failed to extract entries: exitCode=${result.exitCode}`);
  }
  const entries = hlEntriesPayloadToStringMap(result.entries);
  const { stringCount } = await createPipelineRun({
    jobId: input.jobId,
    organizationId: input.organizationId,
    workflowRunId: input.workflowRunId,
    model: input.model,
    sourceLocale: input.sourceLocale,
    sourceExtension: input.sourceExtension,
    targetLocales: input.targetLocales,
    entries,
  });
  console.info("file_translation.parse.completed", {
    jobId: input.jobId,
    workflowRunId: input.workflowRunId,
    stringCount,
    entryCount: Object.keys(entries).length,
    localeCount: input.targetLocales.length,
    durationMs: Date.now() - started,
  });
  return { stringCount };
}

/** How many parts a language's memory matching runs in. */
export async function planPipelineMemoryStep(input: {
  jobId: string;
  projectId: string;
  sourceLocale: string;
  targetLocale: string;
}): Promise<{ chunks: number }> {
  "use step";
  const { planFileLocaleMemory } = await import("@/lib/translation/file-locale-memory");
  const { loadPipelineSourceEntries } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-store");
  const entries = await loadPipelineSourceEntries(input.jobId);
  return planFileLocaleMemory({
    projectId: input.projectId,
    sourceLocale: input.sourceLocale,
    targetLocale: input.targetLocale,
    textCount: new Set(Object.values(entries)).size,
  });
}

/** Matches one part of a language's strings against the memory, reading them from Postgres. */
export async function matchPipelineMemoryChunkStep(input: {
  jobId: string;
  projectId: string;
  sourceLocale: string;
  targetLocale: string;
  chunk: number;
  chunkCount: number;
}): Promise<void> {
  "use step";
  const { matchFileLocaleMemoryChunk } = await import("@/lib/translation/file-locale-memory");
  const { fileLocaleMemoryChunks } = await import("@/lib/translation/file-locale-memory-chunks");
  const { loadPipelineSourceEntries } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-store");
  const entries = await loadPipelineSourceEntries(input.jobId);
  const texts = fileLocaleMemoryChunks(entries, input.chunkCount)[input.chunk] ?? [];
  const { attempt } = getStepMetadata();
  await matchFileLocaleMemoryChunk({
    ...input,
    texts,
    retryMatchFailures: attempt <= MEMORY_MATCH_MAX_RETRIES,
  });
}
matchPipelineMemoryChunkStep.maxRetries = MEMORY_MATCH_MAX_RETRIES;

/**
 * Prepares one language: fills strings from the memory and the project's saved translations,
 * checks what was filled like a model answer, and writes every string's starting state.
 */
export async function preparePipelineLocaleStep(input: {
  organizationId: string;
  projectId: string;
  jobId: string;
  workflowRunId: string;
  sourceLocale: string;
  targetLocale: string;
  repositorySourcePath: string | null;
  ignoreTranslationMemory: boolean;
  pretranslation: PretranslationPolicy;
  matchedChunks?: number;
  glossaryTerms: NonNullable<SandboxTranslationContext["glossaryTerms"]>;
  placeholderPatterns: string[];
}): Promise<{ reusedCount: number; pendingCount: number; heldCount: number; feedback: string[] }> {
  "use step";
  const started = Date.now();
  const { prepareFileLocaleMemory } = await import("@/lib/translation/file-locale-memory");
  const { loadProjectTranslationsAsPrefilledEntries } =
    await import("@/lib/projects/translations/project-translation-service");
  const { planFilePretranslation } =
    await import("@/lib/projects/translations/plan-file-pretranslation");
  const { partitionPrefillsByCustomPlaceholders } =
    await import("@/lib/translation/custom-placeholder-protection");
  const { loadPipelineSourceEntries, writePipelineLocaleSegments } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-store");
  const { checkPipelineAnswer } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-review");
  const { capFeedback } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-plan");

  const entries = await loadPipelineSourceEntries(input.jobId);
  const translatableKeys = Object.keys(entries);
  const { attempt } = getStepMetadata();
  const tmReuse = await prepareFileLocaleMemory({
    organizationId: input.organizationId,
    projectId: input.projectId,
    jobId: input.jobId,
    sourceLocale: input.sourceLocale,
    targetLocale: input.targetLocale,
    sourceEntries: entries,
    reuseMemory: !input.ignoreTranslationMemory,
    memoryThreshold: input.pretranslation.memoryThreshold,
    matchedChunks: input.matchedChunks,
    retryMatchFailures: attempt <= MEMORY_MATCH_MAX_RETRIES,
  });
  const tmPrefilled = input.ignoreTranslationMemory
    ? {}
    : partitionPrefillsByCustomPlaceholders({
        sourceEntries: entries,
        prefills: tmReuse.prefilled,
        patterns: input.placeholderPatterns,
      }).kept;

  let projectPrefilled: Record<string, string> = {};
  let retryKeys: string[] = [];
  let projectApprovedKeys = new Set<string>();
  if (input.repositorySourcePath) {
    const projectPrefill = await loadProjectTranslationsAsPrefilledEntries({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: input.repositorySourcePath,
      targetLocale: input.targetLocale,
      jobId: input.jobId,
    });
    projectPrefilled = projectPrefill.prefilled;
    retryKeys = projectPrefill.retryKeys;
    projectApprovedKeys = new Set(projectPrefill.approvedKeys ?? []);
  }

  const plan = planFilePretranslation({
    policy: input.pretranslation,
    sourceEntries: entries,
    translatableKeys,
    copySourcePrefilled: {},
    tmPrefilled,
    tmScores: input.ignoreTranslationMemory ? {} : tmReuse.scoresByKey,
    projectPrefilled,
    retryKeys,
  });
  const held = new Set(plan.heldKeys);
  const memoryKeys = new Set(plan.memoryKeys);
  const projectKeys = new Set(plan.projectKeys);
  const approvedKeys = new Set(plan.approvedKeys);
  const lockKeys = new Set(plan.lockKeys);
  const feedback: string[] = [];
  let reusedCount = 0;
  let pendingCount = 0;

  const rows = translatableKeys.map((key) => {
    const sourceText = entries[key]!;
    if (held.has(key)) {
      return { key, status: "held" as const, origin: "source" as const, text: sourceText };
    }
    const text = plan.prefilled[key];
    if (text === undefined) {
      pendingCount += 1;
      return { key, status: "pending" as const };
    }
    const approvedText = projectApprovedKeys.has(key) ? projectPrefilled[key] : undefined;
    const checked = checkPipelineAnswer({
      locale: input.targetLocale,
      sourceText,
      translatedText: text,
      glossaryRetried: false,
      approvedText,
      glossaryTerms: input.glossaryTerms,
      placeholderPatterns: input.placeholderPatterns,
      strictTerminology: input.pretranslation.strictTerminology,
    });
    const origin = memoryKeys.has(key) ? "memory" : projectKeys.has(key) ? "project" : "copy";
    if (checked.outcome === "retry") {
      // The model translates it instead, told what the reused text got wrong.
      feedback.push(...checked.feedback);
      pendingCount += 1;
      return { key, status: "pending" as const, glossaryRetried: checked.glossaryFailed };
    }
    if (checked.outcome === "hold") {
      return { key, status: "held" as const, origin: "source" as const, text: sourceText };
    }
    reusedCount += 1;
    const review = checked.outcome === "review";
    return {
      key,
      status: review ? ("review" as const) : ("prefilled" as const),
      origin: origin as "memory" | "project" | "copy",
      text,
      tmScore: tmReuse.scoresByKey[key] ?? null,
      approved: !review && approvedKeys.has(key),
      locked: !review && lockKeys.has(key),
      projectApproved: projectApprovedKeys.has(key),
      glossaryRetried: checked.glossaryFailed,
    };
  });

  await writePipelineLocaleSegments({
    jobId: input.jobId,
    locale: input.targetLocale,
    rows,
    reusedCount,
  });
  console.info("file_translation.prepare.completed", {
    jobId: input.jobId,
    workflowRunId: input.workflowRunId,
    locale: input.targetLocale,
    stringCount: translatableKeys.length,
    memoryReusedCount: memoryKeys.size,
    projectReusedCount: projectKeys.size,
    reusedCount,
    pendingCount,
    heldCount: held.size,
    durationMs: Date.now() - started,
  });
  return { reusedCount, pendingCount, heldCount: held.size, feedback: capFeedback(feedback) };
}
preparePipelineLocaleStep.maxRetries = MEMORY_MATCH_MAX_RETRIES;

/** Splits a round's pending strings into chunks and stores each chunk's prompt. */
export async function planPipelineRoundStep(input: {
  jobId: string;
  workflowRunId: string;
  round: number;
  context: SandboxTranslationContext;
  instructions: string | null;
  placeholderPatterns: string[];
  feedbackByLocale: Record<string, string[]>;
}): Promise<{ chunkCount: number; pendingCount: number }> {
  "use step";
  const { translationPromptPolicy } = await import("@/lib/translation/generation");
  const { customPlaceholderInstructions, joinInstructions } =
    await import("@/lib/translation/custom-placeholder-protection");
  const { FILE_TRANSLATION_PIPELINE_WINDOW, fileTranslationChunkContext } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-plan");
  const { planPipelineRound } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-store");
  const planned = await planPipelineRound({
    jobId: input.jobId,
    round: input.round,
    window: FILE_TRANSLATION_PIPELINE_WINDOW,
    buildPrompt: (locale, sourceTexts) =>
      translationPromptPolicy.buildSandboxConfigPrompt(
        fileTranslationChunkContext(input.context, locale, sourceTexts),
        joinInstructions(
          input.instructions,
          customPlaceholderInstructions(sourceTexts, input.placeholderPatterns),
          input.feedbackByLocale[locale]?.join("\n"),
        ),
      ),
  });
  console.info("file_translation.round.planned", {
    jobId: input.jobId,
    workflowRunId: input.workflowRunId,
    round: input.round,
    chunkCount: planned.chunkCount,
    pendingCount: planned.pendingCount,
  });
  return planned;
}

/** Sends queued chunks up to the window, and again any whose message looks lost. */
export async function sendPipelineWindowStep(input: {
  jobId: string;
  workflowRunId: string;
}): Promise<{ sentCount: number; resentCount: number }> {
  "use step";
  const { claimPipelineWindow } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-store");
  const { sendFileTranslationChunks } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-queue");
  const { FILE_TRANSLATION_PIPELINE_RESEND_AFTER_MS } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-plan");
  const claimed = await claimPipelineWindow({
    jobId: input.jobId,
    resendAfterMs: FILE_TRANSLATION_PIPELINE_RESEND_AFTER_MS,
  });
  await sendFileTranslationChunks({
    jobId: input.jobId,
    workflowRunId: input.workflowRunId,
    chunkIds: claimed.chunkIds,
  });
  if (claimed.resentCount > 0) {
    console.warn("file_translation.chunk.resent", {
      jobId: input.jobId,
      workflowRunId: input.workflowRunId,
      resentCount: claimed.resentCount,
    });
  }
  return { sentCount: claimed.chunkIds.length, resentCount: claimed.resentCount };
}

export async function pipelineRoundStatusStep(jobId: string) {
  "use step";
  const { pipelineRoundStatus } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-store");
  return pipelineRoundStatus(jobId);
}

export async function failStalledPipelineRoundStep(input: {
  jobId: string;
  workflowRunId: string;
  round: number;
  chunksSettled: number;
  chunksTotal: number;
}) {
  "use step";
  const { failStalledPipelineRound } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-store");
  const result = await failStalledPipelineRound(input.jobId);
  console.error("file_translation.run.stalled", {
    jobId: input.jobId,
    workflowRunId: input.workflowRunId,
    round: input.round,
    chunksSettled: input.chunksSettled,
    chunksTotal: input.chunksTotal,
    failedChunks: result.failedChunks,
  });
  return result;
}

export async function setPipelineRunStateStep(input: {
  jobId: string;
  status?: "translating" | "reviewing" | "finalizing" | "done" | "failed" | "cancelled";
  resumeUrl?: string | null;
}) {
  "use step";
  const { setPipelineRunState } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-store");
  await setPipelineRunState(input);
}

/**
 * Checks one batch of the round's answers against the glossary and the file's placeholders.
 * Answers sent back are translated again in the next round, or fail after the last.
 */
export async function reviewPipelineBatchStep(input: {
  jobId: string;
  round: number;
  finalRound: boolean;
  after: PipelineCursor;
  glossaryTerms: NonNullable<SandboxTranslationContext["glossaryTerms"]>;
  placeholderPatterns: string[];
  strictTerminology: boolean;
}): Promise<{
  next: PipelineCursor;
  checkedCount: number;
  retryCount: number;
  feedbackByLocale: Record<string, string[]>;
}> {
  "use step";
  const { loadPipelineAnswerBatch, applyPipelineOutcomes } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-store");
  const { reviewPipelineAnswers } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-review");
  const rows = await loadPipelineAnswerBatch({ jobId: input.jobId, after: input.after });
  const reviewed = reviewPipelineAnswers({
    rows,
    finalRound: input.finalRound,
    glossaryTerms: input.glossaryTerms,
    placeholderPatterns: input.placeholderPatterns,
    strictTerminology: input.strictTerminology,
  });
  await applyPipelineOutcomes({ jobId: input.jobId, outcomes: reviewed.outcomes });
  const last = rows.at(-1);
  return {
    next: last && rows.length > 0 ? { locale: last.locale, key: last.key } : null,
    checkedCount: rows.length,
    retryCount: reviewed.retryCount,
    feedbackByLocale: reviewed.feedbackByLocale,
  };
}

/**
 * Saves one batch of a language's finished strings to the project, the memory and Reports, in
 * file order after the given ordinal.
 */
export async function persistPipelineLocaleBatchStep(input: {
  organizationId: string;
  projectId: string;
  jobId: string;
  locale: string;
  sourceLocale: string;
  sourcePath: string | null;
  sourceFileHash: string;
  afterOrdinal: number;
}): Promise<{ next: number | null; savedCount: number; matchedKeyCount: number }> {
  "use step";
  const { loadPipelinePersistBatch } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-store");
  const rows = await loadPipelinePersistBatch({
    jobId: input.jobId,
    locale: input.locale,
    afterOrdinal: input.afterOrdinal,
  });
  if (rows.length === 0) return { next: null, savedCount: 0, matchedKeyCount: 0 };

  const sourceEntries = Object.fromEntries(rows.map((row) => [row.key, row.sourceText]));
  const targetEntries = Object.fromEntries(rows.map((row) => [row.key, row.text]));
  const memoryKeys = rows.filter((row) => row.origin === "memory").map((row) => row.key);
  let matchedKeyCount = 0;
  if (input.sourcePath) {
    const { persistFileJobTranslations } =
      await import("@/lib/projects/translations/project-translation-service");
    const { persistFileTranslationMemoryEntries } = await import("@/lib/translation/file-memory");
    const persisted = await persistFileJobTranslations({
      organizationId: input.organizationId,
      projectId: input.projectId,
      jobId: input.jobId,
      sourcePath: input.sourcePath,
      sourceLocale: input.sourceLocale,
      targetLocale: input.locale,
      sourceEntries,
      targetEntries,
      approvedKeys: rows.filter((row) => row.approved).map((row) => row.key),
      lockKeys: rows.filter((row) => row.locked).map((row) => row.key),
      memoryKeys,
    });
    matchedKeyCount = persisted?.matchedKeyCount ?? 0;
    // Answers saved for review still break a glossary term, so they stay out of the memory.
    const memoryRows = rows.filter((row) => row.status !== "review");
    if ((!persisted || persisted.matchedKeyCount > 0) && memoryRows.length > 0) {
      await persistFileTranslationMemoryEntries({
        projectId: input.projectId,
        jobId: input.jobId,
        sourceLocale: input.sourceLocale,
        targetLocale: input.locale,
        sourcePath: input.sourcePath,
        sourceFileHash: input.sourceFileHash,
        sourceEntries: Object.fromEntries(memoryRows.map((row) => [row.key, row.sourceText])),
        targetEntries: Object.fromEntries(memoryRows.map((row) => [row.key, row.text])),
      });
    }
  }

  // The project's saved translations were counted in Reports when they were saved.
  const captured = rows.filter((row) => row.origin !== "project" && row.text.trim());
  if (captured.length > 0) {
    const { captureCompletions } = await import("@/lib/reporting/capture");
    const memoryKeySet = new Set(memoryKeys);
    await captureCompletions({
      organizationId: input.organizationId,
      jobId: input.jobId,
      targetLocale: input.locale,
      provenance: "automated",
      source: "ai",
      sources: Object.fromEntries(
        captured.filter((row) => memoryKeySet.has(row.key)).map((row) => [row.key, "memory"]),
      ),
      sourceEntries: Object.fromEntries(captured.map((row) => [row.key, row.sourceText])),
    });
  }
  return { next: rows.at(-1)!.ordinal, savedCount: rows.length, matchedKeyCount };
}

/** Per-language results and token use, for the job's events, outcome and logs. */
export async function pipelineSummaryStep(jobId: string) {
  "use step";
  const { pipelineLocaleSummaries, pipelineTokenUsage } =
    await import("@/lib/translation/file-translation-pipeline/file-translation-pipeline-store");
  const [locales, usage] = await Promise.all([
    pipelineLocaleSummaries(jobId),
    pipelineTokenUsage(jobId),
  ]);
  return { locales, usage };
}
