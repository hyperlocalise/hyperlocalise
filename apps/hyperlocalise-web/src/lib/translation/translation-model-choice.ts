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
import { z } from "zod";

import type { LlmProvider } from "@/lib/database/types";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import {
  isMachineTranslationChoice,
  modelChoiceSchema,
  translationModelFor,
  type MachineTranslationChoice,
  type ModelChoice,
  type ModelPreferences,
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

/** Languages of a job that translate on one model. Null when the job runs on the workspace's. */
export type TranslationModelGroup = { model: TranslationModelChoice | null; locales: string[] };

/** The metadata key that holds a job's models when its languages use different ones. */
export const LANGUAGE_MODELS_METADATA_KEY = "languageModels";
/** Longer than other metadata values: it can name a model for each language of a job. */
export const MAX_LANGUAGE_MODELS_METADATA_LENGTH = 10_000;

const languageModelsSchema = z
  .array(z.object({ model: modelChoiceSchema, locales: z.array(z.string().min(1)).min(1) }))
  .min(1);

/** Groups languages by the model each one translates on, in the order the languages come. */
export function groupLocalesByModel<T extends TranslationModelChoice | null>(
  locales: readonly string[],
  modelOf: (locale: string) => T,
): Array<{ model: T; locales: string[] }> {
  const groups = new Map<string, { model: T; locales: string[] }>();
  for (const locale of locales) {
    const model = modelOf(locale);
    const key = model ? [model.source, model.provider, model.id].join(":") : "";
    const group = groups.get(key);
    if (group) group.locales.push(locale);
    else groups.set(key, { model, locales: [locale] });
  }
  return [...groups.values()];
}

/** The languages by the model the workspace has set for each one. */
export function groupLocalesByPreference(
  preferences: Pick<ModelPreferences, "translation" | "translationByLocale">,
  locales: readonly string[],
): Array<{ model: ModelChoice; locales: string[] }> {
  return groupLocalesByModel(locales, (locale) => translationModelFor(preferences, locale));
}

/**
 * Pins a job's models. A job whose languages share one model pins only that. One that mixes models
 * also pins the workspace's model, for readers that know one model per job.
 */
export function translationModelGroupsMetadata(
  groups: ReadonlyArray<{ model: ModelChoice; locales: string[] }>,
  fallback: ModelChoice,
): Record<string, string> {
  if (groups.length <= 1) return translationModelMetadata(groups[0]?.model ?? fallback);
  return {
    ...translationModelMetadata(fallback),
    [LANGUAGE_MODELS_METADATA_KEY]: JSON.stringify(groups),
  };
}

/** Metadata keys a job's pinned model is stored under. Only Hyperlocalise sets them. */
export const TRANSLATION_MODEL_METADATA_KEYS = [
  "modelSource",
  "modelProvider",
  "modelId",
  LANGUAGE_MODELS_METADATA_KEY,
] as const;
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

/**
 * The models a job pinned, with the languages of each, or an error when one no longer validates.
 * A job that pinned none has one group with no model, which runs on the workspace's setting.
 */
export function parseTranslationModelGroups(
  metadata: Record<string, unknown> | null | undefined,
  targetLocales: readonly string[],
): Result<TranslationModelGroup[], { code: typeof INVALID_TRANSLATION_MODEL }> {
  const pinned = parseTranslationModelChoice(metadata);
  if (!pinned.ok) return pinned;
  const stored = metadata?.[LANGUAGE_MODELS_METADATA_KEY];
  if (typeof stored !== "string") {
    return ok([{ model: pinned.value, locales: [...targetLocales] }]);
  }
  const groups = languageModelsSchema.safeParse(parseJson(stored));
  if (!groups.success) return err({ code: INVALID_TRANSLATION_MODEL });
  const models = new Map(
    groups.data.flatMap(({ model, locales }) => locales.map((locale) => [locale, model] as const)),
  );
  return ok(groupLocalesByModel(targetLocales, (locale) => models.get(locale) ?? pinned.value));
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** A pinned model with its source filled in: earlier pins without one always used a workspace key. */
export function withModelSource(model: TranslationModelChoice): ModelChoice {
  return isMachineTranslationChoice(model) ? model : { ...model, source: model.source ?? "byok" };
}

/**
 * Who pays for a job, for the check of its AI credit: us as soon as one language uses a managed
 * model. Undefined when that is up to the workspace's setting.
 */
export function translationModelGroupsSource(
  groups: readonly TranslationModelGroup[],
): ModelChoice["source"] | undefined {
  const sources = groups.map(({ model }) => translationModelSource(model));
  if (sources.includes("managed")) return "managed";
  return sources.includes(undefined) ? undefined : "byok";
}

/** Who pays for a pinned model: earlier pins without a source always used a workspace key. */
export function translationModelSource(
  model: TranslationModelChoice | null,
): ModelChoice["source"] | undefined {
  return model ? (model.source ?? "byok") : undefined;
}
