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
import { mergeLaraCharacters } from "@/lib/billing/lara-characters";

import type { StringTranslationFailure, StringTranslationJobResult } from "./domain";
import { addUsageByModel } from "./key-translation-job-results";

/**
 * One result for a string whose languages used several models: the translations of the ones that
 * worked, the languages that failed, and the tokens of each model apart.
 */
export function combineStringResults(
  results: readonly StringTranslationJobResult[],
  failedLanguages: readonly StringTranslationFailure[] = [],
): StringTranslationJobResult {
  const failures = [...results.flatMap((result) => result.failures ?? []), ...failedLanguages];
  const combined: StringTranslationJobResult = {
    translations: results.flatMap((result) => result.translations),
    ...(failures.length > 0 ? { failures } : {}),
  };
  let usage: ReturnType<typeof addUsageByModel> = { tokenUsage: null };
  for (const result of results) {
    usage = addUsageByModel(usage, result.tokenUsage);
    if (result.laraCharacters) {
      combined.laraCharacters = mergeLaraCharacters(
        combined.laraCharacters ?? {},
        result.laraCharacters,
      );
    }
  }
  return {
    ...combined,
    ...(usage.tokenUsage ? { tokenUsage: usage.tokenUsage } : {}),
    ...(usage.otherModelUsage ? { otherModelUsage: usage.otherModelUsage } : {}),
  };
}
