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
import { describe, expect, it } from "vite-plus/test";

import { laraLanguageFor } from "./lara-languages";

// From https://developers.laratranslate.com/docs/supported-languages.
const LISTED = [
  "en-US",
  "en-GB",
  "es-ES",
  "fr-FR",
  "nb-NO",
  "pa-IN",
  "sr-ME",
  "sr-Cyrl-RS",
  "sr-Latn-RS",
  "zh-CN",
  "zh-TW",
  "zh-HK",
];

describe("laraLanguageFor", () => {
  it.each([
    ["en-GB", "en-GB"],
    ["fr", "fr-FR"],
    // Lara falls back to the base language for a region it doesn't list.
    ["es-CO", "es-CO"],
    ["es_CO", "es-CO"],
    ["no", "nb-NO"],
    ["zh-Hans", "zh-CN"],
    // The base language would be Simplified Chinese.
    ["zh-Hant", "zh-TW"],
    ["zh-Hant-HK", "zh-HK"],
    ["zh-MO", "zh-HK"],
    ["sr", "sr-Cyrl-RS"],
    ["sr-Latn", "sr-Latn-RS"],
  ])("sends %s as %s", (locale, expected) => {
    expect(laraLanguageFor(locale, LISTED)).toBe(expected);
  });

  it.each([
    ["zh-Hant", "zh-TW"],
    ["fr-FR", "fr-FR"],
  ])("sends %s as %s when the list can't be read", (locale, expected) => {
    expect(laraLanguageFor(locale, null)).toBe(expected);
  });

  it.each(["tlh", "pa-Arab", "not a locale"])("refuses %s", (locale) => {
    expect(laraLanguageFor(locale, LISTED)).toBeNull();
  });
});
