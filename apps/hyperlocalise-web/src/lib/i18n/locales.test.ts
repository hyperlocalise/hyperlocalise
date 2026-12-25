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
  canonicalizeLocale,
  COMMON_LOCALES,
  getLocaleFlagEmoji,
  getLocaleLabel,
  isRtlLocale,
  localeBadgeCode,
  localeDirection,
  normalizeProjectLocalePatch,
  normalizeProjectLocales,
  normalizeTargetLocales,
} from "./locales";

describe("locales", () => {
  it("exposes common locales with language-only English first", () => {
    expect(COMMON_LOCALES).toHaveLength(57);
    expect(COMMON_LOCALES[0]).toBe("en");
    expect(COMMON_LOCALES).toContain("en-US");
    expect(COMMON_LOCALES).toContain("zh-TW");
  });

  it("maps locales to regional flag emoji", () => {
    expect(getLocaleFlagEmoji("en-US")).toBe("🇺🇸");
    expect(getLocaleFlagEmoji("vi")).toBe("🇻🇳");
    expect(getLocaleFlagEmoji("zh-CN")).toBe("🇨🇳");
    expect(getLocaleFlagEmoji("fr-FR")).toBe("🇫🇷");
    expect(getLocaleFlagEmoji("")).toBeNull();
  });

  it("uses the flag of the country a language without a region belongs to", () => {
    expect(getLocaleFlagEmoji("de")).toBe("🇩🇪");
    expect(getLocaleFlagEmoji("ja")).toBe("🇯🇵");
    expect(getLocaleFlagEmoji("no")).toBe("🇳🇴");
    expect(getLocaleFlagEmoji("kk")).toBe("🇰🇿");
  });

  it("has no flag when a language belongs to no single country", () => {
    for (const locale of ["ar", "ca", "cy", "ta", "zh-Hant", "es-419", "eo"]) {
      expect(getLocaleFlagEmoji(locale), locale).toBeNull();
    }
  });

  it("follows a region that is written out", () => {
    expect(getLocaleFlagEmoji("ar-EG")).toBe("🇪🇬");
    expect(getLocaleFlagEmoji("ca-ES")).toBe("🇪🇸");
    expect(getLocaleFlagEmoji("zh-Hant-TW")).toBe("🇹🇼");
  });

  it("has no flag for test languages", () => {
    expect(getLocaleFlagEmoji("en-XA")).toBeNull();
  });

  it("uses the language subtag where a flag would be", () => {
    expect(localeBadgeCode("vi-VN")).toBe("VI");
    expect(localeBadgeCode("es-419")).toBe("ES");
    expect(localeBadgeCode("zh-Hant-TW")).toBe("ZH");
  });

  it("names a language in the language that is asked for", () => {
    expect(getLocaleLabel("ca")).toBe("Catalan");
    expect(getLocaleLabel("ca", "fr")).toBe("catalan");
    expect(getLocaleLabel("zh-Hant")).toBe("Chinese (Traditional)");
    expect(getLocaleLabel("sr-Latn-RS")).toBe("Serbian (Latin, Serbia)");
  });

  it("canonicalizes BCP-47 tags", () => {
    expect(canonicalizeLocale("en-us")).toBe("en-US");
    expect(canonicalizeLocale("zh-hant-tw")).toBe("zh-Hant-TW");
    expect(canonicalizeLocale("")).toBeNull();
    expect(canonicalizeLocale("not-a-locale!!!")).toBeNull();
  });

  it("dedupes target locales by canonical form while preserving insertion order", () => {
    expect(normalizeTargetLocales(["fr-fr", "de-DE", "fr-FR"])).toEqual(["fr-FR", "de-DE"]);
  });

  it("allows partial locale patch when the other side is unset on legacy projects", () => {
    expect(
      normalizeProjectLocalePatch({
        existingSourceLocale: null,
        existingTargetLocales: [],
        targetLocales: ["fr-FR"],
      }),
    ).toEqual({ targetLocales: ["fr-FR"] });

    expect(
      normalizeProjectLocalePatch({
        existingSourceLocale: null,
        existingTargetLocales: [],
        sourceLocale: "en-US",
      }),
    ).toEqual({ sourceLocale: "en-US" });
  });

  it("runs cross-field checks when both sides are configured after merge", () => {
    expect(
      normalizeProjectLocalePatch({
        existingSourceLocale: "en-US",
        existingTargetLocales: [],
        targetLocales: ["en-us"],
      }),
    ).toEqual({ error: "source_in_targets" });
  });

  it("rejects source locale in targets", () => {
    expect(
      normalizeProjectLocales({
        sourceLocale: "en-US",
        targetLocales: ["fr-FR", "en-us"],
      }),
    ).toEqual({ error: "source_in_targets" });
  });

  it("normalizes valid project locale pairs", () => {
    expect(
      normalizeProjectLocales({
        sourceLocale: "en",
        targetLocales: ["fr-FR", "de-DE"],
      }),
    ).toEqual({
      sourceLocale: "en",
      targetLocales: ["fr-FR", "de-DE"],
    });
  });

  it("builds human-readable labels", () => {
    expect(getLocaleLabel("fr-FR")).toContain("French");
  });

  it("detects rtl locales", () => {
    expect(isRtlLocale("ar-SA")).toBe(true);
    expect(isRtlLocale("en-US")).toBe(false);
    expect(localeDirection("he-IL")).toBe("rtl");
    expect(localeDirection("fr-FR")).toBe("ltr");
  });
});
