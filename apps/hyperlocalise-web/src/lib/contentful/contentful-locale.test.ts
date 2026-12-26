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
  collectEntryLocaleKeys,
  contentfulLocaleLanguage,
  normalizeContentfulLocaleTag,
  resolveContentfulLocaleKey,
  resolveContentfulSourceLocale,
  resolveContentfulTargetLocales,
} from "./contentful-locale";
import type { ContentfulEntry } from "./types";

describe("contentful locale resolution", () => {
  it("normalizes locale tags for comparison", () => {
    expect(normalizeContentfulLocaleTag("en_US")).toBe("en-us");
    expect(contentfulLocaleLanguage("en-US")).toBe("en");
  });

  it("matches exact locale tags case-insensitively", () => {
    expect(resolveContentfulLocaleKey("en-us", ["en-US", "fr-FR"])).toBe("en-US");
  });

  it("matches language-only configured locales to regional entry locales", () => {
    expect(resolveContentfulLocaleKey("en", ["en-US", "fr-FR"])).toBe("en-US");
    expect(resolveContentfulLocaleKey("fr", ["en-US", "fr-FR"])).toBe("fr-FR");
  });

  it("prefers the space default locale when multiple regional variants match", () => {
    expect(
      resolveContentfulLocaleKey("en", ["en-GB", "en-US"], {
        defaultLocale: "en-US",
      }),
    ).toBe("en-US");
  });

  it("resolves the configured source locale against space and entry locales", () => {
    const entry: ContentfulEntry = {
      sys: { id: "entry-1", version: 1 },
      fields: {
        title: {
          "en-US": "Hello",
        },
      },
    };

    expect(collectEntryLocaleKeys(entry)).toEqual(["en-US"]);
    expect(
      resolveContentfulSourceLocale({
        preferredSourceLocale: "en",
        spaceLocaleCodes: ["en-US", "fr-FR"],
        entryLocaleKeys: collectEntryLocaleKeys(entry),
        defaultLocale: "en-US",
      }),
    ).toBe("en-US");
  });

  it.each([
    ["the same locale", ["fr-ca"], ["en-US", "fr-CA"], ["fr-CA"], []],
    ["a language for its region", ["fr-CA"], ["en-US", "fr"], ["fr"], []],
    [
      "the only region of a language",
      ["fr", "de"],
      ["en-US", "fr-FR", "de-DE"],
      ["fr-FR", "de-DE"],
      [],
    ],
    ["no region when there are more", ["fr"], ["en-US", "fr-FR", "fr-CA"], [], ["fr"]],
    ["no other region", ["fr-CA", "ja"], ["en-US", "fr-FR"], [], ["fr-CA", "ja"]],
    ["never the source", ["en-GB", "en"], ["en-US", "fr-FR"], [], ["en-GB", "en"]],
    ["one target for each locale", ["fr-CA", "fr"], ["en-US", "fr"], ["fr"], ["fr-CA"]],
  ])("maps a target to %s", (_name, preferredLocales, spaceLocaleCodes, locales, skipped) => {
    expect(
      resolveContentfulTargetLocales({ preferredLocales, spaceLocaleCodes, sourceLocale: "en-US" }),
    ).toMatchObject({ locales, skipped });
  });

  it("keeps which target each locale stands for", () => {
    const { localeByTarget } = resolveContentfulTargetLocales({
      preferredLocales: ["fr-CA", "de", "ja"],
      spaceLocaleCodes: ["en-US", "fr", "de-DE"],
      sourceLocale: "en-US",
    });
    expect([...localeByTarget]).toEqual([
      ["fr-CA", "fr"],
      ["de", "de-DE"],
    ]);
  });
});
