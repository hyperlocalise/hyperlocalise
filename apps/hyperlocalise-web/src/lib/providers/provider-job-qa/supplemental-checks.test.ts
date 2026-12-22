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
import { collectSupplementalQaFindings } from "./supplemental-checks";
import type { ExternalTmsTranslationUnit } from "@/lib/providers/jobs/tms-provider-types";

function unit(overrides: Partial<ExternalTmsTranslationUnit> = {}): ExternalTmsTranslationUnit {
  return {
    externalStringId: "1",
    key: "test",
    sourceText: "source",
    translations: [],
    ...overrides,
  };
}

const baseOptions = {
  targetLocales: ["fr"],
  sourceLocale: "en",
};

describe("supplemental-checks glossary matching", () => {
  it("should match basic word terms", () => {
    const findings = collectSupplementalQaFindings(
      unit({
        sourceText: "Save your work",
        translations: [{ locale: "fr", text: "Sauvegarder" }],
      }),
      {
        ...baseOptions,
        glossaryTerms: [
          {
            sourceTerm: "Save",
            targetTerm: "Enregistrer",
            targetLocale: "fr",
            forbidden: false,
            caseSensitive: false,
          },
        ],
      },
    );

    expect(findings.some((f) => f.checkType === "glossary_violation")).toBe(true);
  });

  it("should match terms with non-word characters at the end (e.g., C#)", () => {
    const findings = collectSupplementalQaFindings(
      unit({
        sourceText: "Learning C# today",
        translations: [{ locale: "fr", text: "Apprendre C#" }],
      }),
      {
        ...baseOptions,
        glossaryTerms: [
          {
            sourceTerm: "C#",
            targetTerm: "C# (langage)",
            targetLocale: "fr",
            forbidden: false,
            caseSensitive: false,
          },
        ],
      },
    );

    expect(findings.some((f) => f.checkType === "glossary_violation")).toBe(true);
  });

  it("should match terms with non-word characters at the start (e.g., .NET)", () => {
    const findings = collectSupplementalQaFindings(
      unit({
        sourceText: "Using .NET framework",
        translations: [{ locale: "fr", text: "Utilisation de .NET" }],
      }),
      {
        ...baseOptions,
        glossaryTerms: [
          {
            sourceTerm: ".NET",
            targetTerm: ".NET Framework",
            targetLocale: "fr",
            forbidden: false,
            caseSensitive: false,
          },
        ],
      },
    );

    expect(findings.some((f) => f.checkType === "glossary_violation")).toBe(true);
  });

  it("should match terms with punctuation (e.g., Go!)", () => {
    const findings = collectSupplementalQaFindings(
      unit({
        sourceText: "Let's Go!",
        translations: [{ locale: "fr", text: "Allons-y !" }],
      }),
      {
        ...baseOptions,
        glossaryTerms: [
          {
            sourceTerm: "Go!",
            targetTerm: "En avant !",
            targetLocale: "fr",
            forbidden: false,
            caseSensitive: false,
          },
        ],
      },
    );

    expect(findings.some((f) => f.checkType === "glossary_violation")).toBe(true);
  });

  it("should NOT match if the term is part of a larger word", () => {
    const findings = collectSupplementalQaFindings(
      unit({
        sourceText: "Scabbard",
        translations: [{ locale: "fr", text: "Fourreau" }],
      }),
      {
        ...baseOptions,
        glossaryTerms: [
          {
            sourceTerm: "cab",
            targetTerm: "taxi",
            targetLocale: "fr",
            forbidden: false,
            caseSensitive: false,
          },
        ],
      },
    );

    expect(findings.some((f) => f.checkType === "glossary_violation")).toBe(false);
  });

  it("scopes glossary checks to the target locale being evaluated", () => {
    const findings = collectSupplementalQaFindings(
      unit({
        sourceText: "checkout",
        translations: [
          { locale: "fr", text: "Paiement" },
          { locale: "de", text: "Kasse" },
        ],
      }),
      {
        targetLocales: ["fr", "de"],
        sourceLocale: "en",
        glossaryTerms: [
          {
            sourceTerm: "checkout",
            targetTerm: "Paiement",
            targetLocale: "fr",
            forbidden: false,
            caseSensitive: false,
          },
          {
            sourceTerm: "checkout",
            targetTerm: "Kasse",
            targetLocale: "de",
            forbidden: false,
            caseSensitive: false,
          },
        ],
      },
    );

    expect(findings).toEqual([]);
  });

  it("flags forbidden target terms by matching the deprecated target text", () => {
    const findings = collectSupplementalQaFindings(
      unit({
        sourceText: "Proceed to checkout",
        translations: [{ locale: "fr", text: "Aller a la caisse" }],
      }),
      {
        ...baseOptions,
        glossaryTerms: [
          {
            sourceTerm: "checkout",
            targetTerm: "caisse",
            targetLocale: "fr",
            forbidden: true,
            caseSensitive: false,
          },
        ],
      },
    );

    expect(findings.some((finding) => finding.checkType === "glossary_violation")).toBe(true);
    expect(findings.some((finding) => finding.message.includes("caisse"))).toBe(true);
  });

  it("deduplicates forbidden target checks across source synonyms", () => {
    const findings = collectSupplementalQaFindings(
      unit({
        sourceText: "Proceed to checkout",
        translations: [{ locale: "fr", text: "Aller a la caisse" }],
      }),
      {
        ...baseOptions,
        glossaryTerms: [
          {
            sourceTerm: "checkout",
            targetTerm: "caisse",
            targetLocale: "fr",
            forbidden: true,
            caseSensitive: false,
          },
          {
            sourceTerm: "cart",
            targetTerm: "caisse",
            targetLocale: "fr",
            forbidden: true,
            caseSensitive: false,
          },
        ],
      },
    );

    const forbiddenFindings = findings.filter(
      (finding) => finding.checkType === "glossary_violation",
    );
    expect(forbiddenFindings).toHaveLength(1);
  });

  it.each([
    ["Eat an apple", true],
    ["Buy an Apple", false],
  ])("lets a higher-priority term override a rule in %s", (sourceText, reported) => {
    const findings = collectSupplementalQaFindings(
      unit({ sourceText, translations: [{ locale: "fr", text: "Autre chose" }] }),
      {
        ...baseOptions,
        glossaryTerms: [
          {
            sourceTerm: "apple",
            targetTerm: "pomme",
            targetLocale: "fr",
            forbidden: false,
            caseSensitive: false,
            overriddenBy: [{ sourceTerm: "Apple", caseSensitive: true }],
          },
        ],
      },
    );
    expect(findings.some((finding) => finding.checkType === "glossary_violation")).toBe(reported);
  });
});
