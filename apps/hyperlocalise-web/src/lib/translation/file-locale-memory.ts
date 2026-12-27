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
import { and, eq } from "drizzle-orm";
import { RetryableError } from "workflow";

import { db, schema } from "@/lib/database/client";
import type { MemoryMatchCheckpointMatch } from "@/lib/database/schema";
import { env } from "@/lib/env";
import {
  listAttachedProjectMemories,
  listAttachedProjectMemoryIds,
  type AttachedProjectMemories,
} from "@/lib/memory/ensure-default-native-project-memory";
import { captureAnalysis, MemoryScoreCache, rememberMemoryScores } from "@/lib/reporting/capture";
import type { MemoryMatch } from "@/lib/reporting/memory-match-index";
import {
  findBestMemoryMatches,
  MEMORY_MATCH_BUDGET_MS,
  memoryMatchChunkCount,
  MemoryMatchUnavailableError,
  memorySliceBoundaries,
} from "@/lib/reporting/memory-matches";
import {
  listSearchableFileTranslationMemoryIds,
  reuseFileTranslationMemoryEntries,
} from "@/lib/translation/file-memory";
import { EXACT_MEMORY_MATCH_SCORE } from "@/lib/translation/memory-match-score";
import { safeErrorLogFields } from "@/lib/safe-error-log-fields";

/**
 * How long the language's last step waits for fuzzy matching in all, so it ends within a workflow
 * step's 800 seconds with time left to record the analysis and fill strings. Matching planned to
 * take longer runs in parts first (`planFileLocaleMemory`).
 */
const FILE_LOCALE_MATCH_BUDGET_MS = 10 * 60_000;
/** The wait before a step retries matching that failed for a reason that may pass. */
const MATCH_RETRY_AFTER = "30s";

/**
 * What to do when the memory-match Lambda could not match: throw for the step to retry when that
 * may help and attempts remain, otherwise go on without fuzzy matches.
 */
function retryOrDegrade(error: MemoryMatchUnavailableError, retry: boolean | undefined) {
  if (retry && error.retryable) {
    throw new RetryableError(error.message, { retryAfter: MATCH_RETRY_AFTER });
  }
}

function sameMemories(left: readonly string[], right: readonly string[]) {
  if (left.length !== right.length) return false;
  const set = new Set(left);
  return right.every((id) => set.has(id));
}

/**
 * How many parts, each its own workflow step, a language's memory matching takes: more than one
 * only when the memory-match Lambda matches and the texts times the memory's slices are more than
 * one step can match in its time.
 */
export async function planFileLocaleMemory(input: {
  projectId: string;
  sourceLocale: string;
  targetLocale: string;
  textCount: number;
}): Promise<{ chunks: number }> {
  if (!env.MEMORY_MATCH_LAMBDA_FUNCTION || input.textCount === 0) return { chunks: 1 };
  const memoryIds = await listAttachedProjectMemoryIds(input.projectId);
  if (memoryIds.length === 0) return { chunks: 1 };
  const boundaries = await memorySliceBoundaries({
    memoryIds,
    sourceLocale: input.sourceLocale,
    targetLocale: input.targetLocale,
  });
  return { chunks: memoryMatchChunkCount(input.textCount, boundaries.length + 1) };
}

/**
 * Matches one part of a language's texts against the project's memory and keeps the matches for
 * `prepareFileLocaleMemory`. A part already kept is not matched again, so a retried step redoes
 * only its own part. When the memory cannot be matched and the step will not retry, the part is
 * kept as unavailable: the language then goes on without fuzzy matches.
 */
export async function matchFileLocaleMemoryChunk(input: {
  jobId: string;
  organizationId?: string;
  projectId: string;
  sourceLocale: string;
  targetLocale: string;
  chunk: number;
  chunkCount: number;
  texts: string[];
  retryMatchFailures?: boolean;
}): Promise<void> {
  const checkpoints = schema.memoryMatchCheckpoints;
  const where = and(
    eq(checkpoints.jobId, input.jobId),
    eq(checkpoints.targetLocale, input.targetLocale),
    eq(checkpoints.chunk, input.chunk),
    eq(checkpoints.chunkCount, input.chunkCount),
  );
  const [kept] = await db.select({ status: checkpoints.status }).from(checkpoints).where(where);
  if (kept) return;
  let status: "matched" | "unavailable" = "matched";
  let matches: MemoryMatchCheckpointMatch[] = [];
  try {
    const attached = await listAttachedProjectMemories(input.projectId);
    const best = await findBestMemoryMatches(
      {
        ...attached,
        sourceLocale: input.sourceLocale,
        targetLocale: input.targetLocale,
        organizationId: input.organizationId,
        projectId: input.projectId,
        jobId: input.jobId,
      },
      input.texts,
      { signal: AbortSignal.timeout(MEMORY_MATCH_BUDGET_MS) },
    );
    for (const [text, match] of best) {
      if (match.score > 0 && match.normalizedText) {
        matches.push([text, match.score, match.normalizedText]);
      }
    }
  } catch (error) {
    if (error instanceof MemoryMatchUnavailableError)
      retryOrDegrade(error, input.retryMatchFailures);
    else if (input.retryMatchFailures) throw error;
    console.warn("[file-translation-workflow] memory matching failed for a part", {
      jobId: input.jobId,
      targetLocale: input.targetLocale,
      chunk: input.chunk,
      ...safeErrorLogFields(error),
    });
    status = "unavailable";
    matches = [];
  }
  await db
    .insert(checkpoints)
    .values({
      jobId: input.jobId,
      targetLocale: input.targetLocale,
      chunk: input.chunk,
      chunkCount: input.chunkCount,
      status,
      matches,
    })
    .onConflictDoUpdate({
      target: [checkpoints.jobId, checkpoints.targetLocale, checkpoints.chunk],
      set: { chunkCount: input.chunkCount, status, matches },
    });
}

/**
 * The language's matches kept by its parts: every text's best match, "unavailable" when a part
 * could not match, or null when a part is missing.
 */
async function readMemoryMatchCheckpoints(
  input: { jobId: string; targetLocale: string },
  chunkCount: number,
  sourceTexts: readonly string[],
): Promise<Map<string, MemoryMatch> | "unavailable" | null> {
  const checkpoints = schema.memoryMatchCheckpoints;
  const rows = await db
    .select({ status: checkpoints.status, matches: checkpoints.matches })
    .from(checkpoints)
    .where(
      and(
        eq(checkpoints.jobId, input.jobId),
        eq(checkpoints.targetLocale, input.targetLocale),
        eq(checkpoints.chunkCount, chunkCount),
      ),
    );
  if (rows.length !== chunkCount) return null;
  if (rows.some((row) => row.status === "unavailable")) return "unavailable";
  const matches = new Map<string, MemoryMatch>(
    sourceTexts.map((text) => [text, { score: 0, normalizedText: null }]),
  );
  for (const row of rows) {
    for (const [text, score, normalizedText] of row.matches) {
      if (matches.has(text)) matches.set(text, { score, normalizedText });
    }
  }
  return matches;
}

/**
 * Prepares one language of a file job against the project's memory: records the job's match
 * analysis for Reports and, unless `reuseMemory` is off, fills strings from the memory. Both read
 * the memory through one matching pass when they search the same memories, so a large memory is
 * matched once per language instead of twice. With `matchedChunks`, that pass already ran in
 * parts (`matchFileLocaleMemoryChunk`), whose matches are read here and then deleted.
 */
export async function prepareFileLocaleMemory(
  input: PrepareFileLocaleMemoryInput,
): Promise<{ prefilled: Record<string, string>; scoresByKey: Record<string, number> }> {
  const result = await prepareLocale(input);
  if (input.matchedChunks) {
    const checkpoints = schema.memoryMatchCheckpoints;
    await db
      .delete(checkpoints)
      .where(
        and(eq(checkpoints.jobId, input.jobId), eq(checkpoints.targetLocale, input.targetLocale)),
      );
  }
  return result;
}

type PrepareFileLocaleMemoryInput = {
  organizationId: string;
  projectId: string;
  jobId: string;
  sourceLocale: string;
  targetLocale: string;
  sourceEntries: Record<string, string>;
  reuseMemory: boolean;
  /** The lowest match score reused, 50 to 100. Defaults to exact matches only. */
  memoryThreshold?: number;
  /**
   * When the memory-match Lambda fails for a reason that may pass (throttled, unreachable), throw
   * so the step retries. Off on the step's last attempt. Otherwise, and when the work ran out of
   * time or memory, the analysis records the strings without match bands and reuse fills exact
   * matches only, so a memory too large to match does not fail the job.
   */
  retryMatchFailures?: boolean;
  /** The parts the language's matching ran in, when it ran in parts before this step. */
  matchedChunks?: number;
  /**
   * Strings the project already has a translation of. Reports counted them when they were saved, so
   * they are not recorded as work for this job.
   */
  savedKeys?: readonly string[];
};

async function prepareLocale(
  input: PrepareFileLocaleMemoryInput,
): Promise<{ prefilled: Record<string, string>; scoresByKey: Record<string, number> }> {
  const scope = { sourceLocale: input.sourceLocale, targetLocale: input.targetLocale };
  // A file job's memory units are keyed by the string key they were translated under.
  const segmentContexts = Object.fromEntries(
    Object.keys(input.sourceEntries).map((key) => [key, { segmentKey: key }]),
  );
  const sourceTexts = [...new Set(Object.values(input.sourceEntries))];
  let attached: AttachedProjectMemories = { memoryIds: [], penalties: {} };
  let matches: Map<string, MemoryMatch> | null = null;
  let matchingUnavailable = false;
  const signal = AbortSignal.timeout(FILE_LOCALE_MATCH_BUDGET_MS);
  try {
    attached = await listAttachedProjectMemories(input.projectId);
    const kept = input.matchedChunks
      ? await readMemoryMatchCheckpoints(input, input.matchedChunks, sourceTexts)
      : null;
    if (kept === "unavailable") matchingUnavailable = true;
    else if (kept) matches = kept;
    else {
      if (input.matchedChunks) {
        console.warn("[file-translation-workflow] memory match parts missing; matching again", {
          jobId: input.jobId,
          targetLocale: input.targetLocale,
        });
      }
      matches = await findBestMemoryMatches(
        {
          ...scope,
          ...attached,
          organizationId: input.organizationId,
          projectId: input.projectId,
          jobId: input.jobId,
        },
        sourceTexts,
        { signal },
      );
    }
  } catch (error) {
    if (error instanceof MemoryMatchUnavailableError) {
      retryOrDegrade(error, input.retryMatchFailures);
      matchingUnavailable = true;
    }
    // The analysis records the strings without match bands, as it does when it cannot read the
    // memory itself; reuse below reads the memory again and fails the step if it still cannot.
    console.warn("[file-translation-workflow] memory matching failed", {
      jobId: input.jobId,
      targetLocale: input.targetLocale,
      ...safeErrorLogFields(error),
    });
  }

  const memoryCache = new MemoryScoreCache();
  if (matches) {
    rememberMemoryScores(
      memoryCache,
      { ...scope, ...attached },
      new Map([...matches].map(([text, match]) => [text, match.score])),
    );
  }
  const savedKeys = new Set(input.savedKeys ?? []);
  await captureAnalysis(
    {
      organizationId: input.organizationId,
      projectId: input.projectId,
      jobId: input.jobId,
      sourceLocale: input.sourceLocale,
      targetLocale: input.targetLocale,
      // A blank string is never translated, so it is no work either.
      sourceEntries: Object.fromEntries(
        Object.entries(input.sourceEntries).filter(
          ([key, sourceText]) => sourceText.trim() && !savedKeys.has(key),
        ),
      ),
      segmentContexts,
      savedSegmentIds: input.savedKeys,
    },
    // Matching again would fail the same way.
    { memoryCache, withoutMemory: matchingUnavailable },
  );

  if (!input.reuseMemory) return { prefilled: {}, scoresByKey: {} };
  const threshold = input.memoryThreshold ?? EXACT_MEMORY_MATCH_SCORE;
  let fuzzyMatches: Map<string, MemoryMatch> | undefined;
  // Matching again for reuse would fail the same way: reuse fills exact matches only.
  if (matchingUnavailable) fuzzyMatches = new Map();
  else if (matches && threshold < EXACT_MEMORY_MATCH_SCORE) {
    const searchableIds = await listSearchableFileTranslationMemoryIds(input.projectId);
    // Reuse may search fewer memories than the analysis scores (an inactive one, say); then the
    // shared matches could point at an entry it must not use, so it matches on its own.
    if (sameMemories(searchableIds, attached.memoryIds)) {
      fuzzyMatches = new Map(
        [...matches].filter(([, match]) => match.normalizedText && match.score >= threshold),
      );
    }
  }
  const reuse = {
    organizationId: input.organizationId,
    projectId: input.projectId,
    jobId: input.jobId,
    sourceLocale: input.sourceLocale,
    targetLocale: input.targetLocale,
    sourceEntries: input.sourceEntries,
    sourceContexts: segmentContexts,
    memoryThreshold: input.memoryThreshold,
    fuzzyMatches,
    signal,
  };
  try {
    const { prefilled, scoresByKey } = await reuseFileTranslationMemoryEntries(reuse);
    return { prefilled, scoresByKey };
  } catch (error) {
    // Reuse matched on its own (it searches other memories) and could not.
    if (!(error instanceof MemoryMatchUnavailableError)) throw error;
    retryOrDegrade(error, input.retryMatchFailures);
    console.warn("[file-translation-workflow] memory reuse matching failed", {
      jobId: input.jobId,
      targetLocale: input.targetLocale,
      code: error.code,
    });
    const { prefilled, scoresByKey } = await reuseFileTranslationMemoryEntries({
      ...reuse,
      fuzzyMatches: new Map(),
    });
    return { prefilled, scoresByKey };
  }
}
