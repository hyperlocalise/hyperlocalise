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
import { Autumn, AutumnError } from "autumn-js";

import { AI_FEATURES_CHECK_FAILED_CODE } from "@/lib/billing/ai-features";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { getAutumnApiUrl, getAutumnSecretKey } from "@/lib/billing/autumn-config";
import { createLogger } from "@/lib/log";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { isLaraThink, type LaraEngineId } from "@/lib/providers/lara/lara-engines";
import { loadLatestOrganizationProviderCredential } from "@/lib/providers/organization-language-model";
import {
  withModelSource,
  type TranslationModelChoice,
} from "@/lib/translation/translation-model-choice";

import { laraCustomerCostUsd } from "./lara-customer-rate";

const logger = createLogger("lara-credit-hold");

export const AI_CREDIT_TOO_LOW_CODE = "ai_credit_too_low";
export const AI_CREDIT_TOO_LOW_MESSAGE =
  "Your workspace doesn't have enough AI credit left for this work with Lara Think. Add credit, translate less at once, or choose another model.";
const CHECK_FAILED_MESSAGE = "We couldn't check your workspace's AI credit. Try again later.";

export type LaraCreditHoldError = {
  code: typeof AI_CREDIT_TOO_LOW_CODE | typeof AI_FEATURES_CHECK_FAILED_CODE;
  message: string;
};

/** How long an unreleased hold keeps the credit, when the work stopped without releasing it. */
const HOLD_DURATION_MS = 12 * 60 * 60 * 1000;

/**
 * Sets aside what a piece of Lara Think work is expected to cost, and refuses the work when the
 * workspace has less AI credit than that. The usual check only asks for a cent, and one Think job
 * can cost far more. The result is the hold to pass to `releaseLaraCredit`, or null when the work
 * needs none: it does not run on Lara Think, or sends it nothing.
 *
 * A hold is not a charge. The billing service charges what `recordLaraUsage` records.
 *
 * Without an answer from Autumn, or without a customer rate, the work is refused. As in
 * `ensureAiFeaturesAllowed`, tests that pass no `autumnApiKey` skip the check.
 */
export async function holdLaraCredit(input: {
  organizationId: string;
  /** The model pinned for the work, or null for the workspace's preference. */
  model: TranslationModelChoice | null;
  /** The key its usage is recorded under, so a repeated attempt finds the same hold. */
  workKey: string;
  /** Source characters to send, once per target language. Counted only when a hold is needed. */
  characters: () => number | Promise<number>;
  autumnApiKey?: string;
}): Promise<Result<string | null, LaraCreditHoldError>> {
  if (process.env.NODE_ENV === "test" && input.autumnApiKey === undefined) return ok(null);
  const { organizationId, workKey } = input;
  const holdId = `lara-think:${workKey}`;
  try {
    const engineId = await laraEngineFor(organizationId, input.model);
    if (!engineId || !isLaraThink(engineId)) return ok(null);
    const characters = await input.characters();
    if (characters === 0) return ok(null);

    const costUsd = laraCustomerCostUsd(engineId, characters);
    const secretKey = input.autumnApiKey ?? getAutumnSecretKey();
    if (costUsd === null || !secretKey) {
      logger.error({ engineId, workKey }, "Lara Think has no customer rate or no billing key");
      return err({ code: AI_FEATURES_CHECK_FAILED_CODE, message: CHECK_FAILED_MESSAGE });
    }
    const { allowed } = await autumnClient(secretKey).check({
      customerId: organizationId,
      featureId: autumnFeatureIds.aiTokens,
      requiredBalance: costUsd,
      sendEvent: true,
      lock: { enabled: true, lockId: holdId, expiresAt: Date.now() + HOLD_DURATION_MS },
    });
    return allowed
      ? ok(holdId)
      : err({ code: AI_CREDIT_TOO_LOW_CODE, message: AI_CREDIT_TOO_LOW_MESSAGE });
  } catch (error) {
    // An earlier attempt at the same work already holds the credit.
    if (error instanceof AutumnError && error.statusCode === 409) return ok(holdId);
    logger.error({ workKey, ...errorDetails(error) }, "AI credit could not be held");
    return err({ code: AI_FEATURES_CHECK_FAILED_CODE, message: CHECK_FAILED_MESSAGE });
  }
}

/**
 * Gives held credit back. Call it once the work's usage is recorded, or the work stopped. It never
 * throws: a hold that can't be released ends by itself.
 */
export async function releaseLaraCredit(input: {
  organizationId: string;
  holdId: string | null;
  autumnApiKey?: string;
}): Promise<void> {
  const secretKey = input.autumnApiKey ?? getAutumnSecretKey();
  if (!input.holdId || !secretKey) return;
  try {
    await autumnClient(secretKey).balances.finalize({
      customerId: input.organizationId,
      lockId: input.holdId,
      action: "release",
    });
  } catch (error) {
    logger.warn({ holdId: input.holdId, ...errorDetails(error) }, "held AI credit not released");
  }
}

/** The Lara engine a workspace's translation runs on, or null when it runs on an LLM. */
async function laraEngineFor(
  organizationId: string,
  model: TranslationModelChoice | null,
): Promise<LaraEngineId | null> {
  const loaded = await loadLatestOrganizationProviderCredential(
    organizationId,
    model ? { choice: withModelSource(model) } : undefined,
  );
  return "engine" in loaded && loaded.engine.provider === "lara" ? loaded.engine.id : null;
}

/** Keeps the SDK's own API version, the one its lock fields are written for. */
function autumnClient(secretKey: string) {
  return new Autumn({ secretKey, serverURL: getAutumnApiUrl(), failOpen: false });
}

/** Autumn's answers can hold balances, so only the kind of error is logged. */
function errorDetails(error: unknown) {
  return {
    error: error instanceof Error ? error.name : "unknown",
    statusCode: error instanceof AutumnError ? error.statusCode : undefined,
  };
}
