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
import { MQM_SEVERITY_WEIGHTS } from "@/packages/qa/setting-checks/mqm";

import type { SampleError, SampleRules, SampleString } from "./sample";

/** What one error costs under the project's QA settings. */
export function samplePoints(
  { severity, dimension }: Pick<SampleError, "severity" | "dimension">,
  { severityPoints, dimensionWeights }: SampleRules,
) {
  return (
    (severityPoints?.[severity] ?? MQM_SEVERITY_WEIGHTS[severity]) *
    (dimensionWeights?.[dimension] ?? 1)
  );
}

/**
 * The score of the random strings: 100 × (1 − points ÷ words). A critical error fails the sample
 * whatever the score is. `lost` says that it can't pass any more, whatever the rest looks like.
 */
export function scoreSample(strings: readonly SampleString[], rules: SampleRules) {
  const random = strings.filter((string) => string.part === "random");
  const errors = random.flatMap((string) => string.errors);
  const words = random.reduce((sum, string) => sum + string.words, 0);
  const points = errors.reduce((sum, error) => sum + samplePoints(error, rules), 0);
  const critical = errors.some((error) => error.severity === "critical");
  const scoreAt = (lostPoints: number) => {
    if (words <= 0) return lostPoints > 0 ? 0 : 100;
    return Math.floor(Math.max(0, 100 * (1 - lostPoints / words)) * 100 + 0.5) / 100;
  };
  const weights = [rules.severityPoints, rules.dimensionWeights].flatMap((some) =>
    Object.values(some ?? {}),
  );
  // Parts of a point only count where the project's own weights can cost them.
  const precision = weights.every(Number.isInteger) ? 1 : 100;
  const score = scoreAt(points);
  const passed = !critical && score >= rules.passMark;
  return {
    score,
    points,
    /** Points the sample can lose and still pass. */
    allowed: Math.floor((words * (100 - rules.passMark) * precision) / 100) / precision,
    critical,
    passed,
    lost: !passed,
    checked: strings.filter((string) => string.checked).length,
  };
}
