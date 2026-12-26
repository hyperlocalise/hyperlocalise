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

/*
 * How a QA scan runs, step by step. This module has no runtime imports so the durable workflow
 * and the inline runner share it; each passes its own step functions.
 *
 * The rules that keep a scan from ending with no result:
 * - The rule checks are the result. Quality estimation, grammar, reviewer carry-over, the MQM score and
 *   the estimate summary are extras: when one gives up it is flagged and the scan still publishes.
 * - A step that cannot finish (the database or go-svc is down) pauses the scan instead of failing
 *   it. The run keeps its progress, and the recovery sweep resumes it from there.
 * - Only a step's own checks end a run early: the run was stopped, the project went away, or a
 *   resumed workflow took the run over.
 */
import type {
  TranslationQaScanProgress,
  TranslationQaSummary,
} from "@/lib/database/schema/translation-qa";

export type TranslationQaScanPageResult =
  | { done: true; stopped?: true }
  | { done: false; afterKeyId: string | null; guidelineBatchOffset?: number };

export type TranslationQaEstimatePageResult =
  | { done: true; stopped?: true }
  | { done: false; afterTranslationId: string };

export type TranslationQaPublishResult =
  | { ok: true; alreadyCompleted: boolean }
  | { ok: false; stopped: true };

type IncompleteFlag = keyof Pick<
  TranslationQaSummary,
  "estimationIncomplete" | "grammarIncomplete" | "carryIncomplete" | "scoreUnavailable"
>;

export type TranslationQaScanSteps = {
  /** The run's progress, or null when it is no longer this workflow's to run. */
  loadProgress: () => Promise<TranslationQaScanProgress | null>;
  scanPage: (cursor: {
    afterKeyId: string | null;
    guidelineBatchOffset?: number;
    page: number;
  }) => Promise<TranslationQaScanPageResult>;
  estimatePage: (cursor: {
    afterTranslationId: string | null;
    page: number;
  }) => Promise<TranslationQaEstimatePageResult>;
  markIncomplete: (input: {
    flags: Partial<Record<IncompleteFlag, true>>;
    advanceTo?: "finalizing";
  }) => Promise<void>;
  carry: () => Promise<void>;
  score: () => Promise<void>;
  summarizeEstimates: () => Promise<void>;
  publish: () => Promise<TranslationQaPublishResult>;
  notify: () => Promise<void>;
};

export type TranslationQaScanOutcome =
  | { status: "published" }
  | { status: "already_completed" }
  | { status: "stopped" }
  /** A step gave up. The run is still running; the recovery sweep resumes it. */
  | { status: "paused"; phase: "loading" | "checking" | "finalizing"; error: string };

/** Pages one scan can take; far above any real project. */
export const MAX_QA_SCAN_PAGES = 50_000;
export const MAX_QA_ESTIMATE_PAGES = 100_000;

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export async function driveTranslationQaScan(
  steps: TranslationQaScanSteps,
): Promise<TranslationQaScanOutcome> {
  let progress: TranslationQaScanProgress | null;
  try {
    progress = await steps.loadProgress();
  } catch (error) {
    return { status: "paused", phase: "loading", error: errorMessage(error) };
  }
  if (!progress) {
    return { status: "stopped" };
  }

  if (progress.phase === "checking") {
    let cursor = {
      afterKeyId: progress.afterKeyId,
      guidelineBatchOffset: progress.guidelineBatchOffset,
      page: progress.page,
    };
    for (let index = 0; index < MAX_QA_SCAN_PAGES; index += 1) {
      let result: TranslationQaScanPageResult;
      try {
        result = await steps.scanPage(cursor);
      } catch (error) {
        return { status: "paused", phase: "checking", error: errorMessage(error) };
      }
      if (result.done) {
        if (result.stopped) return { status: "stopped" };
        break;
      }
      cursor = {
        afterKeyId: result.afterKeyId,
        guidelineBatchOffset: result.guidelineBatchOffset,
        page: cursor.page + 1,
      };
    }
  }

  if (progress.phase !== "finalizing") {
    let cursor = {
      afterTranslationId: progress.phase === "estimating" ? progress.afterTranslationId : null,
      page: progress.phase === "estimating" ? progress.estimatePage : 0,
    };
    for (let index = 0; index < MAX_QA_ESTIMATE_PAGES; index += 1) {
      let result: TranslationQaEstimatePageResult;
      try {
        result = await steps.estimatePage(cursor);
      } catch {
        // Estimates and grammar are an extra: give up on the rest and publish what the checks
        // found. Flags of a check that is off are dropped when they are stored.
        try {
          await steps.markIncomplete({
            flags: { estimationIncomplete: true, grammarIncomplete: true },
            advanceTo: "finalizing",
          });
        } catch (error) {
          return { status: "paused", phase: "finalizing", error: errorMessage(error) };
        }
        break;
      }
      if (result.done) {
        if (result.stopped) return { status: "stopped" };
        break;
      }
      cursor = { afterTranslationId: result.afterTranslationId, page: cursor.page + 1 };
    }
  }

  const extras: Array<[() => Promise<void>, IncompleteFlag]> = [
    [steps.carry, "carryIncomplete"],
    [steps.score, "scoreUnavailable"],
    [steps.summarizeEstimates, "estimationIncomplete"],
  ];
  for (const [step, flag] of extras) {
    try {
      await step();
    } catch {
      try {
        await steps.markIncomplete({ flags: { [flag]: true } });
      } catch (error) {
        return { status: "paused", phase: "finalizing", error: errorMessage(error) };
      }
    }
  }

  let published: TranslationQaPublishResult;
  try {
    published = await steps.publish();
  } catch (error) {
    return { status: "paused", phase: "finalizing", error: errorMessage(error) };
  }
  if (!published.ok) {
    return { status: "stopped" };
  }
  if (published.alreadyCompleted) {
    return { status: "already_completed" };
  }
  try {
    await steps.notify();
  } catch {
    // Alerts are best effort; the result is already published.
  }
  return { status: "published" };
}
