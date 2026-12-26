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
import { mergeLaraCharacters, type LaraCharacters } from "@/lib/billing/lara-characters";
import { sumFailureCounts, type FailureCountsByLocale } from "@/lib/job-events/failure-cause";
import type { StringTranslationJobResult } from "@/lib/translation/domain";
import type {
  TranslationModelChoice,
  TranslationModelGroup,
} from "@/lib/translation/translation-model-choice";

/** Strings translated in one workflow step, so a long job resumes where it stopped. */
export const KEY_TRANSLATION_BATCH_SIZE = 10;

export type KeyTranslationTokenUsage = NonNullable<StringTranslationJobResult["tokenUsage"]>;

export type KeyTranslationBatchResult = {
  /** Translations saved, per language. */
  translated: Record<string, number>;
  /** Of `translated`, those filled from the translation memory without a model call. */
  memory?: Record<string, number>;
  /** Translations a model call or save did not produce, per language. */
  failed: Record<string, number>;
  /** Why the translations in `failed` failed. Missing in steps recorded before it was. */
  failureCounts?: FailureCountsByLocale;
  /**
   * Translations not saved because the string's source changed while the job ran, per language.
   * They were made from the old source; a new job translates the current one.
   */
  stale?: Record<string, number>;
  tokenUsage: KeyTranslationTokenUsage | null;
  /** Tokens of the job's other models, when its languages use more than one. */
  otherModelUsage?: KeyTranslationTokenUsage[];
  /**
   * Source characters of the translations saved from Lara, per language, for billing. A string this
   * job had already saved is left out, so a run that repeats it does not charge it again.
   */
  laraCharacters?: LaraCharacters;
  /** Set when the job stopped running under this run (cancelled, failed by hand or retried). */
  stopped?: boolean;
};

export type KeyTranslationJobOutcome = {
  kind: "key_translation_result";
  stringCount: number;
  translated: Record<string, number>;
  failed: Record<string, number>;
  /** Why the translations in `failed` failed, per language. */
  failureCounts?: FailureCountsByLocale;
  /** Translations dropped because the string's source changed mid-run, per language. */
  stale?: Record<string, number>;
};

export function addTokenUsage(
  total: KeyTranslationTokenUsage | null,
  next: KeyTranslationTokenUsage | undefined,
): KeyTranslationTokenUsage | null {
  if (!next || next.totalTokens <= 0) return total;
  if (!total) return { ...next };
  return {
    ...total,
    inputTokens: total.inputTokens + next.inputTokens,
    outputTokens: total.outputTokens + next.outputTokens,
    totalTokens: total.totalTokens + next.totalTokens,
    cacheReadTokens: (total.cacheReadTokens ?? 0) + (next.cacheReadTokens ?? 0),
    cacheWriteTokens: (total.cacheWriteTokens ?? 0) + (next.cacheWriteTokens ?? 0),
    reasoningTokens: (total.reasoningTokens ?? 0) + (next.reasoningTokens ?? 0),
  };
}

/** Adds tokens to the total of their model, so that each model is billed apart. */
export function addUsageByModel(
  total: Pick<KeyTranslationBatchResult, "tokenUsage" | "otherModelUsage">,
  next: KeyTranslationTokenUsage | undefined,
): Pick<KeyTranslationBatchResult, "tokenUsage" | "otherModelUsage"> {
  if (!next || next.totalTokens <= 0) return total;
  if (!total.tokenUsage || isSameModel(total.tokenUsage, next)) {
    return { ...total, tokenUsage: addTokenUsage(total.tokenUsage, next) };
  }
  const others = total.otherModelUsage ?? [];
  return {
    ...total,
    otherModelUsage: others.some((usage) => isSameModel(usage, next))
      ? others.map((usage) => (isSameModel(usage, next) ? addTokenUsage(usage, next)! : usage))
      : [...others, next],
  };
}

function isSameModel(left: KeyTranslationTokenUsage, right: KeyTranslationTokenUsage): boolean {
  return left.modelId === right.modelId && left.credentialSource === right.credentialSource;
}

/** Strings of a job for one workflow step, all translated on the same model. */
export type KeyTranslationBatch = {
  model: TranslationModelChoice | null;
  items: Array<{ translationKeyId: string; targetLocales: string[] }>;
  /** Set on a model's first batch, which records what the model was given. */
  recordProvenance: boolean;
  /** The model's languages, when the job uses other models for the rest. */
  provenanceLocales?: string[];
};

/** A job's strings with only the given languages, without the strings that need none of them. */
export function itemsForLocales(
  items: KeyTranslationBatch["items"],
  locales: readonly string[],
): KeyTranslationBatch["items"] {
  return items.flatMap((item) => {
    const targetLocales = item.targetLocales.filter((locale) => locales.includes(locale));
    return targetLocales.length > 0 ? [{ ...item, targetLocales }] : [];
  });
}

/** Splits a job's strings into steps, model by model. */
export function keyTranslationBatches(
  items: KeyTranslationBatch["items"],
  modelGroups: readonly TranslationModelGroup[],
): KeyTranslationBatch[] {
  return modelGroups.flatMap(({ model, locales }) => {
    const ofModel = itemsForLocales(items, locales);
    return Array.from(
      { length: Math.ceil(ofModel.length / KEY_TRANSLATION_BATCH_SIZE) },
      (_, index) => ({
        model,
        items: ofModel.slice(
          index * KEY_TRANSLATION_BATCH_SIZE,
          (index + 1) * KEY_TRANSLATION_BATCH_SIZE,
        ),
        recordProvenance: index === 0,
        ...(modelGroups.length > 1 ? { provenanceLocales: locales } : {}),
      }),
    );
  });
}

export function mergeKeyTranslationBatchResults(
  results: KeyTranslationBatchResult[],
): KeyTranslationBatchResult {
  const merged: KeyTranslationBatchResult = { translated: {}, failed: {}, tokenUsage: null };
  for (const result of results) {
    for (const [locale, count] of Object.entries(result.translated)) {
      merged.translated[locale] = (merged.translated[locale] ?? 0) + count;
    }
    for (const [locale, count] of Object.entries(result.failed)) {
      merged.failed[locale] = (merged.failed[locale] ?? 0) + count;
    }
    for (const [locale, counts] of Object.entries(result.failureCounts ?? {})) {
      merged.failureCounts = {
        ...merged.failureCounts,
        [locale]: sumFailureCounts([merged.failureCounts?.[locale], counts]),
      };
    }
    for (const [locale, count] of Object.entries(result.stale ?? {})) {
      merged.stale = { ...merged.stale, [locale]: (merged.stale?.[locale] ?? 0) + count };
    }
    for (const [locale, count] of Object.entries(result.memory ?? {})) {
      merged.memory = { ...merged.memory, [locale]: (merged.memory?.[locale] ?? 0) + count };
    }
    if (result.laraCharacters) {
      merged.laraCharacters = mergeLaraCharacters(
        merged.laraCharacters ?? {},
        result.laraCharacters,
      );
    }
    for (const usage of [result.tokenUsage ?? undefined, ...(result.otherModelUsage ?? [])]) {
      Object.assign(merged, addUsageByModel(merged, usage));
    }
    if (result.stopped) merged.stopped = true;
  }
  return merged;
}
