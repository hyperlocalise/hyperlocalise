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
  glossaryTermsForTargetLocale,
  validateGlossaryForTranslationUnits,
  validateGlossaryTermsInTranslation,
} from "./validate-glossary-terms-in-translation";

describe("glossaryTermsForTargetLocale", () => {
  it("falls back from the region to the language", () => {
    const terms = [
      { targetLocale: "fr", targetTerm: "a" },
      { targetLocale: "de-DE", targetTerm: "b" },
    ];
    expect(glossaryTermsForTargetLocale(terms, "fr-FR")).toEqual([terms[0]]);
    expect(glossaryTermsForTargetLocale(terms, "de_de")).toEqual([terms[1]]);
    expect(glossaryTermsForTargetLocale(terms, "es-ES")).toEqual([]);
  });

  it("prefers exact-locale terms over language terms", () => {
    const terms = [
      { targetLocale: "fr", targetTerm: "a" },
      { targetLocale: "fr-CA", targetTerm: "b" },
    ];
    expect(glossaryTermsForTargetLocale(terms, "fr-CA")).toEqual([terms[1]]);
  });
});

describe("validateGlossaryTermsInTranslation", () => {
  it("matches target terms exactly, without the source-side English variants", () => {
    const failures = validateGlossaryTermsInTranslation({
      sourceText: "Go shopping for marketing tools.",
      translatedText: "Besuchen Sie unseren Shop für Mark-Werkzeuge.",
      terms: [
        { sourceTerm: "shopping", targetTerm: "Shopping", targetLocale: "de-DE", forbidden: true },
        {
          sourceTerm: "marketing",
          targetTerm: "Marketing",
          targetLocale: "de-DE",
          forbidden: false,
        },
      ],
    });

    expect(failures).toEqual([
      {
        sourceTerm: "marketing",
        targetTerm: "Marketing",
        forbidden: false,
        reason: "missing_preferred_term",
      },
    ]);
  });

  it("matches terms on word boundaries, not inside other words", () => {
    const failures = validateGlossaryTermsInTranslation({
      sourceText: "Start the import.",
      translatedText: "Démarrez l'import.",
      terms: [
        { sourceTerm: "art", targetTerm: "art", targetLocale: "fr-FR", forbidden: false },
        { sourceTerm: "import", targetTerm: "port", targetLocale: "fr-FR", forbidden: true },
      ],
    });

    expect(failures).toEqual([]);
  });

  it("finds terms in scripts written without spaces", () => {
    const failures = validateGlossaryTermsInTranslation({
      sourceText: "Book now",
      translatedText: "今すぐ予約する",
      terms: [{ sourceTerm: "book", targetTerm: "予約", targetLocale: "ja-JP", forbidden: false }],
    });

    expect(failures).toEqual([]);
  });

  it("does not match a term inside a word with combining marks", () => {
    const failures = validateGlossaryTermsInTranslation({
      sourceText: "Hindi",
      translatedText: "हिंदी",
      terms: [{ sourceTerm: "Hindi", targetTerm: "हि", targetLocale: "hi-IN", forbidden: true }],
    });

    expect(failures).toEqual([]);
  });

  it("accepts an admitted term in place of the preferred term", () => {
    const failures = validateGlossaryTermsInTranslation({
      sourceText: "Open your account.",
      translatedText: "Öffnen Sie Ihren Account.",
      terms: [
        {
          sourceTerm: "account",
          targetTerm: "Konto",
          targetLocale: "de-DE",
          forbidden: false,
          acceptedTargetTerms: ["Account"],
        },
      ],
    });

    expect(failures).toEqual([]);
  });

  it("includes approved preferred terms only when source term appears", () => {
    const failures = validateGlossaryTermsInTranslation({
      sourceText: "Welcome to Hyperlocalise.",
      translatedText: "Bienvenue.",
      terms: [
        {
          sourceTerm: "Hyperlocalise",
          targetTerm: "Hyperlocalise",
          targetLocale: "fr-FR",
          forbidden: false,
        },
      ],
    });

    expect(failures).toEqual([
      {
        sourceTerm: "Hyperlocalise",
        targetTerm: "Hyperlocalise",
        forbidden: false,
        reason: "missing_preferred_term",
      },
    ]);
  });

  it("flags forbidden target terms", () => {
    const failures = validateGlossaryTermsInTranslation({
      sourceText: "Click the workspace settings.",
      translatedText: "Cliquez sur les paramètres de workspace.",
      terms: [
        {
          sourceTerm: "workspace",
          targetTerm: "workspace",
          targetLocale: "fr-FR",
          forbidden: true,
        },
      ],
    });

    expect(failures).toEqual([
      {
        sourceTerm: "workspace",
        targetTerm: "workspace",
        forbidden: true,
        reason: "contains_forbidden_term",
      },
    ]);
  });

  it("ignores terms with no configured constraint", () => {
    const failures = validateGlossaryTermsInTranslation({
      sourceText: "Click the workspace settings.",
      translatedText: "Cliquez sur les paramètres.",
      terms: [
        {
          sourceTerm: "workspace",
          targetTerm: "espace de travail",
          targetLocale: "fr-FR",
          forbidden: null,
        },
      ],
    });

    expect(failures).toEqual([]);
  });

  it("respects case-sensitive glossary matching", () => {
    const failures = validateGlossaryTermsInTranslation({
      sourceText: "Use API credentials.",
      translatedText: "Utilisez api credentials.",
      terms: [
        {
          sourceTerm: "API",
          targetTerm: "API",
          targetLocale: "fr-FR",
          forbidden: false,
          caseSensitive: true,
        },
      ],
    });

    expect(failures).toEqual([
      {
        sourceTerm: "API",
        targetTerm: "API",
        forbidden: false,
        reason: "missing_preferred_term",
      },
    ]);
  });
});

describe("validateGlossaryForTranslationUnits", () => {
  it("validates each translation unit with locale-scoped glossary terms", () => {
    const failuresByUnit = validateGlossaryForTranslationUnits(
      [
        {
          externalStringId: "1",
          key: "hello",
          sourceText: "Hello {name}",
          locale: "fr",
          translatedText: "Bonjour",
        },
        {
          externalStringId: "2",
          key: "save",
          sourceText: "Save",
          locale: "de",
          translatedText: "Speichern",
        },
      ],
      [
        {
          sourceTerm: "Hello",
          targetTerm: "Salut",
          targetLocale: "fr",
          forbidden: false,
        },
        {
          sourceTerm: "Save",
          targetTerm: "Speichern",
          targetLocale: "de",
          forbidden: false,
        },
      ],
    );

    expect(failuresByUnit.get("1:fr")).toEqual([
      {
        sourceTerm: "Hello",
        targetTerm: "Salut",
        forbidden: false,
        reason: "missing_preferred_term",
      },
    ]);
    expect(failuresByUnit.has("2:de")).toBe(false);
  });
});
