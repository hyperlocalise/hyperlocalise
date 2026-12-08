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
import type { ContentEditorTmMatchKind } from "@/components/content-editor/shared/types";

export const TM_LOW_MATCH_CONFIRM_THRESHOLD = 70;

export function inferTmMatchKind(
  matchPercent: number,
  querySourceText: string,
  tmSourceText: string,
): ContentEditorTmMatchKind {
  if (matchPercent < 100) {
    return "fuzzy";
  }

  if (querySourceText.trim() === tmSourceText.trim()) {
    return "exact";
  }

  return "context";
}

export function requiresLowMatchConfirmation(matchPercent: number): boolean {
  return matchPercent < TM_LOW_MATCH_CONFIRM_THRESHOLD;
}

/** Colour band of a TM match: 100%, 85–99% and below 85%. */
export type TmMatchBand = "full" | "high" | "low";

export const TM_HIGH_MATCH_THRESHOLD = 85;

export function tmMatchBand(matchPercent: number): TmMatchBand {
  if (matchPercent >= 100) {
    return "full";
  }
  if (matchPercent >= TM_HIGH_MATCH_THRESHOLD) {
    return "high";
  }
  return "low";
}

/**
 * The match worth offering right in the grid row: a 100% or context match, never a fuzzy one.
 * Matches come best first.
 */
export function bestInlineTmMatch<
  T extends { matchPercent: number; matchKind?: ContentEditorTmMatchKind },
>(matches: readonly T[] | undefined): T | undefined {
  const best = matches?.[0];
  if (!best) {
    return undefined;
  }
  if (best.matchKind === "fuzzy") {
    return undefined;
  }
  // The grid applies it in one click, so leave out anything the Details panel would confirm first.
  if (requiresLowMatchConfirmation(best.matchPercent)) {
    return undefined;
  }
  return best.matchPercent >= 100 || best.matchKind === "context" || best.matchKind === "exact"
    ? best
    : undefined;
}
