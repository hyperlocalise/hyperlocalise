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

import { billableAutumnTokenUsage, chargedAiCreditUsd } from "@/lib/billing/managed-ai-credit";

describe("managed AI credit", () => {
  it("sends model input/output tokens and zeroes BYOK usage", () => {
    expect(
      billableAutumnTokenUsage("gateway", {
        inputTokens: 1500,
        outputTokens: 500,
        cacheReadTokens: 20,
        totalTokens: 2020,
      }),
    ).toEqual({
      inputTokens: 1500,
      outputTokens: 500,
      cacheReadTokens: 20,
    });
    expect(
      billableAutumnTokenUsage("byok", {
        inputTokens: 1500,
        outputTokens: 500,
        totalTokens: 2000,
      }),
    ).toEqual({
      inputTokens: 0,
      outputTokens: 0,
    });
  });

  it.each([
    {
      name: "covered in full",
      result: {
        value: 0.5,
        deductions: [
          { featureId: "ai_tokens", value: 0.25 },
          { featureId: "ai_tokens", value: 0.25 },
        ],
      },
      charged: 0.5,
    },
    {
      name: "balance ran out",
      result: {
        value: 0.5,
        balance: { unlimited: false },
        deductions: [
          { featureId: "ai_tokens", value: 0.125 },
          { featureId: "other_credits", value: 375 },
        ],
      },
      charged: 0.125,
    },
    { name: "nothing left", result: { value: 0.5, deductions: [] }, charged: 0 },
    {
      name: "unlimited balance",
      result: { value: 0.5, balance: { unlimited: true }, deductions: [] },
      charged: 0.5,
    },
    { name: "queued", result: { value: 0.5, balance: null }, charged: 0.5 },
  ])("reads the AI credit taken: $name", ({ result, charged }) => {
    expect(chargedAiCreditUsd(result)).toBe(charged);
  });
});
