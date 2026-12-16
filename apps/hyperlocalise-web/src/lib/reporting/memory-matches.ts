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
import { and, asc, eq, gt, inArray } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import {
  type MemoryMatch,
  MemoryMatchIndex,
  MemorySourceScan,
} from "@/lib/reporting/memory-match-index";

/**
 * Memory entries loaded and indexed at a time. A larger memory is scored one slice after another,
 * keeping each string's best score, so the scores are the same as for the memory loaded whole.
 * The index takes about 0.5 MB per 1,000 sentence-length entries (English or Japanese), about
 * 2.5 MB for paragraphs, and 5 to 10 MB for long document sections or text with very many distinct
 * character pairs: at most about 250 MB a slice. A small file job prepares several languages in
 * one function, each with its own slice, so slices stay well under a 2 GB function together.
 * Smaller slices cost more time per string (about 1.5x at 50,000 entries than at 300,000, and more
 * again at this size).
 */
export const MEMORY_SLICE_ENTRIES = 25_000;
/**
 * Below this many strings a plain scan of the entries per string is cheaper than building the
 * index: building costs about as much as two or three scans over the same entries.
 */
const MEMORY_INDEX_MIN_QUERIES = 4;

/** The memories and locale pair matched against. */
export type MemoryScope = { memoryIds: string[]; sourceLocale: string; targetLocale: string };

export type LoadedMemory = {
  key: string;
  sources: string[];
  scan?: MemorySourceScan;
  index?: MemoryMatchIndex;
};

/**
 * Keeps what a run has already worked out, so groups of saves that share a memory load it once:
 * the last memory loaded (one at a time, and only one that fits in a single slice, to bound memory
 * use) and every score computed, so a memory scored in slices is not reloaded for each group.
 */
export class MemoryScoreCache {
  loaded: LoadedMemory | null = null;
  readonly scores = new Map<string, number>();
}

/** Identifies a scope regardless of the order its memories are listed in. */
export function memoryScopeKey(scope: MemoryScope): string {
  return [[...scope.memoryIds].sort().join(","), scope.sourceLocale, scope.targetLocale].join("|");
}

function approvedEntries(scope: MemoryScope) {
  return and(
    inArray(schema.memoryEntries.memoryId, scope.memoryIds),
    eq(schema.memoryEntries.sourceLocale, scope.sourceLocale),
    eq(schema.memoryEntries.targetLocale, scope.targetLocale),
    eq(schema.memoryEntries.reviewStatus, "approved"),
  );
}

function keepBest(best: Map<string, MemoryMatch>, text: string, match: MemoryMatch) {
  if (match.score > best.get(text)!.score) best.set(text, match);
}

function scoreLoaded(memory: LoadedMemory, texts: string[], best: Map<string, MemoryMatch>) {
  const scorer =
    texts.length < MEMORY_INDEX_MIN_QUERIES
      ? (memory.scan ??= new MemorySourceScan(memory.sources))
      : (memory.index ??= new MemoryMatchIndex(memory.sources));
  for (const text of texts) keepBest(best, text, scorer.bestMatch(text));
}

/**
 * The closest approved entry to each source text, as Reports scores match bands (`memoryMatchScore`),
 * with the normalized entry text that reached it. The locale pair's entries are loaded and matched
 * in memory a slice at a time, so a large memory is never held whole.
 */
export async function findBestMemoryMatches(
  scope: MemoryScope,
  sourceTexts: readonly string[],
  options: { sliceEntries?: number; cache?: MemoryScoreCache } = {},
): Promise<Map<string, MemoryMatch>> {
  const texts = [...new Set(sourceTexts)];
  const best = new Map<string, MemoryMatch>(
    texts.map((text) => [text, { score: 0, normalizedText: null }]),
  );
  if (scope.memoryIds.length === 0 || texts.length === 0) return best;
  const key = memoryScopeKey(scope);
  if (options.cache?.loaded?.key === key) {
    scoreLoaded(options.cache.loaded, texts, best);
    return best;
  }
  const sliceEntries = options.sliceEntries ?? MEMORY_SLICE_ENTRIES;
  await scoreInSlices(scope, texts, best, { sliceEntries, key, cache: options.cache });
  return best;
}

/**
 * Loads the scope's entries a slice at a time and matches every text against each slice, so a
 * large memory is never held whole.
 */
async function scoreInSlices(
  scope: MemoryScope,
  texts: string[],
  best: Map<string, MemoryMatch>,
  options: { sliceEntries: number; key: string; cache?: MemoryScoreCache },
) {
  let after: string | undefined;
  for (;;) {
    const rows = await db
      .select({ id: schema.memoryEntries.id, source: schema.memoryEntries.sourceText })
      .from(schema.memoryEntries)
      .where(and(approvedEntries(scope), after ? gt(schema.memoryEntries.id, after) : undefined))
      .orderBy(asc(schema.memoryEntries.id))
      .limit(options.sliceEntries);
    const memory: LoadedMemory = { key: options.key, sources: rows.map((row) => row.source) };
    if (memory.sources.length > 0) scoreLoaded(memory, texts, best);
    if (rows.length < options.sliceEntries) {
      if (after === undefined && options.cache) options.cache.loaded = memory;
      return;
    }
    after = rows[rows.length - 1]!.id;
  }
}
