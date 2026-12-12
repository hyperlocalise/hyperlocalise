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
import { listAttachedProjectMemoryIds } from "@/lib/memory/ensure-default-native-project-memory";
import { captureAnalysis, MemoryScoreCache, rememberMemoryScores } from "@/lib/reporting/capture";
import type { MemoryMatch } from "@/lib/reporting/memory-match-index";
import { findBestMemoryMatches } from "@/lib/reporting/memory-matches";
import {
  listSearchableFileTranslationMemoryIds,
  reuseFileTranslationMemoryEntries,
} from "@/lib/translation/file-memory";
import { EXACT_MEMORY_MATCH_SCORE } from "@/lib/translation/memory-match-score";

function sameMemories(left: readonly string[], right: readonly string[]) {
  if (left.length !== right.length) return false;
  const set = new Set(left);
  return right.every((id) => set.has(id));
}

/**
 * Prepares one language of a file job against the project's memory: records the job's match
 * analysis for Reports and, unless `reuseMemory` is off, fills strings from the memory. Both read
 * the memory through one matching pass when they search the same memories, so a large memory is
 * matched once per language instead of twice.
 */
export async function prepareFileLocaleMemory(input: {
  organizationId: string;
  projectId: string;
  jobId: string;
  sourceLocale: string;
  targetLocale: string;
  sourceEntries: Record<string, string>;
  reuseMemory: boolean;
  /** The lowest match score reused, 50 to 100. Defaults to exact matches only. */
  memoryThreshold?: number;
}): Promise<{ prefilled: Record<string, string>; scoresByKey: Record<string, number> }> {
  const scope = { sourceLocale: input.sourceLocale, targetLocale: input.targetLocale };
  // A file job's memory units are keyed by the string key they were translated under.
  const segmentContexts = Object.fromEntries(
    Object.keys(input.sourceEntries).map((key) => [key, { segmentKey: key }]),
  );
  const sourceTexts = [...new Set(Object.values(input.sourceEntries))];
  let attachedIds: string[] = [];
  let matches: Map<string, MemoryMatch> | null = null;
  try {
    attachedIds = await listAttachedProjectMemoryIds(input.projectId);
    matches = await findBestMemoryMatches({ ...scope, memoryIds: attachedIds }, sourceTexts);
  } catch (error) {
    // The analysis records the strings without match bands, as it does when it cannot read the
    // memory itself; reuse below reads the memory again and fails the step if it still cannot.
    console.warn("[file-translation-workflow] memory matching failed", {
      jobId: input.jobId,
      targetLocale: input.targetLocale,
      error,
    });
  }

  const memoryCache = new MemoryScoreCache();
  if (matches) {
    rememberMemoryScores(
      memoryCache,
      { ...scope, memoryIds: attachedIds },
      new Map([...matches].map(([text, match]) => [text, match.score])),
    );
  }
  await captureAnalysis(
    {
      organizationId: input.organizationId,
      projectId: input.projectId,
      jobId: input.jobId,
      sourceLocale: input.sourceLocale,
      targetLocale: input.targetLocale,
      sourceEntries: input.sourceEntries,
      segmentContexts,
    },
    { memoryCache },
  );

  if (!input.reuseMemory) return { prefilled: {}, scoresByKey: {} };
  const threshold = input.memoryThreshold ?? EXACT_MEMORY_MATCH_SCORE;
  let fuzzyMatches: Map<string, MemoryMatch> | undefined;
  if (matches && threshold < EXACT_MEMORY_MATCH_SCORE) {
    const searchableIds = await listSearchableFileTranslationMemoryIds(input.projectId);
    // Reuse may search fewer memories than the analysis scores (an inactive one, say); then the
    // shared matches could point at an entry it must not use, so it matches on its own.
    if (sameMemories(searchableIds, attachedIds)) {
      fuzzyMatches = new Map(
        [...matches].filter(([, match]) => match.normalizedText && match.score >= threshold),
      );
    }
  }
  const { prefilled, scoresByKey } = await reuseFileTranslationMemoryEntries({
    projectId: input.projectId,
    sourceLocale: input.sourceLocale,
    targetLocale: input.targetLocale,
    sourceEntries: input.sourceEntries,
    sourceContexts: segmentContexts,
    memoryThreshold: input.memoryThreshold,
    fuzzyMatches,
  });
  return { prefilled, scoresByKey };
}
