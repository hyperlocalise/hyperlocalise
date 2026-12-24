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
import { err, ok, type Result } from "@/lib/primitives/result/results";
import {
  isMachineTranslationChoice,
  modelChoiceSchema,
  type MachineTranslationChoice,
  type ModelChoice,
} from "@/lib/providers/shared/model-preferences";

// Earlier workflow jobs stored only provider and id, and always used a workspace key.
export type LlmTranslationModelChoice = {
  provider: LlmProvider;
  id: string;
  source?: ModelChoice["source"];
};
/** What a job can pin. A machine translation engine always names its source. */
export type TranslationModelChoice = LlmTranslationModelChoice | MachineTranslationChoice;
/** The work ran into a machine translation engine that this path cannot call. It never switches to an LLM. */
export const MACHINE_TRANSLATION_NOT_SUPPORTED = "machine_translation_not_supported" as const;
export const MACHINE_TRANSLATION_NOT_SUPPORTED_MESSAGE =
  "The translation engine can't run this translation. Choose another model.";
export const TRANSLATION_MODEL_KEY_MISSING = "translation_model_key_missing" as const;

export function translationModelMetadata(model: TranslationModelChoice): Record<string, string> {
  return {
    modelProvider: model.provider,
    modelId: model.id,
    ...(model.source ? { modelSource: model.source } : {}),
  };
}

/** Metadata keys a job's pinned model is stored under. Only Hyperlocalise sets them. */
export const TRANSLATION_MODEL_METADATA_KEYS = ["modelSource", "modelProvider", "modelId"] as const;
export const INVALID_TRANSLATION_MODEL = "invalid_translation_model";
export const INVALID_TRANSLATION_MODEL_MESSAGE =
  "The job's model is no longer available. Choose another model.";

/**
 * Removes the pinned-model keys from metadata a caller supplied. Jobs pin their model only from
 * the workspace preferences or an explicit model choice, never from free-form metadata.
 */
export function withoutTranslationModelMetadata<T extends Record<string, string> | undefined>(
  metadata: T,
): T {
  if (!metadata || !TRANSLATION_MODEL_METADATA_KEYS.some((key) => key in metadata)) return metadata;
  const rest: Record<string, string> = { ...metadata };
  for (const key of TRANSLATION_MODEL_METADATA_KEYS) delete rest[key];
  return rest as T;
}

/** A job input with the pinned-model keys removed from its caller-supplied metadata. */
export function withoutCallerTranslationModel<T extends { metadata?: Record<string, string> }>(
  input: T,
): T {
  const metadata = withoutTranslationModelMetadata(input.metadata);
  return metadata === input.metadata ? input : { ...input, metadata };
}

/**
 * The job's pinned model, null when it has none, or an error when it pins a source with a model
 * that no longer validates (removed from the catalogue or the managed list).
 */
export function parseTranslationModelChoice(
  metadata: Record<string, unknown> | null | undefined,
): Result<TranslationModelChoice | null, { code: typeof INVALID_TRANSLATION_MODEL }> {
  if (!metadata) return ok(null);
  const parsed = modelChoiceSchema.safeParse({
    provider: metadata.modelProvider,
    id: metadata.modelId,
    source: metadata.modelSource ?? "byok",
  });
  if (!parsed.success) {
    if (metadata.modelSource !== undefined) return err({ code: INVALID_TRANSLATION_MODEL });
    return ok(null);
  }
  const choice = parsed.data;
  // Without a stored source only a workspace-key LLM can have parsed.
  if (metadata.modelSource || isMachineTranslationChoice(choice)) return ok(choice);
  return ok({ provider: choice.provider, id: choice.id });
}

export class InvalidTranslationModelError extends Error {
  readonly code = INVALID_TRANSLATION_MODEL;

  constructor() {
    super(INVALID_TRANSLATION_MODEL);
    this.name = "InvalidTranslationModelError";
  }
}

/** Like `parseTranslationModelChoice`, but throws `InvalidTranslationModelError`. */
export function readTranslationModelChoice(
  metadata: Record<string, unknown> | null | undefined,
): TranslationModelChoice | null {
  const parsed = parseTranslationModelChoice(metadata);
  if (!parsed.ok) throw new InvalidTranslationModelError();
  return parsed.value;
}

/** A pinned model with its source filled in: earlier pins without one always used a workspace key. */
export function withModelSource(model: TranslationModelChoice): ModelChoice {
  return isMachineTranslationChoice(model) ? model : { ...model, source: model.source ?? "byok" };
}

/** Who pays for a pinned model: earlier pins without a source always used a workspace key. */
export function translationModelSource(
  model: TranslationModelChoice | null,
): ModelChoice["source"] | undefined {
  return model ? (model.source ?? "byok") : undefined;
}
