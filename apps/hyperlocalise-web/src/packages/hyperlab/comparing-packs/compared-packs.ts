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
import type { PackSummary } from "@/packages/hyperlab/running-experiments/experiment-state";

export type ComparedVariant = {
  key: string;
  isControl: boolean;
  pack: (PackSummary & { distributionId: string; projectId: string }) | null;
};

export type PackComparison = {
  base: { sequence: number } | null;
  other: { sequence: number } | null;
  locales: { locale: string; differences: number }[];
  differences: {
    locale: string;
    file: string;
    key: string;
    base: string | null;
    other: string | null;
  }[];
  truncated: boolean;
};

/**
 * The control and the version it is compared with: the one with `otherKey`, or the first that has
 * other strings. Null when there are no two versions with different strings.
 */
export function comparedPair(variants: readonly ComparedVariant[], otherKey: string | null) {
  const linked = variants.filter((variant) => variant.pack !== null);
  const base = linked.find((variant) => variant.isControl) ?? linked[0];
  const others = linked.filter(
    (variant) => variant !== base && variant.pack?.distributionId !== base?.pack?.distributionId,
  );
  const other = others.find((variant) => variant.key === otherKey) ?? others[0];
  return { linked, base, others, other };
}
