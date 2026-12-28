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
export function normalizeContentfulLocaleTag(locale: string) {
  return locale.trim().replace(/_/g, "-").toLowerCase();
}

export function contentfulLocaleLanguage(locale: string) {
  return normalizeContentfulLocaleTag(locale).split("-")[0] ?? "";
}

function localeSpecificity(locale: string) {
  return normalizeContentfulLocaleTag(locale).split("-").length;
}

export function resolveContentfulLocaleKey(
  preferredLocale: string,
  availableLocales: readonly string[],
  options: { defaultLocale?: string | null } = {},
): string | null {
  const available = [...new Set(availableLocales.filter((locale) => locale.trim().length > 0))];
  if (available.length === 0) {
    return null;
  }

  const normalizedPreferred = normalizeContentfulLocaleTag(preferredLocale);
  for (const locale of available) {
    if (normalizeContentfulLocaleTag(locale) === normalizedPreferred) {
      return locale;
    }
  }

  const preferredLanguage = contentfulLocaleLanguage(preferredLocale);
  const languageMatches = available.filter(
    (locale) => contentfulLocaleLanguage(locale) === preferredLanguage,
  );
  if (languageMatches.length === 1) {
    return languageMatches[0] ?? null;
  }
  if (languageMatches.length > 1) {
    const defaultLocale = options.defaultLocale;
    if (defaultLocale) {
      const defaultMatch = languageMatches.find(
        (locale) =>
          normalizeContentfulLocaleTag(locale) === normalizeContentfulLocaleTag(defaultLocale),
      );
      if (defaultMatch) {
        return defaultMatch;
      }
    }

    return (
      [...languageMatches].sort(
        (left, right) => localeSpecificity(right) - localeSpecificity(left),
      )[0] ?? null
    );
  }

  return null;
}

export function collectEntryLocaleKeys(entry: {
  fields: Record<string, Record<string, unknown> | undefined>;
}) {
  const localeKeys = new Set<string>();
  for (const fieldValues of Object.values(entry.fields)) {
    if (!fieldValues) {
      continue;
    }
    for (const locale of Object.keys(fieldValues)) {
      localeKeys.add(locale);
    }
  }
  return [...localeKeys];
}

/**
 * Maps the locales a run translates into to the space's locales. A target needs its own locale in
 * the space: the same one, the language alone (`fr` for `fr-CA`), or the only region of a language
 * asked for without one (`fr-FR` for `fr`). It is never the source locale, whose text a write would
 * replace, and never another region. Targets without a locale are named in `skipped`.
 */
export function resolveContentfulTargetLocales(input: {
  preferredLocales: readonly string[];
  spaceLocaleCodes: readonly string[];
  sourceLocale: string;
}): {
  locales: string[];
  skipped: string[];
  /** The space's locale of each target that has one. */
  localeByTarget: ReadonlyMap<string, string>;
} {
  const source = normalizeContentfulLocaleTag(input.sourceLocale);
  const available = input.spaceLocaleCodes.filter(
    (locale) => normalizeContentfulLocaleTag(locale) !== source,
  );
  // Exact matches first, so `fr-CA` does not take `fr` from a target that is `fr` itself.
  const matches = new Map<string, string>();
  for (const preferred of input.preferredLocales) {
    const match = findExactLocale(preferred, available);
    if (match) {
      matches.set(preferred, match);
    }
  }
  const taken = new Set(matches.values());
  for (const preferred of input.preferredLocales) {
    if (matches.has(preferred)) {
      continue;
    }
    const match = findLocaleOfLanguage(preferred, available);
    if (match && !taken.has(match)) {
      matches.set(preferred, match);
      taken.add(match);
    }
  }
  return {
    locales: [...taken],
    skipped: input.preferredLocales.filter((preferred) => !matches.has(preferred)),
    localeByTarget: matches,
  };
}

function findExactLocale(preferred: string, available: readonly string[]) {
  const normalized = normalizeContentfulLocaleTag(preferred);
  return available.find((locale) => normalizeContentfulLocaleTag(locale) === normalized);
}

function findLocaleOfLanguage(preferred: string, available: readonly string[]) {
  const language = contentfulLocaleLanguage(preferred);
  if (normalizeContentfulLocaleTag(preferred) !== language) {
    return findExactLocale(language, available);
  }
  const regions = available.filter((locale) => contentfulLocaleLanguage(locale) === language);
  return regions.length === 1 ? regions[0] : undefined;
}

export function resolveContentfulSourceLocale(input: {
  preferredSourceLocale: string;
  spaceLocaleCodes: readonly string[];
  entryLocaleKeys?: readonly string[];
  defaultLocale?: string | null;
}) {
  const candidates = [...new Set([...input.spaceLocaleCodes, ...(input.entryLocaleKeys ?? [])])];

  return (
    resolveContentfulLocaleKey(input.preferredSourceLocale, candidates, {
      defaultLocale: input.defaultLocale,
    }) ?? input.preferredSourceLocale
  );
}
