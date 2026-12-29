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
import { Autumn } from "autumn-js";

import { AUTUMN_API_VERSION, MIN_AI_CREDIT_BALANCE_USD } from "@/lib/billing/ai-features";
import { autoTopupIsComing } from "@/lib/billing/auto-topup";
import { getAutumnApiUrl, getAutumnSecretKey } from "@/lib/billing/autumn-config";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { createLogger } from "@/lib/log";

const logger = createLogger("ai-credit-left");

/** Billing is asked while someone waits for a price, which matters more than what is left. */
const TIMEOUT_MS = 3_000;

export type AiCreditLeft = {
  /**
   * `none` means that the next AI action is refused. `unlimited` also covers a plan that bills what
   * goes over the credit, and a workspace at an empty balance that is about to be topped up.
   */
  level: "unlimited" | "left" | "none";
  /** Null when `unlimited`. */
  leftUsd: number | null;
  grantedUsd: number | null;
  /** When the credit renews, in milliseconds since 1970. */
  resetAt: number | null;
};

type Balance = {
  granted: number;
  remaining: number;
  unlimited: boolean;
  overageAllowed: boolean;
  nextResetAt: number | null;
};

export function aiCreditLeft(answer: {
  allowed: boolean;
  balance: Balance | null;
}): AiCreditLeft | null {
  const { allowed, balance } = answer;
  // Without a balance the plan has no AI at all, which the plan's own messages say.
  if (!balance) return null;
  const resetAt = balance.nextResetAt;
  if (allowed && (balance.unlimited || balance.overageAllowed)) {
    return { level: "unlimited", leftUsd: null, grantedUsd: null, resetAt };
  }
  return {
    level: allowed ? "left" : "none",
    leftUsd: allowed ? Math.max(0, balance.remaining) : 0,
    grantedUsd: balance.granted,
    resetAt,
  };
}

/** The workspace's AI credit by the check that lets AI work start. Null when it can't be read. */
export async function readAiCreditLeft(organizationId: string): Promise<AiCreditLeft | null> {
  const secretKey = getAutumnSecretKey();
  if (!secretKey) return null;
  try {
    const autumn = new Autumn({
      secretKey,
      serverURL: getAutumnApiUrl(),
      xApiVersion: AUTUMN_API_VERSION,
      failOpen: false,
    });
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const left = aiCreditLeft(
      await autumn.check(
        {
          customerId: organizationId,
          featureId: autumnFeatureIds.aiTokens,
          requiredBalance: MIN_AI_CREDIT_BALANCE_USD,
        },
        { signal },
      ),
    );
    return left?.level === "none" && (await autoTopupIsComing(organizationId, secretKey, signal))
      ? { level: "unlimited", leftUsd: null, grantedUsd: null, resetAt: left.resetAt }
      : left;
  } catch (error) {
    // Autumn's answers can hold balances, so only the kind of error is logged.
    logger.warn({ error: error instanceof Error ? error.name : "unknown" }, "AI credit not read");
    return null;
  }
}
