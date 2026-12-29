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
import type { ModelCapability } from "@/lib/providers/shared/model-preferences";
import { Autumn } from "autumn-js";

import { AI_DISABLED_CODE, aiDisabledMessage, readAiDisabledBy } from "@/lib/ai/ai-policy";
import { AI_CREDIT_EXHAUSTED_CODE } from "@/lib/billing/ai-credit-refusal";
import { autoTopupIsComing } from "@/lib/billing/auto-topup";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import {
  INVALID_TRANSLATION_MODEL,
  INVALID_TRANSLATION_MODEL_MESSAGE,
  translationModelGroupsSource,
} from "@/lib/translation/translation-model-choice";

export const AI_FEATURES_REQUIRED_CODE = "ai_features_required";
export const AI_FEATURES_CHECK_FAILED_CODE = "ai_features_check_failed";
export const AI_FEATURES_REQUIRED_MESSAGE = "AI features are not included in your current plan.";
export { AI_CREDIT_EXHAUSTED_CODE };
export const AI_CREDIT_EXHAUSTED_MESSAGE =
  "Your workspace has used all of its AI credit. Change your plan on the Billing page, or wait for your AI credit to renew.";

export type AiFeaturesError =
  | {
      code: typeof AI_FEATURES_REQUIRED_CODE;
      message: string;
    }
  | {
      code: typeof AI_FEATURES_CHECK_FAILED_CODE;
      message: string;
    }
  | {
      code: typeof AI_CREDIT_EXHAUSTED_CODE;
      message: string;
    }
  | {
      /** An admin switched AI off for the workspace, the project's team or the project. */
      code: typeof AI_DISABLED_CODE;
      message: string;
    };

export const AUTUMN_API_VERSION = "2.2.0";

/**
 * Smallest AI credit balance (USD) that still allows a call. Without it Autumn
 * asks for a whole unit ($1) and refuses any smaller balance.
 */
export const MIN_AI_CREDIT_BALANCE_USD = 0.01;

export class AiFeaturesRequiredError extends Error {
  readonly code: AiFeaturesError["code"];

  constructor(error: AiFeaturesError) {
    super(error.message);
    this.name = "AiFeaturesRequiredError";
    this.code = error.code;
  }
}

export function isAiFeaturesError(error: unknown): error is AiFeaturesRequiredError {
  return error instanceof AiFeaturesRequiredError;
}

function formatAiFeaturesCheckError(error: unknown) {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return "Unable to verify AI feature access.";
}

/** Wording for people when the gate refuses; check failures keep the plan wording. */
export function formatAiFeaturesRefusal(error: AiFeaturesError) {
  if (error.code === AI_DISABLED_CODE) return error.message;
  return error.code === AI_CREDIT_EXHAUSTED_CODE
    ? AI_CREDIT_EXHAUSTED_MESSAGE
    : AI_FEATURES_REQUIRED_MESSAGE;
}

async function readHasOwnModelKey(organizationId: string, capability: ModelCapability) {
  const { organizationHasOwnModelKey } =
    await import("@/lib/providers/organization-language-model");
  try {
    return await organizationHasOwnModelKey(organizationId, capability);
  } catch (error) {
    // The database error names the query and the workspace; callers only see that the check failed.
    throw new Error("Unable to verify AI credit.", { cause: error });
  }
}

/**
 * Workspaces with their own model key pay their provider, so their AI credit is not checked. One
 * that is about to be topped up may go on at an empty balance.
 */
async function hasAiCreditLeft(
  autumn: Autumn,
  secretKey: string,
  organizationId: string,
  source?: "byok" | "managed",
  capability: ModelCapability = "ask",
) {
  if (source ? source === "byok" : await readHasOwnModelKey(organizationId, capability)) {
    return true;
  }

  const response = await autumn.check({
    customerId: organizationId,
    featureId: autumnFeatureIds.aiTokens,
    requiredBalance: MIN_AI_CREDIT_BALANCE_USD,
  });
  return response.allowed || (await autoTopupIsComing(organizationId, secretKey));
}

/** The part of the gate that asks whether an admin switched AI off, whatever the plan. */
export async function ensureAiSwitchedOn(input: {
  organizationId: string;
  projectId: string | null;
}): Promise<Result<void, AiFeaturesError>> {
  try {
    const disabledBy = await readAiDisabledBy(input);
    return disabledBy
      ? err({ code: AI_DISABLED_CODE, message: aiDisabledMessage(disabledBy) })
      : ok(undefined);
  } catch {
    // The database error names the query and the workspace; callers only see that the check failed.
    return err({
      code: AI_FEATURES_CHECK_FAILED_CODE,
      message: "Unable to verify AI feature access.",
    });
  }
}

/**
 * Fail-closed gate before any model call: AI must not be switched off for the workspace, the
 * project's team or the project (`projectId` is null for work on no project), Autumn `ai_features` must be on the
 * plan, and the workspace must have AI credit left unless it uses its own key.
 *
 * Tests skip the Autumn check when `autumnApiKey` is omitted so existing fixtures
 * keep working. Pass `autumnApiKey: ""` to exercise the denied path without mocking.
 */
export async function ensureAiFeaturesAllowed(input: {
  organizationId: string;
  projectId: string | null;
  autumnApiKey?: string;
  modelSource?: "byok" | "managed";
  capability?: ModelCapability;
}): Promise<Result<void, AiFeaturesError>> {
  const switchedOn = await ensureAiSwitchedOn(input);
  if (!switchedOn.ok) return switchedOn;

  if (process.env.NODE_ENV === "test" && input.autumnApiKey === undefined) {
    return ok(undefined);
  }

  const { getAutumnApiUrl, getAutumnSecretKey } = await import("@/lib/billing/autumn-config");
  const autumnApiKey = input.autumnApiKey ?? getAutumnSecretKey();
  if (!autumnApiKey) {
    return err({
      code: AI_FEATURES_REQUIRED_CODE,
      message: AI_FEATURES_REQUIRED_MESSAGE,
    });
  }

  try {
    const autumn = new Autumn({
      secretKey: autumnApiKey,
      serverURL: getAutumnApiUrl(),
      xApiVersion: AUTUMN_API_VERSION,
      failOpen: false,
    });
    const [aiFeatures, aiCreditLeft] = await Promise.allSettled([
      autumn.check({
        customerId: input.organizationId,
        featureId: autumnFeatureIds.aiFeatures,
      }),
      hasAiCreditLeft(
        autumn,
        autumnApiKey,
        input.organizationId,
        input.modelSource,
        input.capability,
      ),
    ]);

    // A plan without AI is reported as such even when the credit check failed.
    if (aiFeatures.status === "rejected") {
      throw aiFeatures.reason;
    }
    if (!aiFeatures.value.allowed) {
      return err({
        code: AI_FEATURES_REQUIRED_CODE,
        message: AI_FEATURES_REQUIRED_MESSAGE,
      });
    }

    if (aiCreditLeft.status === "rejected") {
      throw aiCreditLeft.reason;
    }
    if (!aiCreditLeft.value) {
      return err({
        code: AI_CREDIT_EXHAUSTED_CODE,
        message: AI_CREDIT_EXHAUSTED_MESSAGE,
      });
    }

    return ok(undefined);
  } catch (error) {
    return err({
      code: AI_FEATURES_CHECK_FAILED_CODE,
      message: formatAiFeaturesCheckError(error),
    });
  }
}

export type TranslationJobAiFeaturesError =
  | AiFeaturesError
  | { code: typeof INVALID_TRANSLATION_MODEL; message: string };

/**
 * The gate for a translation job: the models pinned in its metadata, or else the ones the workspace
 * has set for its languages, decide whether its AI credit is checked. One managed model is enough.
 */
export async function ensureTranslationAiFeaturesAllowed(input: {
  organizationId: string;
  projectId: string | null;
  metadata: Record<string, unknown> | null | undefined;
  targetLocales: readonly string[];
  autumnApiKey?: string;
}): Promise<Result<void, TranslationJobAiFeaturesError>> {
  const { resolveTranslationModelGroups } =
    await import("@/lib/translation/translation-model-groups");
  let models: Awaited<ReturnType<typeof resolveTranslationModelGroups>>;
  try {
    models = await resolveTranslationModelGroups(input);
  } catch {
    // The database error names the query and the workspace; callers only see that the check failed.
    return err({
      code: AI_FEATURES_CHECK_FAILED_CODE,
      message: "Unable to verify AI feature access.",
    });
  }
  if (!models.ok) {
    return err({ code: INVALID_TRANSLATION_MODEL, message: INVALID_TRANSLATION_MODEL_MESSAGE });
  }
  return ensureAiFeaturesAllowed({
    organizationId: input.organizationId,
    projectId: input.projectId,
    autumnApiKey: input.autumnApiKey,
    modelSource: translationModelGroupsSource(models.value),
    capability: "translation",
  });
}
