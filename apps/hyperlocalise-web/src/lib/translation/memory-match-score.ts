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
