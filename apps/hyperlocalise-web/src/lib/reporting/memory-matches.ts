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
import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import { createLogger } from "@/lib/log";
import { isErr } from "@/lib/primitives/result/results";
import {
  type MemoryMatch,
  MemoryMatchIndex,
  MemorySourceScan,
} from "@/lib/reporting/memory-match-index";
import {
  invokeMemoryMatchLambda,
  memoryMatchLambdaBatches,
  type MemoryMatchLambdaError,
  type MemoryMatchLogContext,
} from "@/lib/reporting/memory-match-lambda";
import {
  EXACT_MEMORY_MATCH_SCORE,
  penalizedMemoryMatchScore,
} from "@/lib/translation/memory-match-score";
import {
  isMemoryLookupSized,
  normalizeTranslationMemorySourceText,
} from "@/lib/translation/normalizeTranslationMemorySourceText";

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
/** Normalized texts looked up in one query by the exact pass. */
const EXACT_LOOKUP_BATCH = 500;
/**
 * When the Lambda cannot match, at most this many texts are matched here instead: a few texts cost
 * little time, and memory stays one slice. More fail with `MemoryMatchUnavailableError`.
 */
export const IN_PROCESS_FALLBACK_TEXTS = 100;
/**
 * Lambda invocations in flight at once for one call. Each reads and indexes only its own range of
 * slices, so more at once costs no extra work, only Lambda concurrency and database connections.
 */
export const MEMORY_MATCH_LAMBDA_CONCURRENCY = 16;
/**
 * Slices times texts one invocation matches: about a minute on the Lambda (about 1.3 ms per text
 * per 50,000-entry slice on one core, with about two cores). Few texts get more slices per
 * invocation, up to `MAX_SLICES_PER_INVOCATION`, so building indexes and reading entries stays a
 * small share of the work.
 */
const SLICE_TEXTS_PER_INVOCATION = 60_000;
const MAX_SLICES_PER_INVOCATION = 40;
/**
 * Slices times texts one workflow step can match within its time, at about half the rate
 * `MEMORY_MATCH_LAMBDA_CONCURRENCY` invocations reach. More work is split across steps
 * (`memoryMatchChunkCount`).
 */
export const MEMORY_MATCH_STEP_SLICE_TEXTS = 6_000_000;
/** Attempts of an invocation that failed in a way that may pass (throttled, a fault). */
const INVOCATION_ATTEMPTS = 3;
const INVOCATION_RETRY_DELAY_MS = 5_000;
/**
 * The longest one call waits for the Lambda unless the caller passes its own signal: within a
 * workflow step's 800 seconds, leaving time to record and reuse what it found.
 */
export const MEMORY_MATCH_BUDGET_MS = 11 * 60_000;

const logger = createLogger("memory-matches");

/** The memories and locale pair matched against, and who for, which changes no score. */
export type MemoryScope = {
  memoryIds: string[];
  sourceLocale: string;
  targetLocale: string;
  /** Points taken off the scores of a memory's entries, by memory id. Missing, a memory has none. */
  penalties?: Readonly<Record<string, number>>;
} & MemoryMatchLogContext;

/** Why the memory could not be matched; see `MemoryMatchLambdaError`. */
export type MemoryMatchUnavailableCode = MemoryMatchLambdaError["code"];

/**
 * The memory-match Lambda could not match texts too many to match in this process instead: that
 * would bring back the out-of-memory risk the Lambda removes. `retryable` says whether trying
 * again later may help (throttled, unreachable, a fault); when the work ran out of time or memory,
 * one text's match was too large to return, or the Lambda refused the request, the same work would
 * fail the same way.
 */
export class MemoryMatchUnavailableError extends Error {
  readonly code: MemoryMatchUnavailableCode;
  readonly retryable: boolean;

  constructor(code: MemoryMatchUnavailableCode) {
    super(`memory matching unavailable: ${code}`);
    this.name = "MemoryMatchUnavailableError";
    this.code = code;
    this.retryable = !NOT_RETRYABLE.has(code);
  }
}

const NOT_RETRYABLE = new Set<MemoryMatchUnavailableCode>([
  "lambda_timed_out",
  "lambda_out_of_memory",
  "lambda_payload_too_large",
  "lambda_invalid_request",
]);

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
  const memories = scope.memoryIds.map((id) => {
    const penalty = scope.penalties?.[id] ?? 0;
    return penalty > 0 ? `${id}-${penalty}` : id;
  });
  return [memories.sort().join(","), scope.sourceLocale, scope.targetLocale].join("|");
}

/** The scope split by match penalty, lowest first: one scope when no memory has a penalty. */
function scopesByPenalty(scope: MemoryScope): { penalty: number; scope: MemoryScope }[] {
  const groups = new Map<number, string[]>();
  for (const id of scope.memoryIds) {
    const penalty = scope.penalties?.[id] ?? 0;
    groups.set(penalty, [...(groups.get(penalty) ?? []), id]);
  }
  return [...groups]
    .toSorted(([left], [right]) => left - right)
    .map(([penalty, memoryIds]) => ({
      penalty,
      scope: { ...scope, memoryIds, penalties: undefined },
    }));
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
 * with the normalized entry text that reached it. Texts the memory holds, exactly or once
 * normalized, are found through the index first (100 and 99, the best scores there are); only the
 * rest are matched against the whole memory, in the memory-match Lambda when one is configured,
 * otherwise here a slice at a time, so a large memory is never held whole.
 *
 * Memories with a match penalty are matched after the others, one group per penalty, and their
 * scores lowered by it. On a tie the lower penalty wins.
 *
 * Throws `MemoryMatchUnavailableError` when the Lambda could not match more texts than this
 * process may match instead, or ran past `signal` (by default `MEMORY_MATCH_BUDGET_MS`).
 */
export async function findBestMemoryMatches(
  scope: MemoryScope,
  sourceTexts: readonly string[],
  options: FindMatchesOptions = {},
): Promise<Map<string, MemoryMatch>> {
  const texts = [...new Set(sourceTexts)];
  const best = new Map<string, MemoryMatch>(
    texts.map((text) => [text, { score: 0, normalizedText: null }]),
  );
  // One time budget for all the groups together.
  const signal = options.signal ?? AbortSignal.timeout(MEMORY_MATCH_BUDGET_MS);
  for (const group of scopesByPenalty(scope)) {
    // A text whose match already beats an exact one from this group cannot improve.
    const highest = penalizedMemoryMatchScore(EXACT_MEMORY_MATCH_SCORE, group.penalty);
    const open = texts.filter((text) => best.get(text)!.score < highest);
    if (open.length === 0) break;
    const matches = await findBestUnpenalizedMatches(group.scope, open, { ...options, signal });
    for (const [text, match] of matches) {
      const score = penalizedMemoryMatchScore(match.score, group.penalty);
      if (score > 0) keepBest(best, text, { ...match, score });
    }
  }
  return best;
}

type FindMatchesOptions = {
  sliceEntries?: number;
  cache?: MemoryScoreCache;
  signal?: AbortSignal;
};

/** `findBestMemoryMatches` for memories that share one penalty, before it is taken off. */
async function findBestUnpenalizedMatches(
  scope: MemoryScope,
  sourceTexts: readonly string[],
  options: FindMatchesOptions,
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
  const remaining = await matchExactly(scope, texts, best);
  if (remaining.length === 0) return best;
  const lambdaFunction = env.MEMORY_MATCH_LAMBDA_FUNCTION;
  if (lambdaFunction) {
    const signal = options.signal ?? AbortSignal.timeout(MEMORY_MATCH_BUDGET_MS);
    // A few texts are cheaper to match here than to wait to try the Lambda again.
    const attempts = remaining.length > IN_PROCESS_FALLBACK_TEXTS ? INVOCATION_ATTEMPTS : 1;
    const failure = await scoreInLambda(lambdaFunction, scope, remaining, best, {
      signal,
      attempts,
    });
    if (!failure) return best;
    // Out of time leaves none to match here either.
    if (failure === "lambda_timed_out" || remaining.length > IN_PROCESS_FALLBACK_TEXTS) {
      throw new MemoryMatchUnavailableError(failure);
    }
  }
  const sliceEntries = options.sliceEntries ?? MEMORY_SLICE_ENTRIES;
  await scoreInSlices(scope, remaining, best, { sliceEntries, key, cache: options.cache });
  return best;
}

/**
 * Scores the texts the memory holds exactly (100) or that equal an entry once normalized (99)
 * through the unique index on normalized source text, and returns the texts it did not score.
 * These are the scores whole-memory matching gives them, as nothing beats an identical entry,
 * with that entry's normalized text. The entry's text is normalized again here, so a stored
 * normalized text that disagrees with `normalizeTranslationMemorySourceText` is not trusted.
 */
async function matchExactly(
  scope: MemoryScope,
  texts: string[],
  best: Map<string, MemoryMatch>,
): Promise<string[]> {
  const remaining: string[] = [];
  const textsByNormalized = new Map<string, string[]>();
  for (const text of texts) {
    const normalized = normalizeTranslationMemorySourceText(text);
    if (normalized.length === 0 || !isMemoryLookupSized(normalized)) {
      remaining.push(text);
      continue;
    }
    const group = textsByNormalized.get(normalized);
    if (group) group.push(text);
    else textsByNormalized.set(normalized, [text]);
  }
  const normalizedTexts = [...textsByNormalized.keys()];
  for (let start = 0; start < normalizedTexts.length; start += EXACT_LOOKUP_BATCH) {
    const batch = normalizedTexts.slice(start, start + EXACT_LOOKUP_BATCH);
    const rows = await db
      .select({ source: schema.memoryEntries.sourceText })
      .from(schema.memoryEntries)
      .where(
        and(approvedEntries(scope), inArray(schema.memoryEntries.normalizedSourceText, batch)),
      );
    const sourcesByNormalized = new Map<string, Set<string>>();
    for (const { source } of rows) {
      const normalized = normalizeTranslationMemorySourceText(source);
      const sources = sourcesByNormalized.get(normalized);
      if (sources) sources.add(source);
      else sourcesByNormalized.set(normalized, new Set([source]));
    }
    for (const normalized of batch) {
      const sources = sourcesByNormalized.get(normalized);
      for (const text of textsByNormalized.get(normalized)!) {
        if (!sources) remaining.push(text);
        else best.set(text, { score: sources.has(text) ? 100 : 99, normalizedText: normalized });
      }
    }
  }
  return remaining;
}

/**
 * The id of the last entry of each slice but the final one, in id order: the slices the scope is
 * matched in (`MEMORY_SLICE_ENTRIES` entries each). One read of the scope's ids.
 */
export async function memorySliceBoundaries(
  scope: MemoryScope,
  sliceEntries = MEMORY_SLICE_ENTRIES,
): Promise<string[]> {
  if (scope.memoryIds.length === 0) return [];
  const memoryIds = sql.join(
    scope.memoryIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  const result = await db.execute<{ id: string }>(sql`
    select id from (
      select id::text as id, row_number() over (order by id) as position, count(*) over () as total
      from memory_entries
      where memory_id in (${memoryIds}) and source_locale = ${scope.sourceLocale}
        and target_locale = ${scope.targetLocale} and review_status = 'approved'
    ) entries
    where position % ${sliceEntries} = 0 and position < total
    order by position`);
  return result.rows.map((row) => row.id);
}

/**
 * How many workflow steps matching this many texts against this many slices takes, each within
 * `MEMORY_MATCH_STEP_SLICE_TEXTS`.
 */
export function memoryMatchChunkCount(textCount: number, sliceCount: number): number {
  return Math.max(1, Math.ceil((textCount * sliceCount) / MEMORY_MATCH_STEP_SLICE_TEXTS));
}

/** One invocation's work: texts against the slices `first` to `last` (indexes into the plan). */
type Invocation = { texts: string[]; first: number; last: number; attempt: number };

/** The invocations for a batch of texts: its slices in ranges sized by how many texts it holds. */
function invocationsFor(texts: string[], sliceCount: number): Invocation[] {
  const perInvocation = Math.min(
    MAX_SLICES_PER_INVOCATION,
    Math.max(1, Math.floor(SLICE_TEXTS_PER_INVOCATION / texts.length)),
  );
  const invocations: Invocation[] = [];
  for (let first = 0; first < sliceCount; first += perInvocation) {
    invocations.push({
      texts,
      first,
      last: Math.min(sliceCount, first + perInvocation) - 1,
      attempt: 1,
    });
  }
  return invocations;
}

/** Splits an invocation in two: by slices when it has several, otherwise by texts. */
function splitInvocation(invocation: Invocation): Invocation[] | null {
  const { texts, first, last } = invocation;
  if (last > first) {
    const middle = first + Math.floor((last - first) / 2);
    return [
      { texts, first, last: middle, attempt: 1 },
      { texts, first: middle + 1, last, attempt: 1 },
    ];
  }
  if (texts.length > 1) {
    const half = Math.ceil(texts.length / 2);
    return [
      { texts: texts.slice(0, half), first, last, attempt: 1 },
      { texts: texts.slice(half), first, last, attempt: 1 },
    ];
  }
  return null;
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done, { once: true });
  });
}

/**
 * Has the memory-match Lambda match the texts. The scope's slices are planned once; each
 * invocation matches a batch of texts against a range of them, reading and indexing only that
 * range, `MEMORY_MATCH_LAMBDA_CONCURRENCY` at a time. Each text keeps its best match, an earlier
 * slice keeping a tie, as matching the slices one after another does, so the scores are the same.
 *
 * An invocation that was throttled or failed is tried again after a pause; one that ran out of
 * time or memory, or whose payload was too large, is split in two (by slices, then texts) and
 * each half sent instead, so only that invocation's work is redone. Returns null once `best`
 * holds every text's match, otherwise the failure that could not be worked around, leaving `best`
 * as it was and cancelling the invocations still running.
 */
async function scoreInLambda(
  functionName: string,
  scope: MemoryScope,
  texts: string[],
  best: Map<string, MemoryMatch>,
  options: { signal: AbortSignal; attempts: number },
): Promise<MemoryMatchUnavailableCode | null> {
  const { signal, attempts } = options;
  const boundaries = await memorySliceBoundaries(scope);
  const sliceCount = boundaries.length + 1;
  const found = new Map<string, MemoryMatch & { slice: number }>();
  const queue = memoryMatchLambdaBatches(texts).flatMap((batch) =>
    invocationsFor(batch, sliceCount),
  );
  const cancel = new AbortController();
  const callSignal = AbortSignal.any([signal, cancel.signal]);
  let failure = null as MemoryMatchLambdaError | null;
  let invocations = 0;

  const keep = (text: string, match: MemoryMatch, slice: number) => {
    const current = found.get(text);
    if (
      !current ||
      match.score > current.score ||
      (match.score === current.score && match.score > 0 && slice < current.slice)
    ) {
      found.set(text, { ...match, slice });
    }
  };

  const run = async (invocation: Invocation): Promise<Invocation[]> => {
    invocations += 1;
    const result = await invokeMemoryMatchLambda(
      functionName,
      {
        memoryIds: scope.memoryIds,
        sourceLocale: scope.sourceLocale,
        targetLocale: scope.targetLocale,
        sourceTexts: invocation.texts,
        organizationId: scope.organizationId,
        projectId: scope.projectId,
        jobId: scope.jobId,
        ...(invocation.first > 0 ? { afterId: boundaries[invocation.first - 1] } : {}),
        ...(invocation.last < boundaries.length ? { throughId: boundaries[invocation.last] } : {}),
      },
      { signal: callSignal },
    );
    if (!isErr(result)) {
      invocation.texts.forEach((text, i) => keep(text, result.value[i]!, invocation.first));
      return [];
    }
    const { code } = result.error;
    if (callSignal.aborted) {
      failure ??= { code: "lambda_timed_out" };
      return [];
    }
    if (
      code === "lambda_timed_out" ||
      code === "lambda_out_of_memory" ||
      code === "lambda_payload_too_large"
    ) {
      const halves = splitInvocation(invocation);
      if (halves) return halves;
    } else if (
      code !== "lambda_invoke_failed" &&
      code !== "lambda_invalid_request" &&
      invocation.attempt < attempts
    ) {
      // Throttled or a fault: the SDK already retried a failed call itself.
      await delay(INVOCATION_RETRY_DELAY_MS * invocation.attempt, callSignal);
      return [{ ...invocation, attempt: invocation.attempt + 1 }];
    }
    failure ??= result.error;
    return [];
  };

  await new Promise<void>((resolve) => {
    let inFlight = 0;
    const pump = () => {
      while (!failure && inFlight < MEMORY_MATCH_LAMBDA_CONCURRENCY && queue.length > 0) {
        const invocation = queue.shift()!;
        inFlight += 1;
        void run(invocation)
          .catch((cause: unknown): Invocation[] => {
            failure ??= { code: "lambda_invoke_failed", cause };
            return [];
          })
          .then((next) => {
            inFlight -= 1;
            queue.push(...next);
            if (failure) cancel.abort();
            pump();
          });
      }
      if (inFlight === 0 && (failure || queue.length === 0)) resolve();
    };
    pump();
  });

  if (failure) {
    logger.warn(
      {
        code: failure.code,
        ...(failure.code === "lambda_function_error"
          ? { functionError: failure.functionError, errorType: failure.errorType }
          : {}),
        ...(failure.code === "lambda_invoke_failed" ? { err: failure.cause } : {}),
        texts: texts.length,
        slices: sliceCount,
        invocations,
        memories: scope.memoryIds.length,
      },
      "memory-match Lambda failed",
    );
    return failure.code;
  }
  for (const [text, { score, normalizedText }] of found) best.set(text, { score, normalizedText });
  return null;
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
