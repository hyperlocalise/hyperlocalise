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
import { spellcheckLocaleGroup } from "@/lib/spellcheck-dictionary/accepted-words";

/** Locales of one written language, and the one whose words the others can use. */
export type DictionaryVariantGroup = {
  /** Written language; at most one shared locale each. */
  key: string;
  base: string;
  variants: string[];
  /** The base locale's words apply to the variants. */
  shared: boolean;
};

/**
 * Groups the dictionary's and its projects' locales by written language. The base is the locale
 * already shared; else the selected locale when it has words; else the locale with most words.
 */
export function dictionaryVariantGroups(input: {
  /** Most words first. */
  localeCounts: readonly { locale: string; count: number }[];
  projectLocales: readonly string[];
  sharedLocales: readonly string[];
  selectedLocale: string;
}): DictionaryVariantGroup[] {
  const localesByGroup = new Map<string, string[]>();
  const counted = input.localeCounts.map((entry) => entry.locale);
  for (const locale of new Set([...counted, ...input.projectLocales, ...input.sharedLocales])) {
    const key = spellcheckLocaleGroup(locale);
    if (!key) continue;
    localesByGroup.set(key, [...(localesByGroup.get(key) ?? []), locale]);
  }

  const groups: DictionaryVariantGroup[] = [];
  for (const [key, locales] of localesByGroup) {
    const sharedBase = locales.find((locale) => input.sharedLocales.includes(locale));
    const base =
      sharedBase ??
      locales.find((locale) => locale === input.selectedLocale && counted.includes(locale)) ??
      locales.find((locale) => counted.includes(locale));
    // Nothing to share, or nobody to share it with.
    if (!base || (!sharedBase && locales.length < 2)) continue;
    groups.push({
      key,
      base,
      variants: locales
        .filter((locale) => locale !== base)
        .toSorted((left, right) => left.localeCompare(right)),
      shared: sharedBase !== undefined,
    });
  }
  return groups.toSorted((left, right) => left.base.localeCompare(right.base));
}
