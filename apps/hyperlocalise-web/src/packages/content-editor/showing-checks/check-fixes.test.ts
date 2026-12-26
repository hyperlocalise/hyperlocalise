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
  actionableFormatChecks,
  applyQaSuggestion,
  presentQaIssue,
  qaHighlightTokens,
  worstActionableFormatCheckStatus,
} from "./check-fixes";

describe("content-editor-side-by-side-qa", () => {
  it("keeps only actionable checks and prefers fail over warn", () => {
    const checks = [
      {
        id: "pass",
        label: "Placeholders",
        status: "pass" as const,
        message: "OK",
      },
      {
        id: "warn",
        label: "Spelling",
        status: "warn" as const,
        message: "Maybe",
      },
      {
        id: "fail",
        label: "Length",
        status: "fail" as const,
        message: "Too long",
      },
    ];

    expect(actionableFormatChecks(checks).map((check) => check.id)).toEqual(["warn", "fail"]);
    expect(worstActionableFormatCheckStatus(checks)).toBe("fail");
    expect(worstActionableFormatCheckStatus(checks.slice(0, 2))).toBe("warn");
    expect(worstActionableFormatCheckStatus([checks[0]])).toBeNull();
  });

  it("offers the fix of a grammar mistake that a scan found", () => {
    expect(
      presentQaIssue({
        id: "qa-grammar:Wrong case. Suggestion: den Hund",
        label: "Grammar",
        status: "warn",
        message: "Wrong case. Suggestion: den Hund",
        category: "qa",
        relatedTokens: ["der Hund", "den Hund"],
      }),
    ).toMatchObject({ message: "Wrong case", problemToken: "der Hund", suggestion: "den Hund" });
  });

  it("extracts a compact spelling issue and its first suggestion", () => {
    expect(
      presentQaIssue({
        id: "spelling",
        label: "Spelling",
        status: "warn",
        message: '"Drive" may be misspelled. Suggestions: Diverse, Driver.',
        relatedTokens: ["Drive", "Diverse", "Driver"],
      }),
    ).toEqual({
      label: "Spelling",
      message: '"Drive" may be misspelled',
      problemToken: "Drive",
      suggestion: "Diverse",
      status: "warn",
    });
  });

  it("parses a suggestion from the message when related tokens are missing", () => {
    expect(
      presentQaIssue({
        id: "spelling",
        label: "Spelling",
        status: "warn",
        message: '"Drive" may be misspelled. Suggestions: Diverse.',
      }).suggestion,
    ).toBe("Diverse");
  });

  it("keeps a glossary missing-term pair as a replacement suggestion", () => {
    expect(
      presentQaIssue({
        id: "glossary-missing-term-1",
        label: "Glossary",
        status: "warn",
        message: 'Glossary term "Cancel" requires "Stornierung".',
        category: "glossary",
        relatedTokens: ["Cancel", "Stornierung"],
      }).suggestion,
    ).toBe("Stornierung");
  });

  it("does not treat token lists as replacements", () => {
    expect(
      presentQaIssue({
        id: "qa-escaped-char-mismatch",
        label: "Escaped characters",
        status: "warn",
        message: "Target introduces escaped characters (\\t, \\n) that are not in the source.",
        category: "qa",
        relatedTokens: ["\\t", "\\n"],
      }).suggestion,
    ).toBeUndefined();
    expect(
      presentQaIssue({
        id: "scan-placeholder-mismatch",
        label: "Placeholders",
        status: "fail",
        message: "Target is missing placeholders ({name}).",
        category: "placeholder",
        relatedTokens: ["{name}", "{count}"],
      }).suggestion,
    ).toBeUndefined();
    expect(
      presentQaIssue({
        id: "scan-placeholder-mismatch",
        label: "Placeholders",
        status: "fail",
        message: "Target is missing placeholders ({name}). Suggestions: {count}.",
        category: "placeholder",
        relatedTokens: ["{name}"],
      }).suggestion,
    ).toBeUndefined();
  });

  it("treats a guideline quote and suggestion as a replacement", () => {
    expect(
      presentQaIssue({
        id: "guideline-0",
        label: "Guideline",
        status: "warn",
        category: "qa",
        message: "Use the formal vous. Suggestion: vous",
        relatedTokens: ["tu", "vous"],
      }),
    ).toMatchObject({
      message: "Use the formal vous",
      problemToken: "tu",
      suggestion: "vous",
    });
    expect(
      qaHighlightTokens(
        {
          id: "guideline-0",
          label: "Guideline",
          status: "warn",
          message: "Use the formal vous. Suggestion: vous",
          relatedTokens: ["tu", "vous"],
        },
        "Peux-tu aider ?",
      ),
    ).toEqual(["tu"]);
  });

  it("replaces the first problem token when applying a suggestion", () => {
    expect(applyQaSuggestion("Drive the product", "Drive", "Diverse")).toBe("Diverse the product");
    expect(applyQaSuggestion("No match", "Drive", "Diverse")).toBe("No match");
  });

  it("replaces a missing glossary source term only when it is a whole word", () => {
    expect(
      applyQaSuggestion("Please Saved the file", "Save", "Speichern", { wholeTerm: true }),
    ).toBe("Please Saved the file");
    expect(
      applyQaSuggestion("Saved. Please Save now.", "Save", "Speichern", { wholeTerm: true }),
    ).toBe("Saved. Please Speichern now.");
    expect(
      applyQaSuggestion("Please save the file", "Save", "Speichern", { wholeTerm: true }),
    ).toBe("Please Speichern the file");
  });

  it("highlights the problem token only when it appears in the translation", () => {
    const check = {
      id: "spelling",
      label: "Spelling",
      status: "warn" as const,
      message: '"Drive" may be misspelled.',
      relatedTokens: ["Drive", "Diverse"],
    };

    expect(qaHighlightTokens(check, "Drive the product")).toEqual(["Drive"]);
    expect(qaHighlightTokens(check, "Diverse the product")).toEqual([]);
    expect(qaHighlightTokens(undefined, "Drive the product")).toEqual([]);
  });

  it("does not highlight a glossary source term that only appears inside another word", () => {
    const check = {
      id: "glossary-missing-term-1",
      label: "Glossary",
      status: "warn" as const,
      message: 'Glossary term "Save" requires "Speichern".',
      category: "glossary" as const,
      relatedTokens: ["Save", "Speichern"],
    };

    expect(qaHighlightTokens(check, "Please Saved the file")).toEqual([]);
    expect(qaHighlightTokens(check, "Saved. Please Save now.")).toEqual(["Save"]);
  });
});
