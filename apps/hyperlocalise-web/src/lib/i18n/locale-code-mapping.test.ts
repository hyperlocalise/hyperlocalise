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

import {
  androidLocaleCode,
  exportLocaleCode,
  iosLocaleCode,
  localeCodeMappingSchema,
  normalizeLocaleCodeMapping,
  resolveExportPathTemplate,
  twoLetterLocaleCode,
  underscoreLocaleCode,
} from "./locale-code-mapping";

describe("platform locale codes", () => {
  it.each([
    ["en", "en", "en", "en", "en"],
    ["pt-BR", "pt-rBR", "pt-BR", "pt", "pt_BR"],
    ["zh-Hans", "b+zh+Hans", "zh-Hans", "zh", "zh_Hans"],
    ["zh-Hans-CN", "b+zh+Hans+CN", "zh-Hans-CN", "zh", "zh_Hans_CN"],
    ["es-419", "b+es+419", "es-419", "es", "es_419"],
    ["zh-CN", "zh-rCN", "zh-Hans", "zh", "zh_CN"],
    ["zh-TW", "zh-rTW", "zh-Hant", "zh", "zh_TW"],
    ["zh-HK", "zh-rHK", "zh-Hant-HK", "zh", "zh_HK"],
  ])("%s", (locale, android, ios, twoLetter, underscore) => {
    expect(androidLocaleCode(locale)).toBe(android);
    expect(iosLocaleCode(locale)).toBe(ios);
    expect(twoLetterLocaleCode(locale)).toBe(twoLetter);
    expect(underscoreLocaleCode(locale)).toBe(underscore);
  });
});

describe("exportLocaleCode", () => {
  it("uses the mapped code, matching the locale's spelling loosely", () => {
    expect(exportLocaleCode("pt-BR", { "pt-BR": "pt_BR" })).toBe("pt_BR");
    expect(exportLocaleCode("pt-BR", { pt_br: "br" })).toBe("br");
    expect(exportLocaleCode("fr", { "pt-BR": "pt_BR" })).toBe("fr");
    expect(exportLocaleCode("fr", null)).toBe("fr");
  });
});

describe("localeCodeMappingSchema", () => {
  it("accepts export codes and refuses paths", () => {
    expect(localeCodeMappingSchema.safeParse({ "pt-BR": "pt_BR" }).success).toBe(true);
    expect(localeCodeMappingSchema.safeParse({ "pt-BR": "../etc" }).success).toBe(false);
    expect(localeCodeMappingSchema.safeParse({ "pt-BR": "a/b" }).success).toBe(false);
    expect(localeCodeMappingSchema.safeParse({ "pt-BR": "." }).success).toBe(false);
    expect(localeCodeMappingSchema.safeParse({ "pt-BR": ".." }).success).toBe(false);
    expect(localeCodeMappingSchema.safeParse({ "pt-BR": "pt..BR" }).success).toBe(false);
    expect(localeCodeMappingSchema.safeParse({ "pt-BR": "pt.BR" }).success).toBe(true);
  });

  it("drops stored codes that are dot segments", () => {
    expect(normalizeLocaleCodeMapping({ "pt-BR": "..", fr: ".", de: "de.DE" })).toEqual({
      de: "de.DE",
    });
  });
});

describe("resolveExportPathTemplate", () => {
  it("resolves source and locale tokens", () => {
    expect(
      resolveExportPathTemplate({
        template: "app/src/main/res/values-{{androidCode}}/{{sourceName}}{{sourceExt}}",
        sourcePath: "res/values/strings.xml",
        locale: "pt-BR",
      }),
    ).toBe("app/src/main/res/values-pt-rBR/strings.xml");
    expect(
      resolveExportPathTemplate({
        template: "{{target}}/{{sourcePath}}",
        sourcePath: "/lang/en.json",
        locale: "pt-BR",
        mapping: { "pt-BR": "pt_BR" },
      }),
    ).toBe("pt_BR/lang/en.json");
    expect(
      resolveExportPathTemplate({
        template: "{{iosCode}}.lproj/[locale]-{{twoLetterCode}}-{{underscoreLocale}}{{sourceExt}}",
        sourcePath: "Localizable.strings",
        locale: "zh-CN",
      }),
    ).toBe("zh-Hans.lproj/zh-CN-zh-zh_CN.strings");
  });

  it("keeps every path inside the archive", () => {
    expect(
      resolveExportPathTemplate({
        template: "../../{{sourceDir}}/./{{target}}//x",
        sourcePath: "a/b.json",
        locale: "fr",
      }),
    ).toBe("a/fr/x");
  });
});
