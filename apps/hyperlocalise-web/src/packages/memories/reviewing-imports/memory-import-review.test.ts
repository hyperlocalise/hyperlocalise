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
  groupMemoryImportIssues,
  initialMemoryImportLocaleMapping,
  memoryImportMappingKeepsUnits,
  memoryImportOutcome,
  otherMemoryImportDiagnostics,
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
      skippedReportReady: false,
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

describe("memoryImportOutcome", () => {
  const outcome = (
    summary: Partial<Record<"new" | "updated" | "unchanged" | "skipped", number>>,
    reasons: string[] = [],
    changes: { status?: string; failureCode?: string } = {},
  ) =>
    memoryImportOutcome({
      operation: "import",
      status: "completed",
      failureCode: null,
      counts: {
        locales,
        summary: {
          new: 0,
          ...summary,
          skippedReasons: reasons.map((reason) => ({ reason, units: 1 })),
        },
      },
      ...changes,
    });

  it("tells nothing imported from partly imported", () => {
    expect(outcome({ skipped: 3 }, ["source_exists"])).toBe("nothing");
    expect(outcome({ new: 2, skipped: 1 }, ["missing_text"])).toBe("partial");
    expect(outcome({ new: 2 })).toBe("complete");
    expect(outcome({ unchanged: 2 })).toBe("unchanged");
    expect(outcome({}, [], { status: "failed" })).toBe("failed");
    expect(outcome({}, [], { status: "failed", failureCode: "memory_import_cancelled" })).toBe(
      "cancelled",
    );
  });

  it("does not call an import partial for a language that was skipped on purpose", () => {
    expect(outcome({ new: 2, skipped: 5 }, ["locale_skipped"])).toBe("complete");
  });

  it("knows no outcome of a running or an older import", () => {
    expect(outcome({ new: 2 }, [], { status: "running" })).toBeNull();
    expect(
      memoryImportOutcome({
        operation: "import",
        status: "completed",
        failureCode: null,
        counts: { created: 2 },
      }),
    ).toBeNull();
  });
});

describe("groupMemoryImportIssues", () => {
  const diagnostic = (code: string, unitIndex: number, message = `Row ${unitIndex}`) => ({
    severity: "warning" as const,
    code,
    message,
    unitIndex,
  });

  it("groups the skipped rows by reason, with what the importer said", () => {
    const diagnostics = [
      diagnostic("source_exists_with_different_translation", 4, "Already there"),
      diagnostic("source_exists_with_different_translation", 5, "Already there"),
      diagnostic("unsupported_column", 1, "Ignored a column"),
    ];
    const issues = groupMemoryImportIssues(
      {
        new: 0,
        updated: 0,
        unchanged: 0,
        skipped: 2,
        skippedReasons: [{ reason: "source_exists", units: 2, rows: [4, 5] }],
      },
      diagnostics,
    );
    expect(issues).toEqual([
      { code: "source_exists", units: 2, rows: [4, 5], details: ["Already there"] },
    ]);
    expect(otherMemoryImportDiagnostics(issues, diagnostics)).toEqual([diagnostics[2]]);
  });

  it("uses the diagnostics of a file that could not be read", () => {
    expect(
      groupMemoryImportIssues(null, [
        diagnostic("invalid_tu", 2, "One language"),
        diagnostic("invalid_tu", 7, "One language"),
      ]),
    ).toEqual([{ code: "invalid_tu", units: 2, rows: [2, 7], details: ["One language"] }]);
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
