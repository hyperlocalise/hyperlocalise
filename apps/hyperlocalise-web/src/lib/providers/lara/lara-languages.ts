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
/** Codes in use that name the same language as one on Lara's list. */
const LANGUAGE_ALIASES: Record<string, string> = { no: "nb" };

/** Regions Lara doesn't list that write like one it does: Macau like Hong Kong. */
const REGION_ALIASES: Record<string, string> = { MO: "HK" };
/**
 * Lara's codes for languages it lists in more than one script, for when its list can't be read.
 * See https://developers.laratranslate.com/docs/supported-languages.
 */
const SCRIPT_LANGUAGES = ["zh-CN", "zh-TW", "zh-HK", "sr-Cyrl-RS", "sr-Latn-RS"];

type LanguageParts = { language: string; script?: string; full: string };

/** The locale's language and script, with the likely ones filled in: `zh-TW` is `zh`, `Hant`. */
function languageParts(locale: string): LanguageParts | null {
  try {
    const parsed = new Intl.Locale(locale.replaceAll("_", "-"));
    const language = LANGUAGE_ALIASES[parsed.language] ?? parsed.language;
    const region = parsed.region && (REGION_ALIASES[parsed.region] ?? parsed.region);
    const likely = new Intl.Locale(parsed, { language, region }).maximize();
    return { language, script: likely.script, full: likely.toString() };
  } catch {
    return null;
  }
}

/**
 * The code to send Lara for a locale, or null when Lara does not translate it. Lara falls back to
 * the base language for a regional variant it doesn't list, so `es-CO` is sent as it is. A locale
 * in a script other than its language's usual one gets the listed code in that script: the list
 * has `zh-TW` but no `zh-Hant`, and the base language would be Simplified Chinese.
 *
 * Without the list, a locale is sent in the right script and Lara decides whether it knows it.
 */
export function laraLanguageFor(locale: string, listed: readonly string[] | null): string | null {
  if (!listed) return laraLanguageFor(locale, SCRIPT_LANGUAGES) ?? locale;
  const wanted = languageParts(locale);
  if (!wanted) return null;
  const sameWriting = listed.flatMap((code) => {
    const parts = languageParts(code);
    return parts && parts.language === wanted.language && parts.script === wanted.script
      ? [{ code, full: parts.full }]
      : [];
  });
  if (sameWriting.length === 0) return null;
  const exact = sameWriting.find((entry) => entry.full === wanted.full);
  if (exact) return exact.code;
  const usualScript = languageParts(wanted.language)?.script;
  return wanted.script === usualScript ? locale.replaceAll("_", "-") : sameWriting[0]!.code;
}
