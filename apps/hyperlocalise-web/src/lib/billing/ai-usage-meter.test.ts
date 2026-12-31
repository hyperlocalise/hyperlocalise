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

import {
  addAiTokenUsage,
  extractAiSdkTokenUsage,
  extractGenerateResultTokenUsage,
} from "./agent-runtime-usage";
import { MAX_COMBINED_PROMPT_TOKENS, promptTokens, splitTokenUsage } from "./ai-usage-meter";

const usage = (inputTokens: number, outputTokens = 0) => ({
  inputTokens,
  outputTokens,
  totalTokens: inputTokens + outputTokens,
});

describe("splitTokenUsage", () => {
  it("keeps short usage in one record", () => {
    expect(splitTokenUsage(usage(MAX_COMBINED_PROMPT_TOKENS, 500))).toMatchObject([
      { inputTokens: MAX_COMBINED_PROMPT_TOKENS, outputTokens: 500 },
    ]);
  });

  it("splits combined calls below the long-prompt prices without losing a token", () => {
    const parts = splitTokenUsage({ ...usage(200_000, 7), cacheReadTokens: 100_001 });
    expect(parts).toHaveLength(4);
    expect(parts.every((part) => promptTokens(part) <= MAX_COMBINED_PROMPT_TOKENS + 1)).toBe(true);
    const sum = (pool: "inputTokens" | "outputTokens" | "cacheReadTokens") =>
      parts.reduce((total, part) => total + part[pool], 0);
    expect(sum("inputTokens")).toBe(200_000);
    expect(sum("cacheReadTokens")).toBe(100_001);
    expect(sum("outputTokens")).toBe(7);
  });

  it("keeps the usage of one call whole, however long its prompt", () => {
    expect(splitTokenUsage(extractAiSdkTokenUsage(usage(200_000, 10))!)).toMatchObject([
      { inputTokens: 200_000, outputTokens: 10 },
    ]);
  });

  it("keeps a call whole when its own prompt was long", () => {
    const longCall = usage(300_000, 100);
    const combined = extractGenerateResultTokenUsage({
      usage: usage(320_000, 150),
      steps: [{ usage: usage(20_000, 50) }, { usage: longCall }],
    });
    const withClassifier = addAiTokenUsage(usage(1_000, 5), combined);

    expect(splitTokenUsage(withClassifier!)).toMatchObject([
      { inputTokens: 300_000, outputTokens: 100 },
      { inputTokens: 21_000, outputTokens: 55 },
    ]);
  });
});
