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
import { describe, expect, it } from "vite-plus/test";

import { penalizedMemoryMatchScore } from "./memory-match-score";

describe("penalizedMemoryMatchScore", () => {
  it.each([
    { score: 101, penalty: 0, expected: 101 },
    { score: 72, penalty: 0, expected: 72 },
    // In context counts no more than exact once a memory has a penalty.
    { score: 101, penalty: 1, expected: 99 },
    { score: 100, penalty: 1, expected: 99 },
    { score: 80, penalty: 15, expected: 65 },
    { score: 20, penalty: 50, expected: 0 },
  ])("scores $score with a penalty of $penalty as $expected", ({ score, penalty, expected }) => {
    expect(penalizedMemoryMatchScore(score, penalty)).toBe(expected);
  });
});
