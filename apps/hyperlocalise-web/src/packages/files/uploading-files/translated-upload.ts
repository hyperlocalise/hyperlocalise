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
import {
  matchProjectLocale,
  type BilingualFileSummary,
} from "@/lib/projects/files/bilingual-file-inspection";

/**
 * A picked XLIFF file or String Catalog that already carries translations, and whether to
 * import them along with the source.
 */
export type TranslatedUpload = {
  summary: BilingualFileSummary;
  /** Project target locales the file translates, with how many units each has. */
  locales: Array<{ locale: string; translatedUnits: number }>;
  /** Locales the file translates that the project does not. */
  skippedLocales: string[];
  include: boolean;
};

/** Pairs a picked file's translated locales with the project's target locales. */
export function translatedUpload(
  summary: BilingualFileSummary,
  targetLocales: readonly string[],
  include: boolean,
): TranslatedUpload {
  const locales: TranslatedUpload["locales"] = [];
  const skippedLocales: string[] = [];
  for (const target of summary.targets) {
    if (target.translatedUnits === 0) continue;
    const locale = matchProjectLocale(target.locale, targetLocales);
    if (locale && !locales.some((entry) => entry.locale === locale)) {
      locales.push({ locale, translatedUnits: target.translatedUnits });
    } else if (!locale && target.locale) {
      skippedLocales.push(target.locale);
    }
  }
  return { summary, locales, skippedLocales, include: include && locales.length > 0 };
}
