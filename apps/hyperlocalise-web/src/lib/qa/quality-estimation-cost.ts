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
import { geminiDecisionModelId } from "@/lib/ai/decide";
import type { AiTokenUsage } from "@/lib/billing/usage-control";

/*
 * AI Gateway list prices for the evals that compare quality estimators. Not used for billing.
 * Override them with QE_EVAL_PRICE_<LUNA_IN|LUNA_OUT|JEV_IN|GEMINI_IN|GEMINI_OUT>, per 1M tokens.
 */

export const QE_LUNA_MODEL_ID = "openai/gpt-6-luna";

function price(name: string, fallback: number) {
  const value = Number(process.env[`QE_EVAL_PRICE_${name}`]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

const PRICES: Record<string, { input: number; output: number }> = {
  [QE_LUNA_MODEL_ID]: { input: price("LUNA_IN", 0.1), output: price("LUNA_OUT", 0.5) },
  "typesafe-ai/jev": { input: price("JEV_IN", 0.042), output: 0 },
  [geminiDecisionModelId]: { input: price("GEMINI_IN", 0), output: price("GEMINI_OUT", 0) },
};

/** What a quality estimate cost, by the model that answered. An unlisted model counts as free. */
export function qeCostUsd(usage: Map<string, AiTokenUsage>) {
  let total = 0;
  for (const [model, tokens] of usage) {
    const rate = PRICES[model] ?? { input: 0, output: 0 };
    total += (tokens.inputTokens * rate.input + tokens.outputTokens * rate.output) / 1_000_000;
  }
  return total;
}
