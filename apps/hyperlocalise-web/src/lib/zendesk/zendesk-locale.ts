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
import { canonicalizeLocale } from "@/lib/i18n/locales";

/** Zendesk's older names for the languages that other systems tell apart by script. */
const ZENDESK_ALIASES: Record<string, string> = {
  "zh-hans": "zh-cn",
  "zh-hant": "zh-tw",
  nb: "no",
  "nb-no": "no",
};

/** Regions whose text cannot stand in for the bare language, or the other way round. */
const DISTINCT_VARIANTS = new Set(["pt-br", "zh-tw", "zh-hk", "zh-hant"]);

function normalize(locale: string): string {
  const dashed = locale.trim().replaceAll("_", "-");
  const tag = (canonicalizeLocale(dashed) ?? dashed).toLowerCase();
  return ZENDESK_ALIASES[tag] ?? tag;
}

function languageOf(tag: string): string {
  return tag.split("-")[0] ?? "";
}

/**
 * Finds the help center language for a project locale: the same one, else the bare language for a
 * region (`de-DE` to `de`), else the only region for a bare language (`en` to `en-us`). Regions are
 * never swapped for each other.
 */
export function resolveZendeskLocale(
  projectLocale: string,
  zendeskLocales: readonly string[],
): string | null {
  const wanted = normalize(projectLocale);
  const exact = zendeskLocales.find((locale) => normalize(locale) === wanted);
  if (exact) {
    return exact;
  }
  if (DISTINCT_VARIANTS.has(wanted)) {
    return null;
  }
  const language = languageOf(wanted);
  if (wanted !== language) {
    return zendeskLocales.find((locale) => normalize(locale) === language) ?? null;
  }
  const regions = zendeskLocales.filter((locale) => languageOf(normalize(locale)) === language);
  const [only] = regions;
  return only && regions.length === 1 && !DISTINCT_VARIANTS.has(normalize(only)) ? only : null;
}

export type ZendeskLocaleTarget =
  | { projectLocale: string; zendeskLocale: string; skippedReason?: undefined }
  | {
      projectLocale: string;
      zendeskLocale: null;
      skippedReason: "target_locale_unmapped" | "target_locale_shared" | "target_locale_is_source";
    };

export type ZendeskLocaleMapping = {
  sourceLocale: string | null;
  targets: ZendeskLocaleTarget[];
};

/**
 * Pairs project languages with help center languages. One help center language takes text from one
 * project language only, and exact matches choose first, so `es-ES` and `es-MX` never overwrite each
 * other in `es`.
 */
export function mapProjectLocalesToZendesk(input: {
  projectSourceLocale: string;
  projectTargetLocales: readonly string[];
  zendeskLocales: readonly string[];
}): ZendeskLocaleMapping {
  const sourceLocale = resolveZendeskLocale(input.projectSourceLocale, input.zendeskLocales);
  const locales = [
    ...new Set(input.projectTargetLocales.map((locale) => locale.trim()).filter(Boolean)),
  ];
  const isExact = (projectLocale: string, zendeskLocale: string) =>
    normalize(projectLocale) === normalize(zendeskLocale);

  const takenExactly = new Set(
    input.zendeskLocales.filter((zendeskLocale) =>
      locales.some((projectLocale) => isExact(projectLocale, zendeskLocale)),
    ),
  );
  const taken = new Set<string>();
  const targets = locales.map((projectLocale): ZendeskLocaleTarget => {
    const zendeskLocale = resolveZendeskLocale(projectLocale, input.zendeskLocales);
    if (!zendeskLocale) {
      return { projectLocale, zendeskLocale: null, skippedReason: "target_locale_unmapped" };
    }
    if (zendeskLocale === sourceLocale) {
      return { projectLocale, zendeskLocale: null, skippedReason: "target_locale_is_source" };
    }
    if (
      taken.has(zendeskLocale) ||
      (takenExactly.has(zendeskLocale) && !isExact(projectLocale, zendeskLocale))
    ) {
      return { projectLocale, zendeskLocale: null, skippedReason: "target_locale_shared" };
    }
    taken.add(zendeskLocale);
    return { projectLocale, zendeskLocale };
  });
  return { sourceLocale, targets };
}
