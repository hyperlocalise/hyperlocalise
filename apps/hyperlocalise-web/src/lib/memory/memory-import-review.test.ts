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
  initialMemoryImportLocaleMapping,
  memoryImportMappingKeepsUnits,
  readMemoryImportLocaleMapping,
  readMemoryImportReview,
} from "./memory-import-review";

const locales = [
  { locale: "en", sourceUnits: 3, targetUnits: 0, suggestedLocale: "en-US" },
  { locale: "fr-FR", sourceUnits: 0, targetUnits: 2 },
  { locale: "ja", sourceUnits: 0, targetUnits: 1, suggestedLocale: "ja-JP" },
];

describe("readMemoryImportReview", () => {
  it("returns nothing for an import that only has the older counts", () => {
    expect(readMemoryImportReview(null)).toBeNull();
    expect(readMemoryImportReview({ totalRead: 3, created: 3 })).toBeNull();
  });

  it("reads the summary and fills in what is left out", () => {
    expect(readMemoryImportReview({ locales, summary: { new: 2 }, reportReady: true })).toEqual({
      locales,
      summary: { new: 2, updated: 0, unchanged: 0, skipped: 0, skippedReasons: [] },
      sampleChanges: [],
      reportReady: true,
    });
  });
});

describe("initialMemoryImportLocaleMapping", () => {
  it("starts from the suggested locales", () => {
    expect(readMemoryImportLocaleMapping({})).toBeNull();
    expect(initialMemoryImportLocaleMapping(locales, null)).toEqual({
      en: "en-US",
      "fr-FR": "fr-FR",
      ja: "ja-JP",
    });
  });

  it("keeps what was chosen, and the file's locale for a language that was not mapped", () => {
    const chosen = readMemoryImportLocaleMapping({ localeMapping: { en: "en-GB", ja: null } });
    expect(initialMemoryImportLocaleMapping(locales, chosen)).toEqual({
      en: "en-GB",
      "fr-FR": "fr-FR",
      ja: null,
    });
  });
});

describe("memoryImportMappingKeepsUnits", () => {
  it("needs a source and a target language", () => {
    expect(memoryImportMappingKeepsUnits(locales, { en: "en-US", "fr-FR": null, ja: "ja" })).toBe(
      true,
    );
    expect(memoryImportMappingKeepsUnits(locales, { en: null, "fr-FR": "fr-FR", ja: "ja" })).toBe(
      false,
    );
    expect(memoryImportMappingKeepsUnits(locales, { en: "en", "fr-FR": null, ja: null })).toBe(
      false,
    );
  });
});
