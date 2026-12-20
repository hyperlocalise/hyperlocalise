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
import type { LlmProvider } from "@/lib/database/types";
import { modelChoiceSchema, type ModelChoice } from "@/lib/providers/shared/model-preferences";

// Earlier workflow jobs stored only provider and id, and always used a workspace key.
export type TranslationModelChoice = {
  provider: LlmProvider;
  id: string;
  source?: ModelChoice["source"];
};
export const TRANSLATION_MODEL_KEY_MISSING = "translation_model_key_missing";

export function translationModelMetadata(model: TranslationModelChoice): Record<string, string> {
  return {
    modelProvider: model.provider,
    modelId: model.id,
    ...(model.source ? { modelSource: model.source } : {}),
  };
}

export function readTranslationModelChoice(
  metadata: Record<string, unknown> | null | undefined,
): TranslationModelChoice | null {
  if (!metadata) return null;
  const parsed = modelChoiceSchema.safeParse({
    provider: metadata.modelProvider,
    id: metadata.modelId,
    source: metadata.modelSource ?? "byok",
  });
  if (!parsed.success) {
    if (metadata.modelSource !== undefined) throw new Error("invalid_translation_model");
    return null;
  }
  return metadata.modelSource
    ? parsed.data
    : { provider: parsed.data.provider, id: parsed.data.id };
}
