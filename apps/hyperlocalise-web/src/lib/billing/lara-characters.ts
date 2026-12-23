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
import type { LaraEngineId } from "@/lib/providers/lara/lara-engines";
import { countRunes } from "@/lib/qa/count-runes";

/*
 * Workflow code counts with these too, so nothing here may import the database.
 */

/**
 * Source characters Lara translated, by engine and then target locale: what Lara charges us in, and
 * what we bill. Each engine has its own price.
 *
 * Count a string once for each language whose Lara translation was kept. Leave out memory matches,
 * failed strings and repeated requests, which are free.
 */
export type LaraCharacters = Partial<Record<LaraEngineId, Record<string, number>>>;

export function laraCharacterEntries(
  characters: LaraCharacters,
): Array<[LaraEngineId, Record<string, number>]> {
  return Object.entries(characters) as Array<[LaraEngineId, Record<string, number>]>;
}

/**
 * Adds one string to the count. Pass the text exactly as it was sent to Lara: spaces, tags and
 * placeholders count, and the translation never does.
 */
export function addLaraCharacters(
  total: LaraCharacters,
  engineId: LaraEngineId,
  targetLocale: string,
  sourceText: string,
): LaraCharacters {
  return mergeLaraCharacters(total, { [engineId]: { [targetLocale]: countRunes(sourceText) } });
}

export function mergeLaraCharacters(left: LaraCharacters, right: LaraCharacters): LaraCharacters {
  const merged = { ...left };
  for (const [engineId, byLocale] of laraCharacterEntries(right)) {
    const total = { ...merged[engineId] };
    for (const [locale, characters] of Object.entries(byLocale)) {
      total[locale] = (total[locale] ?? 0) + characters;
    }
    merged[engineId] = total;
  }
  return merged;
}

/** The count of the languages that pass, or undefined when none is left. */
export function keepLaraLocales(
  characters: LaraCharacters | undefined,
  keep: (locale: string) => boolean,
): LaraCharacters | undefined {
  const kept: LaraCharacters = {};
  for (const [engineId, byLocale] of laraCharacterEntries(characters ?? {})) {
    const locales = Object.entries(byLocale).filter(([locale]) => keep(locale));
    if (locales.length > 0) kept[engineId] = Object.fromEntries(locales);
  }
  return Object.keys(kept).length > 0 ? kept : undefined;
}
