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
import { getWorkflowMetadata } from "workflow";

import {
  failureCauseDetails,
  failureCauseMessage,
  sumFailureCounts,
} from "@/lib/job-events/failure-cause";
import type { JobEventInput, JobFailureCause } from "@/lib/job-events/job-events-contract";
import type { PretranslationPolicy } from "@/lib/projects/pretranslation-policy";
import type {
  KeyMemoryFuzzyMatches,
  KeyTranslationJobPlan,
} from "@/lib/translation/key-translation-job";
import { EXACT_MEMORY_MATCH_SCORE } from "@/lib/translation/memory-match-score";
import {
  INVALID_TRANSLATION_MODEL_MESSAGE,
  translationModelGroupsSource,
  type TranslationModelChoice,
} from "@/lib/translation/translation-model-choice";
import {
  itemsForLocales,
  keyTranslationBatches,
  mergeKeyTranslationBatchResults,
  type KeyTranslationBatch,
  type KeyTranslationBatchResult,
  type KeyTranslationJobOutcome,
  type KeyTranslationTokenUsage,
} from "@/lib/translation/key-translation-job-results";
import type { TranslationJobEventData } from "@/lib/workflow/types";

import {
  claimTranslationJobStep,
  ensureAiFeaturesAllowedStep,
  failTranslationJobStep,
  recordJobEventsStep,
  releaseLaraCreditStep,
  type HoldLaraCreditStepResult,
} from "./steps/translation-job";

async function planKeyTranslationJobStep(input: { jobId: string; projectId: string }) {
  "use step";
  const [{ planKeyTranslationJob }, { InvalidTranslationModelError }] = await Promise.all([
    import("@/lib/translation/key-translation-job"),
    import("@/lib/translation/translation-model-choice"),
  ]);
  try {
    return await planKeyTranslationJob(input);
  } catch (error) {
    // A pinned model that no longer validates will not on a retry either: fail the job.
    if (error instanceof InvalidTranslationModelError) return { code: error.code };
    throw error;
  }
}

async function captureKeyTranslationAnalysisStep(input: {
  jobId: string;
  projectId: string;
  organizationId: string;
  sourceLocale: string;
  items: KeyTranslationJobPlan["items"];
}) {
  "use step";
  const { captureKeyTranslationAnalysis } = await import("@/lib/translation/key-translation-job");
  await captureKeyTranslationAnalysis(input);
}

/** Holds what the job's strings are expected to cost, when they go to Lara Think. */
async function holdKeyTranslationCreditStep(input: {
  jobId: string;
  workflowRunId: string;
  projectId: string;
  organizationId: string;
  sourceLocale: string;
  /** Which of the job's models this is, when its languages use several. */
  part: number;
  model: TranslationModelChoice | null;
  pretranslation?: PretranslationPolicy;
  items: KeyTranslationJobPlan["items"];
}): Promise<HoldLaraCreditStepResult> {
  "use step";
  const { holdLaraCredit } = await import("@/lib/billing/lara-credit-hold");
  const { countKeyJobCharacters } = await import("@/lib/translation/key-translation-job");
  const held = await holdLaraCredit({
    organizationId: input.organizationId,
    workKey: [`job:${input.jobId}:run:${input.workflowRunId}`, input.part || null]
      .filter(Boolean)
      .join(":"),
    model: input.model,
    characters: () => countKeyJobCharacters(input),
  });
  return held.ok ? { ok: true, holdId: held.value } : { ok: false, error: held.error };
}

async function findKeyTranslationMemoryFuzzyMatchesStep(input: {
  jobId: string;
  projectId: string;
  organizationId: string;
  sourceLocale: string;
  targetLocale: string;
  memoryThreshold: number;
  items: KeyTranslationJobPlan["items"];
}): Promise<KeyMemoryFuzzyMatches> {
  "use step";
  const { findKeyTranslationMemoryFuzzyMatches } =
    await import("@/lib/translation/key-translation-job");
  return findKeyTranslationMemoryFuzzyMatches(input);
}

async function translateKeyBatchStep(input: {
  model: TranslationModelChoice | null;
  jobId: string;
  workflowRunId: string;
  plannedAt: string;
  projectId: string;
  organizationId: string;
  sourceLocale: string;
  overwriteUnapproved: boolean;
  replaceRejected?: boolean;
  knowledgeMemoryEnabled: boolean;
  strictTerminology?: boolean;
  pretranslation?: PretranslationPolicy;
  fuzzyMatches?: Record<string, KeyMemoryFuzzyMatches>;
  recordProvenance: boolean;
  provenanceLocales?: string[];
  items: KeyTranslationJobPlan["items"];
}): Promise<KeyTranslationBatchResult> {
  "use step";
  const { translateKeyBatch } = await import("@/lib/translation/key-translation-job");
  return translateKeyBatch(input);
}

async function chargeFailedKeyTranslationRunStep(input: {
  jobId: string;
  workflowRunId: string;
  organizationId: string;
  projectId: string;
  tokenUsage: KeyTranslationTokenUsage | null;
  otherModelUsage?: KeyTranslationTokenUsage[];
  laraCharacters?: KeyTranslationBatchResult["laraCharacters"];
  reason: "failed" | "cancelled";
}) {
  "use step";
  const { chargeFailedKeyTranslationRun } = await import("@/lib/translation/key-translation-job");
  return chargeFailedKeyTranslationRun(input);
}

async function completeKeyTranslationJobStep(input: {
  jobId: string;
  projectId: string;
  workflowRunId: string;
  organizationId: string;
  outcome: KeyTranslationJobOutcome;
  tokenUsage: KeyTranslationTokenUsage | null;
  otherModelUsage?: KeyTranslationTokenUsage[];
  laraCharacters?: KeyTranslationBatchResult["laraCharacters"];
  madeModelCalls: boolean;
}) {
  "use step";
  const { completeKeyTranslationJob } = await import("@/lib/translation/key-translation-job");
  return completeKeyTranslationJob(input);
}

/** The job's fuzzy matches for one batch's strings only, so each step's input stays small. */
function fuzzyMatchesForItems(
  fuzzyMatches: Record<string, KeyMemoryFuzzyMatches>,
  items: KeyTranslationJobPlan["items"],
): Record<string, KeyMemoryFuzzyMatches> {
  const batch: Record<string, KeyMemoryFuzzyMatches> = {};
  for (const [locale, byKey] of Object.entries(fuzzyMatches)) {
    const matches: KeyMemoryFuzzyMatches = {};
    for (const item of items) {
      const match = byKey[item.translationKeyId];
      if (match && item.targetLocales.includes(locale)) matches[item.translationKeyId] = match;
    }
    batch[locale] = matches;
  }
  return batch;
}

function sumCounts(counts: Record<string, number>) {
  return Object.values(counts).reduce((total, count) => total + count, 0);
}

/**
 * AI translation for a key job of kind `translation`: the job's strings, in small batches, each
 * through the string job's model path. It succeeds when at least one translation was saved or
 * nothing needed translating, and fails when every attempt failed.
 */
export async function keyTranslationJobWorkflow(event: TranslationJobEventData) {
  "use workflow";

  const { workflowRunId } = getWorkflowMetadata();
  const claim = await claimTranslationJobStep({ event, runId: workflowRunId });
  if (claim.kind === "skipped") {
    return claim.job;
  }
  const job = claim.job;
  const fail = (
    code: string,
    message: string,
    failedLocales?: string[],
    details?: JobFailureCause & { stage?: string },
  ) =>
    failTranslationJobStep({
      jobId: job.id,
      projectId: job.projectId,
      workflowRunId: job.workflowRunId,
      code,
      message,
      failedLocales,
      ...details,
    });
  const recordEvents = (events: JobEventInput[]) =>
    recordJobEventsStep({ jobId: job.id, workflowRunId: job.workflowRunId, events });

  if (job.type !== "keys") {
    return fail("unsupported_job_type", `translation job type ${job.type} is not supported`);
  }

  let plan: KeyTranslationJobPlan | null = null;
  let totals: KeyTranslationBatchResult = { translated: {}, failed: {}, tokenUsage: null };
  // The batches that did not run yet.
  let batchesLeft: KeyTranslationBatch[] = [];
  const creditHoldIds: string[] = [];
  // Named on the job when something nobody expected stops the run.
  let stage: "plan" | "translate" | "save" = "plan";

  // A run that fails or is cancelled after its model calls answered still pays for them, as the
  // translations it saved stay.
  const chargeTokens = async (
    current: KeyTranslationJobPlan,
    reason: "failed" | "cancelled" = "failed",
  ) => {
    if (!totals.tokenUsage && !totals.laraCharacters) return;
    await chargeFailedKeyTranslationRunStep({
      jobId: job.id,
      workflowRunId: job.workflowRunId,
      organizationId: current.organizationId,
      projectId: job.projectId,
      tokenUsage: totals.tokenUsage,
      ...(totals.otherModelUsage ? { otherModelUsage: totals.otherModelUsage } : {}),
      ...(totals.laraCharacters ? { laraCharacters: totals.laraCharacters } : {}),
      reason,
    });
  };
  // Cancelled, failed by hand or handed to a retry: whoever did that owns the job now.
  const stop = async (current: KeyTranslationJobPlan) => {
    await chargeTokens(current, "cancelled");
    return { status: "stopped" as const };
  };

  // Succeeds with what was saved, charged once, or fails when nothing could be translated.
  const finish = async (current: KeyTranslationJobPlan) => {
    const { translated, failed, tokenUsage } = totals;
    const stale = totals.stale ?? {};
    const neededPerLocale: Record<string, number> = {};
    for (const item of current.items) {
      for (const locale of item.targetLocales) {
        neededPerLocale[locale] = (neededPerLocale[locale] ?? 0) + 1;
      }
    }
    // A language with a string whose source changed mid-run still needs it translated.
    const failedLocales = current.targetLocales.filter(
      (locale) => (failed[locale] ?? 0) > 0 || (stale[locale] ?? 0) > 0,
    );
    await recordEvents(
      Object.entries(neededPerLocale).map(([locale, totalCount]) => ({
        type: "locale_progress" as const,
        locale,
        payload: { translatedCount: translated[locale] ?? 0, totalCount },
      })),
    );
    await recordEvents(
      current.targetLocales
        .filter((locale) => (failed[locale] ?? 0) > 0)
        .map((locale) => ({
          type: "locale_failed" as const,
          locale,
          payload: failureCauseDetails(totals.failureCounts?.[locale] ?? {}),
        })),
    );
    const failure = failureCauseDetails(
      sumFailureCounts(Object.values(totals.failureCounts ?? {})),
    );

    const translatedTotal = sumCounts(translated);
    // Strings filled from the memory alone made no model call, so they do not charge the job.
    const modelTranslatedTotal = translatedTotal - sumCounts(totals.memory ?? {});
    if (translatedTotal === 0 && sumCounts(failed) === 0 && sumCounts(stale) > 0) {
      if (tokenUsage) await chargeTokens(current);
      return fail(
        "key_translation_source_changed",
        "The source text changed while the job ran, so its translations were not saved. Run the job again to translate the current text.",
        failedLocales,
      );
    }
    if (translatedTotal === 0 && sumCounts(failed) > 0) {
      if (tokenUsage) {
        await chargeTokens(current);
        return fail(
          "key_translation_rejected",
          failureCauseMessage(failure.cause) ??
            "No string could be translated: the AI's answers were unusable or failed the checks (a copy of the source, a glossary term, a placeholder or the file's format).",
          failedLocales,
          failure,
        );
      }
      return fail(
        "key_translation_failed",
        failureCauseMessage(failure.cause) ??
          "No string could be translated. Check the workspace's model and try again.",
        failedLocales,
        failure,
      );
    }

    const { completed } = await completeKeyTranslationJobStep({
      jobId: job.id,
      projectId: job.projectId,
      workflowRunId: job.workflowRunId,
      organizationId: current.organizationId,
      outcome: {
        kind: "key_translation_result",
        stringCount: current.stringCount,
        translated,
        failed,
        ...(totals.failureCounts ? { failureCounts: totals.failureCounts } : {}),
        ...(sumCounts(stale) > 0 ? { stale } : {}),
      },
      tokenUsage,
      ...(totals.otherModelUsage ? { otherModelUsage: totals.otherModelUsage } : {}),
      ...(totals.laraCharacters ? { laraCharacters: totals.laraCharacters } : {}),
      madeModelCalls: tokenUsage !== null || modelTranslatedTotal > 0,
    });
    if (!completed) {
      return stop(current);
    }
    await recordEvents([
      {
        type: "job_succeeded",
        payload: {
          completedLocales: current.targetLocales.filter(
            (locale) => !failedLocales.includes(locale),
          ),
          failedLocales,
          followUpJobId: null,
        },
      },
    ]);
    return { status: "succeeded" as const };
  };

  try {
    const planned = await planKeyTranslationJobStep({ jobId: job.id, projectId: job.projectId });
    if (planned && "code" in planned) {
      return fail(planned.code, INVALID_TRANSLATION_MODEL_MESSAGE);
    }
    plan = planned;
    if (!plan) {
      return fail("invalid_key_translation_job_input", "invalid stored key translation job input");
    }

    const aiFeatures = await ensureAiFeaturesAllowedStep({
      organizationId: plan.organizationId,
      projectId: job.projectId,
      modelSource: translationModelGroupsSource(plan.modelGroups),
    });
    if (!aiFeatures.ok) {
      return fail(aiFeatures.error.code, aiFeatures.error.message);
    }
    for (const [part, { model, locales }] of plan.modelGroups.entries()) {
      const credit = await holdKeyTranslationCreditStep({
        jobId: job.id,
        workflowRunId: job.workflowRunId,
        projectId: job.projectId,
        organizationId: plan.organizationId,
        sourceLocale: plan.sourceLocale,
        part,
        model,
        pretranslation: plan.pretranslation,
        items: itemsForLocales(plan.items, locales),
      });
      if (!credit.ok) {
        return fail(credit.error.code, credit.error.message);
      }
      if (credit.holdId) creditHoldIds.push(credit.holdId);
    }

    await recordEvents([
      { type: "job_started", payload: { targetLocales: plan.targetLocales } },
      {
        type: "strings_extracted",
        payload: { stringCount: plan.stringCount, localeCount: plan.targetLocales.length },
      },
    ]);
    // Reports counts the strings to translate before the first is saved.
    await captureKeyTranslationAnalysisStep({
      jobId: job.id,
      projectId: job.projectId,
      organizationId: plan.organizationId,
      sourceLocale: plan.sourceLocale,
      items: plan.items,
    });

    // With a threshold under 100 the memory is scanned for fuzzy matches once per language here,
    // not once per batch: each scan reads every approved entry of the language pair.
    const memoryThreshold = plan.pretranslation?.memoryThreshold ?? EXACT_MEMORY_MATCH_SCORE;
    let fuzzyMatches: Record<string, KeyMemoryFuzzyMatches> | undefined;
    if (plan.items.length > 0 && memoryThreshold < EXACT_MEMORY_MATCH_SCORE) {
      fuzzyMatches = {};
      for (const targetLocale of plan.targetLocales) {
        fuzzyMatches[targetLocale] = await findKeyTranslationMemoryFuzzyMatchesStep({
          jobId: job.id,
          projectId: job.projectId,
          organizationId: plan.organizationId,
          sourceLocale: plan.sourceLocale,
          targetLocale,
          memoryThreshold,
          items: plan.items,
        });
      }
    }

    stage = "translate";
    batchesLeft = keyTranslationBatches(plan.items, plan.modelGroups);
    while (batchesLeft.length > 0) {
      const { items, ...batchInput } = batchesLeft[0]!;
      const batch = await translateKeyBatchStep({
        ...batchInput,
        jobId: job.id,
        workflowRunId: job.workflowRunId,
        plannedAt: plan.plannedAt,
        projectId: job.projectId,
        organizationId: plan.organizationId,
        sourceLocale: plan.sourceLocale,
        overwriteUnapproved: plan.overwriteUnapproved,
        replaceRejected: plan.replaceRejected,
        knowledgeMemoryEnabled: plan.knowledgeMemoryEnabled || job.knowledgeMemoryEnabled,
        strictTerminology: plan.strictTerminology,
        pretranslation: plan.pretranslation,
        fuzzyMatches: fuzzyMatches && fuzzyMatchesForItems(fuzzyMatches, items),
        items,
      });
      totals = mergeKeyTranslationBatchResults([totals, batch]);
      batchesLeft = batchesLeft.slice(1);
      if (totals.stopped) {
        return await stop(plan);
      }
    }

    stage = "save";
    return await finish(plan);
  } catch (error) {
    // Expected failures come back as data, so this is a crash.
    console.error("[key-translation-job] run crashed", {
      jobId: job.id,
      stage,
      errorName: error instanceof Error ? error.name : "unknown error",
    });
    // Strings saved before the error stay saved, so the job succeeds with them and is charged.
    if (plan && sumCounts(totals.translated) > 0) {
      const unfinished: Record<string, number> = {};
      for (const item of batchesLeft.flatMap((batch) => batch.items)) {
        for (const locale of item.targetLocales) {
          unfinished[locale] = (unfinished[locale] ?? 0) + 1;
        }
      }
      totals = mergeKeyTranslationBatchResults([
        totals,
        {
          translated: {},
          failed: unfinished,
          failureCounts: Object.fromEntries(
            Object.entries(unfinished).map(([locale, count]) => [locale, { no_answer: count }]),
          ),
          tokenUsage: null,
        },
      ]);
      return await finish(plan);
    }
    if (plan) await chargeTokens(plan);
    return await fail(
      "translation_execution_failed",
      "the translation stopped because of an unexpected error. Try again.",
      undefined,
      { stage },
    );
  } finally {
    // Last, so that what the job used is recorded before the credit can be spent on other work.
    if (plan) {
      for (const holdId of creditHoldIds) {
        await releaseLaraCreditStep({ organizationId: plan.organizationId, holdId });
      }
    }
  }
}
