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
import { curatedLlmProviders, isSupportedModelForProvider } from "@/lib/providers/shared/catalog";

/** A model a job is asked to translate with, from a provider the workspace has a key for. */
export type TranslationModelChoice = { provider: LlmProvider; id: string };

/** The error a job fails with when the model it names belongs to a provider with no key. */
export const TRANSLATION_MODEL_KEY_MISSING = "translation_model_key_missing";

const MODEL_PROVIDER_KEY = "modelProvider";
const MODEL_ID_KEY = "modelId";

/** The job metadata entries that carry a model choice to the translation job. */
export function translationModelMetadata(model: TranslationModelChoice): Record<string, string> {
  return { [MODEL_PROVIDER_KEY]: model.provider, [MODEL_ID_KEY]: model.id };
}

/** The model choice a job's metadata carries, or null when the job uses the workspace default. */
export function readTranslationModelChoice(
  metadata: Record<string, unknown> | null | undefined,
): TranslationModelChoice | null {
  const provider = metadata?.[MODEL_PROVIDER_KEY];
  const id = metadata?.[MODEL_ID_KEY];
  if (typeof provider !== "string" || typeof id !== "string") return null;
  const known = (curatedLlmProviders as readonly string[]).includes(provider);
  if (!known || !isSupportedModelForProvider(provider as LlmProvider, id)) return null;
  return { provider: provider as LlmProvider, id };
}
