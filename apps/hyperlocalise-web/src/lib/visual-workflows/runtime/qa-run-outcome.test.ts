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
import { describe, expect, it } from "vite-plus/test";

import type { TranslationQaQuality } from "@/packages/qa/setting-checks/qa-scoring";
import type { TranslationQaEstimationSummary } from "@/packages/qa/following-scans/qa-report";

import { qaIncompleteChecks, qaRunOutcome } from "./localization-actions";

function mqmQuality(
  threshold: number,
  byLocale: TranslationQaQuality["byLocale"],
): TranslationQaQuality {
  const rows = Object.values(byLocale);
  const wordCount = rows.reduce((sum, row) => sum + row.wordCount, 0);
  const penaltyPoints = rows.reduce((sum, row) => sum + row.penaltyPoints, 0);
  return {
    model: "mqm",
    version: 2,
    threshold,
    score: Math.round(100 * (1 - penaltyPoints / wordCount) * 100) / 100,
    passed: rows.every((row) => row.passed),
    wordCount,
    penaltyPoints,
    criticalCount: 0,
    byLocale,
    penaltyByDimension: { design_and_markup: penaltyPoints },
  };
}

describe("qaRunOutcome", () => {
  it("fails on any error when the project does not score translations", () => {
    expect(qaRunOutcome({ errorCount: 0 })).toEqual({
      passed: true,
      qualityScore: null,
      qualityThreshold: null,
      qualityByLocale: null,
      estimatedQualityScore: null,
      reviewSegmentCount: 0,
      needsHumanReview: false,
      reviewReasons: [],
      incompleteChecks: [],
    });
    expect(qaRunOutcome({ errorCount: 2 }).passed).toBe(false);
  });

  it("passes on the score even with errors when every language reaches the threshold", () => {
    // One major error over 500 words, as go-svc scores it.
    const quality = mqmQuality(95, {
      "de-DE": { score: 99, passed: true, wordCount: 500, penaltyPoints: 5, criticalCount: 0 },
    });

    expect(qaRunOutcome({ errorCount: 1, quality })).toMatchObject({
      passed: true,
      qualityScore: 99,
      qualityThreshold: 95,
      qualityByLocale: { "de-DE": { score: 99, passed: true } },
      needsHumanReview: false,
    });
  });

  it("fails when a language falls below the threshold", () => {
    const quality = mqmQuality(99.5, {
      "de-DE": { score: 100, passed: true, wordCount: 500, penaltyPoints: 0, criticalCount: 0 },
      "fr-FR": { score: 99, passed: false, wordCount: 500, penaltyPoints: 5, criticalCount: 0 },
    });

    expect(qaRunOutcome({ errorCount: 1, quality })).toMatchObject({
      passed: false,
      qualityByLocale: {
        "de-DE": { passed: true },
        "fr-FR": { score: 99, passed: false },
      },
    });
  });

  const estimation: TranslationQaEstimationSummary = {
    threshold: 70,
    domain: "general",
    segmentCount: 10,
    estimatedCount: 10,
    averageScore: 84.5,
    belowThresholdCount: 2,
    byLocale: {},
  };

  it("asks for review when the estimate flags segments", () => {
    expect(qaRunOutcome({ errorCount: 0, estimation })).toMatchObject({
      passed: true,
      estimatedQualityScore: 84.5,
      reviewSegmentCount: 2,
      needsHumanReview: true,
      reviewReasons: ["low_estimated_quality"],
    });
    expect(
      qaRunOutcome({ errorCount: 0, estimation: { ...estimation, belowThresholdCount: 0 } }),
    ).toMatchObject({ needsHumanReview: false, reviewReasons: [] });
  });

  it.each([
    [{ uncheckedSegmentCount: 3 }, "segments"],
    [{ guidelineCheckHaltCode: "guideline_check_limit_reached" }, "guidelines"],
    [{ guidelineChecksIncomplete: true }, "guidelines"],
    [{ estimationIncomplete: true }, "quality_estimate"],
    [{ grammarIncomplete: true }, "grammar"],
    [{ scoreUnavailable: true }, "quality_score"],
    [{ carryIncomplete: true }, "review_decisions"],
  ])("asks for review when a clean scan did not finish: %o", (summary, part) => {
    const incompleteChecks = qaIncompleteChecks(summary);
    expect(qaRunOutcome({ errorCount: 0, incompleteChecks })).toMatchObject({
      passed: true,
      needsHumanReview: true,
      reviewReasons: ["checks_incomplete"],
      incompleteChecks: [part],
    });
  });

  it("does not ask for review when every part of a clean scan finished", () => {
    expect(qaIncompleteChecks({ uncheckedSegmentCount: 0 })).toEqual([]);
  });

  it("always asks for review in a regulated domain, and lists every reason", () => {
    expect(qaRunOutcome({ errorCount: 0, domain: "medical" })).toMatchObject({
      passed: true,
      needsHumanReview: true,
      reviewReasons: ["domain_requires_review"],
    });
    expect(qaRunOutcome({ errorCount: 1, estimation, domain: "legal" }).reviewReasons).toEqual([
      "domain_requires_review",
      "qa_failed",
      "low_estimated_quality",
    ]);
    expect(qaRunOutcome({ errorCount: 0, domain: "general" }).needsHumanReview).toBe(false);
  });
});
