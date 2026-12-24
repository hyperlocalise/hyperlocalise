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

import { mapProjectLocalesToZendesk, resolveZendeskLocale } from "./zendesk-locale";

describe("resolveZendeskLocale", () => {
  it.each([
    ["en", ["en-us", "fr"], "en-us"],
    ["fr-FR", ["en-us", "fr"], "fr"],
    ["pt-BR", ["pt", "pt-br"], "pt-br"],
    ["zh-Hans", ["zh-cn", "zh-tw"], "zh-cn"],
    ["zh-Hant", ["zh-cn", "zh-tw"], "zh-tw"],
    ["nb-NO", ["no"], "no"],
  ])("finds %s in %j", (locale, zendeskLocales, expected) => {
    expect(resolveZendeskLocale(locale, zendeskLocales)).toBe(expected);
  });

  it.each([
    ["ja", ["en-us", "fr"]],
    ["en", ["en-us", "en-gb"]],
    ["pt-BR", ["pt"]],
    ["pt", ["pt-br"]],
    ["zh-TW", ["zh-cn"]],
  ])("does not guess %s from %j", (locale, zendeskLocales) => {
    expect(resolveZendeskLocale(locale, zendeskLocales)).toBeNull();
  });
});

describe("mapProjectLocalesToZendesk", () => {
  it("gives each Zendesk language to one project locale, exact matches first", () => {
    const mapping = mapProjectLocalesToZendesk({
      projectSourceLocale: "en",
      projectTargetLocales: ["fr-CA", "fr", "de-AT", "de-CH", "en-US", "ja", "ja"],
      zendeskLocales: ["en-us", "fr", "de"],
    });
    expect(mapping).toEqual({
      sourceLocale: "en-us",
      targets: [
        { projectLocale: "fr-CA", zendeskLocale: null, skippedReason: "target_locale_shared" },
        { projectLocale: "fr", zendeskLocale: "fr" },
        { projectLocale: "de-AT", zendeskLocale: "de" },
        { projectLocale: "de-CH", zendeskLocale: null, skippedReason: "target_locale_shared" },
        { projectLocale: "en-US", zendeskLocale: null, skippedReason: "target_locale_is_source" },
        { projectLocale: "ja", zendeskLocale: null, skippedReason: "target_locale_unmapped" },
      ],
    });
  });
});
