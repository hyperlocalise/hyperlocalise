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
import type {
  HyperlabUsage,
  HyperlabUsageExperiment,
  HyperlabUsageVariant,
} from "@/packages/hyperlab/tracking-usage/usage";

/** One variant of an experiment, and the flag it turns on. */
export type AssignmentTarget = {
  experiment: HyperlabUsageExperiment;
  variant: HyperlabUsageVariant;
};

export const targetKey = ({ variant }: AssignmentTarget) => variant.assignmentId ?? variant.id;

export function targetsOf(usage: HyperlabUsage): AssignmentTarget[] {
  return usage.experiments.flatMap((experiment) =>
    experiment.variants.map((variant) => ({ experiment, variant })),
  );
}

/** The other way round, so that a removed variant stays in its experiment for a moment. */
export function groupByExperiment(targets: AssignmentTarget[]) {
  const groups = new Map<string, HyperlabUsageExperiment>();
  for (const { experiment, variant } of targets) {
    const variants = groups.get(experiment.id)?.variants ?? [];
    groups.set(experiment.id, { ...experiment, variants: [...variants, variant] });
  }
  return [...groups.values()];
}
