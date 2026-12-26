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

import type { TranslationQaScanEventData } from "@/lib/workflow/types";

type ScanStepInput = TranslationQaScanEventData;

/** Logs a step's start, end and failure with the run's ids, then rethrows so the step retries. */
async function logged<T>(
  step: string,
  context: Record<string, unknown>,
  run: () => Promise<T>,
): Promise<T> {
  const { createLogger, serializeErrorForLog } = await import("@/lib/log");
  const logger = createLogger("translation-qa-scan-step");
  const startedAt = Date.now();
  try {
    const result = await run();
    logger.info(
      { ...context, step, durationMs: Date.now() - startedAt },
      "translation qa scan step completed",
    );
    return result;
  } catch (error) {
    logger.error(
      { ...context, step, durationMs: Date.now() - startedAt, err: serializeErrorForLog(error) },
      "translation qa scan step threw",
    );
    throw error;
  }
}

function stepContext(input: ScanStepInput, extra: Record<string, unknown> = {}) {
  return { runId: input.runId, projectId: input.projectId, ...extra };
}

export async function loadTranslationQaScanProgressStep(input: ScanStepInput) {
  "use step";
  return logged("load_progress", stepContext(input), async () => {
    const { loadTranslationQaScanRun } = await import("@/lib/qa/qa-scan-progress");
    const run = await loadTranslationQaScanRun(input.runId, input.leaseId);
    return run?.progress ?? null;
  });
}

export async function scanTranslationQaPageStep(
  input: ScanStepInput & { afterKeyId: string | null; guidelineBatchOffset?: number; page: number },
) {
  "use step";
  const { attempt } = getStepMetadata();
  return logged(
    "scan_page",
    stepContext(input, {
      page: input.page,
      guidelineBatchOffset: input.guidelineBatchOffset,
      attempt,
    }),
    async () => {
      const { scanTranslationQaPage } = await import("@/lib/qa/run-project-qa-scan");
      return scanTranslationQaPage({ ...input, attempt });
    },
  );
}

export async function estimateTranslationQaQualityStep(
  input: ScanStepInput & { afterTranslationId: string | null; page: number },
) {
  "use step";
  return logged("estimate_page", stepContext(input, { page: input.page }), async () => {
    const { estimateTranslationQaQualityPage } = await import("@/lib/qa/run-project-qa-scan");
    return estimateTranslationQaQualityPage({
      runId: input.runId,
      organizationId: input.organizationId,
      projectId: input.projectId,
      afterTranslationId: input.afterTranslationId,
      leaseId: input.leaseId,
    });
  });
}

export async function markTranslationQaScanIncompleteStep(
  input: ScanStepInput & {
    flags: Partial<
      Record<
        "estimationIncomplete" | "grammarIncomplete" | "carryIncomplete" | "scoreUnavailable",
        true
      >
    >;
    advanceTo?: "finalizing";
  },
) {
  "use step";
  await logged(
    "mark_incomplete",
    stepContext(input, { flags: Object.keys(input.flags) }),
    async () => {
      const { markTranslationQaScanIncomplete } = await import("@/lib/qa/qa-scan-progress");
      await markTranslationQaScanIncomplete({
        runId: input.runId,
        leaseId: input.leaseId,
        flags: input.flags,
        advanceTo: input.advanceTo,
      });
    },
  );
}

export async function carryTranslationQaReviewStep(input: ScanStepInput) {
  "use step";
  await logged("carry", stepContext(input), async () => {
    const { carryTranslationQaReviewWork } = await import("@/lib/qa/qa-scan-finalize");
    await carryTranslationQaReviewWork(input);
  });
}

export async function scoreTranslationQaRunStep(input: ScanStepInput) {
  "use step";
  await logged("score", stepContext(input), async () => {
    const { scoreTranslationQaRunForPublish } = await import("@/lib/qa/qa-scan-finalize");
    await scoreTranslationQaRunForPublish(input);
  });
}

export async function summarizeTranslationQaEstimatesStep(input: ScanStepInput) {
  "use step";
  await logged("summarize_estimates", stepContext(input), async () => {
    const { summarizeTranslationQaEstimates } = await import("@/lib/qa/qa-scan-finalize");
    await summarizeTranslationQaEstimates(input);
  });
}

export async function publishTranslationQaRunStep(input: ScanStepInput) {
  "use step";
  return logged("publish", stepContext(input), async () => {
    const { publishTranslationQaRun } = await import("@/lib/qa/qa-scan-finalize");
    return publishTranslationQaRun(input);
  });
}

export async function notifyTranslationQaScanPublishedStep(input: ScanStepInput) {
  "use step";
  await logged("notify", stepContext(input), async () => {
    const { notifyTranslationQaScanPublished } = await import("@/lib/qa/qa-scan-finalize");
    await notifyTranslationQaScanPublished(input);
  });
}
