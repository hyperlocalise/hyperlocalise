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

import { engineLanguageFor, olderCliMixesUpVariant } from "./own-key-engine-languages";

describe("engineLanguageFor", () => {
  // The same cases as TestDeepLTargetLanguageCode and TestGoogleLanguageCode in internal/mt.
  it.each([
    ["en-US", "EN-US", "en"],
    ["en-AU", "EN", "en"],
    ["pt", "PT", "pt"],
    ["pt-BR", "PT-BR", "pt"],
    ["pt-PT", "PT-PT", "pt-PT"],
    ["fr-CA", "FR-CA", "fr-CA"],
    ["fr-BE", "FR", "fr"],
    ["es-419", "ES-419", "es"],
    ["zh-CN", "ZH", "zh-CN"],
    ["zh-Hans", "ZH-HANS", "zh-CN"],
    ["zh-TW", "ZH-HANT", "zh-TW"],
    ["zh_HK", "ZH-HANT", "zh-TW"],
    ["zh-Hant-HK", "ZH-HANT", "zh-TW"],
    ["nb-NO", "NB", "no"],
    ["pa-Arab-PK", "PA", "pa-Arab"],
  ])("asks for %s as %s and %s", (locale, deepl, google) => {
    expect(engineLanguageFor("deepl", locale, "target", null)).toBe(deepl);
    expect(engineLanguageFor("google_translate", locale, "target", null)).toBe(google);
  });

  it("names a source language without its variant for DeepL", () => {
    expect(engineLanguageFor("deepl", "pt-PT", "source", null)).toBe("PT");
    expect(engineLanguageFor("deepl", "zh-TW", "source", null)).toBe("ZH");
  });

  it("is null for a language the engine does not list", () => {
    const listed = { sources: ["en"], targets: ["en-US", "en-GB", "fr"] };
    expect(engineLanguageFor("deepl", "en", "target", listed)).toBe("EN");
    expect(engineLanguageFor("deepl", "xh", "target", listed)).toBeNull();
    expect(engineLanguageFor("deepl", "fr", "source", listed)).toBeNull();
    expect(engineLanguageFor("deepl", "not a locale", "target", null)).toBeNull();
  });
});

it("knows the variants that older CLIs mix up", () => {
  expect(olderCliMixesUpVariant("google_translate", "pt-PT")).toBe(true);
  expect(olderCliMixesUpVariant("google_translate", "zh-TW")).toBe(false);
  expect(olderCliMixesUpVariant("deepl", "zh-TW")).toBe(true);
  expect(olderCliMixesUpVariant("deepl", "zh-Hant")).toBe(false);
  expect(olderCliMixesUpVariant("deepl", "pt-PT")).toBe(false);
});
