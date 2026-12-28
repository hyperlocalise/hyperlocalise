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
/** Scores of a memory match in percent, both ends included. A missing end is open. */
export type MemoryMatchRange = { from?: number; to?: number };

/** The lowest score a job fills a string with, and the score of an exact match in context. */
export const LOWEST_MEMORY_MATCH = 50;
export const HIGHEST_MEMORY_MATCH = 101;

/** The bands that Match analysis and Reports have, the closest first. */
export const MEMORY_MATCH_BANDS = {
  "101": { from: 101, to: 101 },
  "100": { from: 100, to: 100 },
  "95-99": { from: 95, to: 99 },
  "85-94": { from: 85, to: 94 },
  "75-84": { from: 75, to: 84 },
  "50-74": { from: 50, to: 74 },
} as const satisfies Record<string, MemoryMatchRange>;
export type MemoryMatchBand = keyof typeof MEMORY_MATCH_BANDS;
export const MEMORY_MATCH_BAND_ORDER = [
  "101",
  "100",
  "95-99",
  "85-94",
  "75-84",
  "50-74",
] as const satisfies readonly MemoryMatchBand[];

/** Stands for scores someone typed that are none of the bands. */
export const CUSTOM_MEMORY_MATCH_VALUE = "custom";

export function memoryMatchRange(filter: {
  memoryMatchFrom?: number;
  memoryMatchTo?: number;
}): MemoryMatchRange {
  return { from: filter.memoryMatchFrom, to: filter.memoryMatchTo };
}

/** The selected value of the field: a band, `CUSTOM_MEMORY_MATCH_VALUE`, or none. */
export function selectedMemoryMatchBand({ from, to }: MemoryMatchRange): string[] {
  if (!from && !to) return [];
  const band = MEMORY_MATCH_BAND_ORDER.find(
    (it) => MEMORY_MATCH_BANDS[it].from === from && MEMORY_MATCH_BANDS[it].to === to,
  );
  return [band ?? CUSTOM_MEMORY_MATCH_VALUE];
}

export function memoryMatchBandRange(value: string): MemoryMatchRange {
  const band = MEMORY_MATCH_BAND_ORDER.find((it) => it === value);
  return band ? MEMORY_MATCH_BANDS[band] : {};
}

/** A score as someone typed it: undefined for none, null for what is no score yet, such as "8". */
export function parseMemoryMatchScore(typed: string): number | undefined | null {
  const text = typed.trim();
  if (!text) return undefined;
  const score = /^\d{1,3}$/.test(text) ? Number(text) : Number.NaN;
  return score >= LOWEST_MEMORY_MATCH && score <= HIGHEST_MEMORY_MATCH ? score : null;
}

/** The scores typed in the two fields, whichever holds the lower one, or null for no range yet. */
export function parseMemoryMatchRange(typed: {
  from: string;
  to: string;
}): MemoryMatchRange | null {
  const from = parseMemoryMatchScore(typed.from);
  const to = parseMemoryMatchScore(typed.to);
  if (from === null || to === null) return null;
  return from && to && from > to ? { from: to, to: from } : { from, to };
}
