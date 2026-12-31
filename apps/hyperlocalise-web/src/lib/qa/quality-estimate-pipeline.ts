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
import { addAiTokenUsage } from "@/lib/billing/agent-runtime-usage";
import type { AiTokenUsage } from "@/lib/billing/usage-control";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr } from "@/lib/primitives/result/results";

import {
  classifyQualityBatch,
  planQualityDecisionBatches,
  QE_CLEAN_REASON,
  QE_NO_ERROR_REASON,
  QE_UNEXPLAINED_REASON,
  qeNeedsExplanation,
  unexplainedQeErrors,
  type QeClassification,
  type QeDecide,
  type QeDecisionSegment,
} from "./quality-decision";
import type { QaDomain } from "@/packages/qa/setting-checks/quality-domains";
import {
  estimateQualityBatch,
  planQualityEstimateBatches,
  QE_CONCURRENCY,
  type QeEstimate,
  type QeGenerate,
} from "./quality-estimation";

export type QePipelineSegment = QeDecisionSegment & { targetLocale: string };

export type QePipelineStats = {
  /** Segments the decision model classified. */
  classified: number;
  /** Classified segments sent to the language model for errors and a reason. */
  explained: number;
  /** Segments estimated by the language model alone because the classifier failed. */
  fellBack: number;
  /** Segments that carried a screenshot to the classifier. */
  withVisualContext: number;
};

export type QePipelineResult = {
  estimates: Map<string, QeEstimate>;
  /**
   * Segments flagged by the classifier whose explanation failed. They have findings, but are not
   * stored, so the next scan asks for the explanation again.
   */
  unexplained: Set<string>;
  /** Some segment got no estimate at all. */
  incomplete: boolean;
  /** Decision model tokens by the model that answered. */
  decisionUsage: Map<string, AiTokenUsage>;
  /** Language model tokens. */
  generateUsage: AiTokenUsage | null;
  stats: QePipelineStats;
};

/**
 * An estimate above the threshold is stored without its errors, because nobody asked for them. When
 * the threshold is raised past its score, they are needed for the finding, so it is asked again.
 */
export function qeEstimateNeedsErrors(estimate: QeEstimate, threshold: number) {
  return (
    estimate.score < threshold &&
    estimate.errors.length === 0 &&
    estimate.reason === QE_CLEAN_REASON
  );
}

/**
 * The reason of an estimate the language model wrote. A low one is never "no issues found", which
 * would contradict its finding and have the next scan ask again.
 */
function explainedReason(estimate: QeEstimate, { threshold }: { threshold: number }) {
  return qeEstimateNeedsErrors(estimate, threshold) ? QE_NO_ERROR_REASON : estimate.reason;
}

/**
 * Estimates segments in two steps (HL-960): a decision model scores and flags every segment,
 * then the language model writes errors and a reason only for segments below the threshold or
 * flagged major or critical. A failed decision call falls back to the language model for its
 * segments; a failed explanation keeps the classifier's flags without words or explanations.
 */
export async function estimateQualityClassifyThenExplain(input: {
  sourceLocale: string;
  domain: QaDomain;
  threshold: number;
  segments: readonly QePipelineSegment[];
  /** Null skips the classifier: the language model scores every segment. */
  decide?: QeDecide | null;
  generate?: QeGenerate;
  signal?: AbortSignal;
}): Promise<QePipelineResult> {
  const estimates = new Map<string, QeEstimate>();
  const unexplained = new Set<string>();
  const decisionUsage = new Map<string, AiTokenUsage>();
  let generateUsage: AiTokenUsage | null = null;
  let incomplete = false;
  const stats: QePipelineStats = {
    classified: 0,
    explained: 0,
    fellBack: input.decide === null ? input.segments.length : 0,
    withVisualContext: 0,
  };

  const byLocale = new Map<string, QePipelineSegment[]>();
  for (const segment of input.segments) {
    const list = byLocale.get(segment.targetLocale) ?? [];
    list.push(segment);
    byLocale.set(segment.targetLocale, list);
  }
  const { decide } = input;
  const decisionBatches =
    decide === null
      ? []
      : [...byLocale.values()].flatMap((list) => planQualityDecisionBatches(list));

  const classifications = new Map<string, QeClassification>();
  /** Segments the language model sees: flagged ones to explain, and fallbacks. */
  const toGenerate: QePipelineSegment[] = decide === null ? [...input.segments] : [];
  await mapWithConcurrency(decisionBatches, QE_CONCURRENCY, async (batch) => {
    const result = await classifyQualityBatch(
      {
        sourceLocale: input.sourceLocale,
        targetLocale: batch[0]!.targetLocale,
        domain: input.domain,
        segments: batch,
      },
      { decide: decide ?? undefined, signal: input.signal },
    );
    if (isErr(result)) {
      toGenerate.push(...batch);
      stats.fellBack += batch.length;
      return;
    }
    const { modelId, tokenUsage } = result.value;
    if (tokenUsage) {
      decisionUsage.set(modelId, addAiTokenUsage(decisionUsage.get(modelId), tokenUsage)!);
    }
    for (const segment of batch) {
      const classification = result.value.classifications.get(segment.id);
      if (!classification) {
        toGenerate.push(segment);
        stats.fellBack += 1;
        continue;
      }
      stats.classified += 1;
      if (segment.visual) stats.withVisualContext += 1;
      classifications.set(segment.id, classification);
      if (qeNeedsExplanation(classification, input.threshold)) {
        toGenerate.push(segment);
        stats.explained += 1;
      } else {
        estimates.set(segment.id, {
          score: classification.score,
          reason: QE_CLEAN_REASON,
          errors: [],
        });
      }
    }
  });

  const generated = new Map<string, QeEstimate>();
  await mapWithConcurrency(
    planQualityEstimateBatches(toGenerate),
    QE_CONCURRENCY,
    async (batch) => {
      const result = await estimateQualityBatch(
        {
          sourceLocale: input.sourceLocale,
          targetLocale: batch[0]!.targetLocale,
          domain: input.domain,
          segments: batch,
        },
        {
          generate: input.generate,
          signal: input.signal,
          onUsage: (usage) => {
            generateUsage = addAiTokenUsage(generateUsage, usage);
          },
        },
      );
      if (isErr(result)) return;
      for (const [id, estimate] of result.value) generated.set(id, estimate);
    },
  );

  for (const segment of toGenerate) {
    const classification = classifications.get(segment.id);
    const estimate = generated.get(segment.id);
    if (!classification) {
      // Fallback: the language model's estimate is the result, or there is none.
      if (estimate) {
        estimates.set(segment.id, { ...estimate, reason: explainedReason(estimate, input) });
      } else {
        incomplete = true;
      }
      continue;
    }
    if (estimate) {
      // The classifier owns the score; the language model explains it.
      const explained = { ...estimate, score: classification.score };
      estimates.set(segment.id, { ...explained, reason: explainedReason(explained, input) });
      continue;
    }
    estimates.set(segment.id, {
      score: classification.score,
      reason: QE_UNEXPLAINED_REASON,
      errors: unexplainedQeErrors(classification),
    });
    unexplained.add(segment.id);
  }

  return { estimates, unexplained, incomplete, decisionUsage, generateUsage, stats };
}
