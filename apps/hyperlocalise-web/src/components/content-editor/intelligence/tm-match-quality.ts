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
import { IN_CONTEXT_MEMORY_MATCH_SCORE } from "@/lib/translation/memory-match-score";

export const TM_LOW_MATCH_CONFIRM_THRESHOLD = 70;

/**
 * What kind of match a memory match is from its score: 101 is in context (exact, and translated
 * under the same string key and context), 100 is exact when the sources are the same text, and
 * anything else is fuzzy.
 */
export function inferTmMatchKind(
  matchPercent: number,
  querySourceText: string,
  tmSourceText: string,
): ContentEditorTmMatchKind {
  if (matchPercent >= IN_CONTEXT_MEMORY_MATCH_SCORE) {
    return "context";
  }
  if (matchPercent >= 100 && querySourceText.trim() === tmSourceText.trim()) {
    return "exact";
  }
  return "fuzzy";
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
  T extends { matchPercent: number; matchKind?: ContentEditorTmMatchKind; matchLocale?: string },
>(matches: readonly T[] | undefined): T | undefined {
  const best = matches?.[0];
  if (!best) {
    return undefined;
  }
  // A match borrowed from another language needs a look, and the Details panel names the language.
  if (best.matchKind === "fuzzy" || best.matchLocale !== undefined) {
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
