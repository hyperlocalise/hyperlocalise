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
  formatChecksFromScanFindings,
  mapQaFindingToFormatCheck,
} from "./map-finding-to-format-check";

describe("mapQaFindingToFormatCheck", () => {
  it("maps scan findings onto CAT format-check ids", () => {
    expect(
      mapQaFindingToFormatCheck({
        checkType: "not_localized",
        severity: "error",
        category: "qa",
        message: "Target value is empty.",
        relatedTokens: [],
        sourceText: "Hello",
        targetText: "",
        key: "hello",
        targetLocale: "fr-FR",
      }),
    ).toEqual({
      id: "qa-not-localized",
      label: "Translation",
      status: "fail",
      message: "Target value is empty.",
      category: "qa",
      relatedTokens: [],
    });
  });

  it("tells several wrong characters in one Japanese string apart", () => {
    const spelling = (targetLocale: string) =>
      mapQaFindingToFormatCheck({
        checkType: "spelling",
        severity: "warning",
        category: "spelling",
        message: "Wrong kanji. Suggestion: 意見",
        relatedTokens: ["以見", "意見"],
        sourceText: "Opinion",
        targetText: "以見",
        key: "hello",
        targetLocale,
      });
    expect(spelling("ja-JP")).toMatchObject({
      id: "spelling-ai:Wrong kanji. Suggestion: 意見",
      category: "spelling",
    });
    expect(spelling("fr-FR")).toMatchObject({ id: "spelling" });
  });

  it("returns null for unknown check types", () => {
    expect(
      mapQaFindingToFormatCheck({
        checkType: "unknown",
        severity: "warning",
        category: "qa",
        message: "?",
        relatedTokens: [],
        sourceText: "Hello",
        targetText: "",
        key: "hello",
        targetLocale: "fr-FR",
      }),
    ).toBeNull();
  });

  it("reuses scan findings only when source and target text still match", () => {
    const finding = {
      checkType: "same_as_source",
      severity: "warning" as const,
      category: "qa",
      message: "Target value matches source.",
      relatedTokens: [],
      sourceText: "Save",
      targetText: "Save",
      translationKeyId: "key-1",
      key: "cta.save",
      targetLocale: "fr-FR",
    };

    expect(
      formatChecksFromScanFindings(
        [finding],
        { id: "key-1", key: "cta.save", targetLocale: "fr-FR", sourceText: "Save" },
        "Save",
      ),
    ).toHaveLength(1);
    expect(
      formatChecksFromScanFindings(
        [finding],
        { id: "key-1", key: "cta.save", targetLocale: "fr-FR", sourceText: "Save" },
        "Enregistrer",
      ),
    ).toEqual([]);
    expect(
      formatChecksFromScanFindings(
        [finding],
        { id: "key-1", key: "cta.save", targetLocale: "fr-FR", sourceText: "Save changes" },
        "Save",
      ),
    ).toEqual([]);
  });

  it("keeps only open findings as live checks", () => {
    const segment = { id: "key-1", key: "cta.save", targetLocale: "fr-FR", sourceText: "Save" };
    const finding = {
      checkType: "same_as_source",
      severity: "warning" as const,
      category: "qa",
      message: "Target value matches source.",
      relatedTokens: [],
      sourceText: "Save",
      targetText: "Save",
      translationKeyId: "key-1",
      key: "cta.save",
      targetLocale: "fr-FR",
    };

    expect(
      formatChecksFromScanFindings([{ ...finding, status: "open" as const }], segment, "Save"),
    ).toHaveLength(1);
    expect(
      formatChecksFromScanFindings([{ ...finding, status: "ignored" as const }], segment, "Save"),
    ).toEqual([]);
    expect(
      formatChecksFromScanFindings([{ ...finding, status: "resolved" as const }], segment, "Save"),
    ).toEqual([]);
  });
});
