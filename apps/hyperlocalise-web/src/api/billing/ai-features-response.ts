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
import {
  AI_CREDIT_EXHAUSTED_CODE,
  AI_FEATURES_CHECK_FAILED_CODE,
  ensureAiFeaturesAllowed,
  ensureTranslationAiFeaturesAllowed,
  type AiFeaturesError,
} from "@/lib/billing/ai-features";
import {
  apiErrorResponse,
  badRequestResponse,
  forbiddenResponse,
  serviceUnavailableResponse,
  type JsonContext,
} from "@/api/response.schema";
import { INVALID_TRANSLATION_MODEL } from "@/lib/translation/translation-model-choice";

export function aiFeaturesErrorResponse(c: JsonContext, error: AiFeaturesError) {
  if (error.code === AI_FEATURES_CHECK_FAILED_CODE) {
    return serviceUnavailableResponse(c, error.code, error.message);
  }

  if (error.code === AI_CREDIT_EXHAUSTED_CODE) {
    return apiErrorResponse(c, 402, error.code, error.message);
  }

  return forbiddenResponse(c, error.code, error.message);
}

/** Returns an error response when AI features are not allowed; otherwise null. */
export async function rejectIfAiFeaturesUnavailable(
  c: JsonContext,
  organizationId: string,
  /** The project the work is about, or null for work on no project. */
  projectId: string | null,
  modelSource?: "byok" | "managed",
  capability?: ModelCapability,
) {
  const result = await ensureAiFeaturesAllowed({
    organizationId,
    projectId,
    modelSource,
    capability,
  });
  if (result.ok) {
    return null;
  }

  return aiFeaturesErrorResponse(c, result.error);
}

/**
 * Returns an error response when a translation into these languages is not allowed; otherwise null.
 * The workspace's models for the languages decide whether its AI credit is checked.
 */
export async function rejectIfTranslationUnavailable(
  c: JsonContext,
  input: { organizationId: string; projectId: string; targetLocales: readonly string[] },
) {
  const result = await ensureTranslationAiFeaturesAllowed({ ...input, metadata: null });
  if (result.ok) {
    return null;
  }
  return result.error.code === INVALID_TRANSLATION_MODEL
    ? badRequestResponse(c, result.error.code, result.error.message)
    : aiFeaturesErrorResponse(c, result.error);
}
