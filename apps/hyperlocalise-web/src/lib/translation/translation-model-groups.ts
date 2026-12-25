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
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { storedPreferences } from "@/lib/providers/model-preferences";
import { languageModelFor } from "@/lib/providers/shared/model-preferences";

import {
  groupLocalesByPreference,
  InvalidTranslationModelError,
  parseTranslationModelGroups,
  type INVALID_TRANSLATION_MODEL,
  type TranslationModelGroup,
} from "./translation-model-choice";

/**
 * The models a job translates its languages on: the ones it pinned, or else the ones the workspace
 * has set. A job that starts without a pin reads the setting once, so call this once per run.
 */
export async function resolveTranslationModelGroups(input: {
  organizationId: string;
  metadata: Record<string, unknown> | null | undefined;
  targetLocales: readonly string[];
}): Promise<Result<TranslationModelGroup[], { code: typeof INVALID_TRANSLATION_MODEL }>> {
  const pinned = parseTranslationModelGroups(input.metadata, input.targetLocales);
  if (!pinned.ok) return err(pinned.error);
  if (pinned.value.some(({ model }) => model)) return pinned;
  const preferences = await storedPreferences(input.organizationId);
  if (
    !preferences ||
    !input.targetLocales.some((locale) => languageModelFor(preferences.translationByLocale, locale))
  ) {
    return pinned;
  }
  return ok(groupLocalesByPreference(preferences, input.targetLocales));
}

/** Like `resolveTranslationModelGroups`, but throws `InvalidTranslationModelError`. */
export async function loadTranslationModelGroups(
  input: Parameters<typeof resolveTranslationModelGroups>[0],
): Promise<TranslationModelGroup[]> {
  const groups = await resolveTranslationModelGroups(input);
  if (!groups.ok) throw new InvalidTranslationModelError();
  return groups.value;
}
