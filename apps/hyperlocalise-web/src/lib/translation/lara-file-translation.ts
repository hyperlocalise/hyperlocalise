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
import type { LaraCharacters } from "@/lib/billing/lara-characters";
import { createLogger } from "@/lib/log";
import type { LaraEngineId } from "@/lib/providers/lara/lara-engines";
import { laraLanguageFor } from "@/lib/providers/lara/lara-languages";
import { getManagedLaraClient } from "@/lib/providers/lara/managed-lara-client";
import { OwnKeyEngineClient } from "@/lib/providers/machine-translation/own-key-engine-client";
import {
  engineLanguageFor,
  olderCliMixesUpVariant,
} from "@/lib/providers/machine-translation/own-key-engine-languages";
import { countRunes } from "@/lib/qa/count-runes";

import type { HlRunWrittenEntries } from "./hl-run-entries";
import { listEngineLanguages } from "./own-key-engine-backend";
import { sandboxCliKeepsEngineVariants } from "./sandbox-cli-version";
import type { SandboxMachineTranslation } from "./sandbox-llm";

const logger = createLogger("lara-file-translation");

/**
 * The target languages Lara does not translate; all of them when it does not know the source
 * language. Empty when its list can't be read: Lara then decides on each request.
 */
async function unsupportedLaraLocales(
  sourceLocale: string | null,
  targetLocales: readonly string[],
): Promise<string[]> {
  const client = getManagedLaraClient();
  if (!client) return [];
  let listed: string[];
  try {
    listed = await client.languages();
  } catch (error) {
    logger.warn(
      { error: error instanceof Error ? error.name : "unknown" },
      "Lara's language list could not be read",
    );
    return [];
  }
  if (sourceLocale && !laraLanguageFor(sourceLocale, listed)) return [...targetLocales];
  return targetLocales.filter((locale) => !laraLanguageFor(locale, listed));
}

/**
 * The target languages a file run's engine cannot translate. All of them when it does not know the
 * source language.
 */
export async function unsupportedEngineLocales(
  engine: SandboxMachineTranslation,
  sourceLocale: string | null,
  targetLocales: readonly string[],
): Promise<string[]> {
  if (engine.provider === "lara") return unsupportedLaraLocales(sourceLocale, targetLocales);
  const { provider } = engine;
  const listed = await listEngineLanguages(new OwnKeyEngineClient(engine));
  if (sourceLocale && !engineLanguageFor(provider, sourceLocale, "source", listed)) {
    return [...targetLocales];
  }
  // A language left out is better than a file in the wrong variant of it.
  const mixesUpVariants = !sandboxCliKeepsEngineVariants();
  return targetLocales.filter(
    (locale) =>
      !engineLanguageFor(provider, locale, "target", listed) ||
      (mixesUpVariants && olderCliMixesUpVariant(provider, locale)),
  );
}

/** Source characters of the strings one `hl run` translated with Lara and wrote, by language. */
export function laraRunCharacters(
  engineId: LaraEngineId,
  written: Pick<HlRunWrittenEntries, "translatedKeysByLocale">,
  sourceEntries: Record<string, string>,
): LaraCharacters {
  const characters: Record<string, number> = {};
  for (const [locale, keys] of Object.entries(written.translatedKeysByLocale)) {
    const count = keys.reduce((sum, key) => sum + countRunes(sourceEntries[key] ?? ""), 0);
    if (count > 0) characters[locale] = count;
  }
  return Object.keys(characters).length > 0 ? { [engineId]: characters } : {};
}
