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

/**
 * The score of an exact memory match: the memory holds exactly this source text. Fuzzy matches
 * score at most 99 (`memoryMatchScore` in `lib/reporting/memory-match-index.ts`).
 */
export const EXACT_MEMORY_MATCH_SCORE = 100;

/**
 * The score of an in-context memory match: an exact match whose unit was translated under the same
 * string key and context note (`memory_entries.context_key`), so a homograph's other sense cannot
 * reach it.
 */
export const IN_CONTEXT_MEMORY_MATCH_SCORE = 101;

/**
 * Whether a memory match is one pre-translation may confirm without a person: an exact or
 * in-context match, never a fuzzy one.
 */
export function isConfirmableMemoryMatchScore(score: number): boolean {
  return score === EXACT_MEMORY_MATCH_SCORE || score === IN_CONTEXT_MEMORY_MATCH_SCORE;
}

/**
 * The score of a match from a memory with a match penalty (`project_memories.match_penalty`), in
 * percentage points. The penalty comes off an exact score at most, so a match with any penalty is
 * never exact or in context, and so never confirmed without a person. Keep it in step with
 * PenalizedMatchScore in internal/i18n/memoryinterchange/match_score.go.
 */
export function penalizedMemoryMatchScore(score: number, penalty: number): number {
  if (penalty <= 0) return score;
  return Math.max(0, Math.min(score, EXACT_MEMORY_MATCH_SCORE) - penalty);
}
