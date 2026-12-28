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

/**
 * Languages whose letters are tall or detailed, so their text is one pixel larger. globals.css has
 * the same list, because CSS can't read this one. A test keeps them equal.
 */
export const LARGER_TEXT_LANGUAGES = [
  "ar",
  "fa",
  "ur",
  "ps",
  "sd",
  "ckb",
  "ug",
  "hi",
  "mr",
  "ne",
  "sa",
  "bn",
  "as",
  "pa",
  "gu",
  "or",
  "ta",
  "te",
  "kn",
  "ml",
  "si",
  "th",
  "lo",
  "km",
  "my",
  "bo",
  "dz",
  "am",
  "ti",
  "zh",
  "yue",
  "ja",
  "ko",
] as const;

const largerTextLanguages: ReadonlySet<string> = new Set(LARGER_TEXT_LANGUAGES);

/**
 * The `lang` attribute for text in a language, such as a source or a translation. The browser picks
 * line breaks and size by it, and screen readers their voice. Files also name languages like `zh_CN`
 * and `pt-rBR`, which browsers don't understand.
 */
export function contentLang(locale: string | null | undefined): string {
  return (locale ?? "").replaceAll("_", "-").replace(/-r(?=[A-Z]{2}$)/u, "-");
}

/** Whether text in this language is one pixel larger, and needs a higher line. */
export function needsLargerText(locale: string | null | undefined): boolean {
  const [language = ""] = contentLang(locale).toLowerCase().split("-");
  return largerTextLanguages.has(language);
}
