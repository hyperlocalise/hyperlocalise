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
import { fuzzyScore } from "@ui-sdk/core/text-match";

/**
 * Below this, a word's letters only match scattered across the text, which reads as a wrong result.
 */
const MIN_SCORE = 0.55;
const KEYWORD_WEIGHT = 0.95;
/** Every word matched, but apart or in another order ("lee anna"). */
const SPLIT_WORDS_WEIGHT = 0.7;

export type SearchableItem = { label: string; keywords?: readonly string[] };

function bestScore({ label, keywords = [] }: SearchableItem, text: string) {
  const score = Math.max(
    fuzzyScore(label, text),
    ...keywords.map((keyword) => fuzzyScore(keyword, text) * KEYWORD_WEIGHT),
  );
  return score >= MIN_SCORE ? score : 0;
}

/**
 * How well a row of a picker matches the typed text, from 0 (hidden) to 1. Case and accents don't
 * matter, and words may come in any order.
 */
export function scoreSearchItem(item: SearchableItem, query: string): number {
  const text = query.trim();
  const whole = bestScore(item, text);
  if (whole > 0) {
    return whole;
  }
  const words = text.split(/\s+/);
  return Math.min(...words.map((word) => bestScore(item, word))) * SPLIT_WORDS_WEIGHT;
}

/** Sorts rows, or groups of rows by their best row. Equal matches keep their order. */
export function rankSearchItems<T extends { search: SearchableItem | readonly SearchableItem[] }>(
  rows: readonly T[],
  query: string,
): readonly T[] {
  if (!query.trim()) {
    return rows;
  }
  return rows
    .map((row) => ({
      row,
      score: Math.max(0, ...[row.search].flat().map((item) => scoreSearchItem(item, query))),
    }))
    .sort((a, b) => b.score - a.score)
    .map(({ row }) => row);
}
