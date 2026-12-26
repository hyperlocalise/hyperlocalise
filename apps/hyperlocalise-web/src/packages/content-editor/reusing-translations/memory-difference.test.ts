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

import type { ContentEditorTranslationMemoryMatch } from "@/packages/strings/describing-strings/string-types";

import { memoryMatchesThatDiffer, type MemoryComparedTranslation } from "./memory-difference";

const exact = (
  targetText: string,
  rest: Partial<ContentEditorTranslationMemoryMatch> = {},
): ContentEditorTranslationMemoryMatch => ({
  id: targetText,
  sourceText: "Go to checkout",
  targetText,
  matchPercent: 100,
  matchKind: "exact",
  ...rest,
});

const differing = (
  matches: ContentEditorTranslationMemoryMatch[] | undefined,
  text: string,
  rest: Partial<MemoryComparedTranslation> = {},
) =>
  memoryMatchesThatDiffer(matches, {
    text,
    sourceText: "Go to checkout",
    targetLocale: "fr-FR",
    ...rest,
  }).map((match) => match.id);

describe("memoryMatchesThatDiffer", () => {
  it("names the exact matches that say something else", () => {
    expect(differing([exact("Passer la commande")], "Passer au paiement")).toEqual([
      "Passer la commande",
    ]);
    expect(differing([exact("Passer la commande")], "passer la commande")).toHaveLength(1);
  });

  it("is quiet when the translation agrees with any of them", () => {
    const matches = [exact("Passer la commande"), exact("Passer au paiement")];
    expect(differing(matches, "Passer au paiement")).toEqual([]);
    expect(differing(matches, "Payer")).toHaveLength(2);
  });

  it("is quiet without a translation or matches", () => {
    expect(differing([exact("Passer la commande")], " ")).toEqual([]);
    expect(differing(undefined, "Payer")).toEqual([]);
  });

  it.each<[string, Partial<ContentEditorTranslationMemoryMatch>]>([
    ["is fuzzy", { matchPercent: 92, matchKind: "fuzzy" }],
    ["scores 100 for another source text", { matchKind: "fuzzy" }],
    ["needs review", { needsReview: true }],
    ["has a penalty", { matchKind: "context", matchPenalty: 1 }],
    ["comes from another language", { matchLocale: "fr-CA" }],
  ])("is quiet about a match that %s", (_, rest) => {
    expect(differing([exact("Passer la commande", rest)], "Payer")).toEqual([]);
  });

  it("does not count outer spaces, line ends or how accents are stored", () => {
    expect(differing([exact("Créer\nun compte")], " Cre\u0301er\r\nun compte ")).toEqual([]);
  });

  it("compares a plural form only with an entry for the same key", () => {
    const form = { isPluralForm: true };
    expect(differing([exact("plików")], "pliki", form)).toEqual([]);
    expect(
      differing([exact("plików", { matchKind: "context", matchPercent: 101 })], "pliki", form),
    ).toEqual(["plików"]);
  });

  it("does not mark a plural that keeps the forms the match lacks", () => {
    const plural = {
      sourceText: "{n, plural, one {# file} other {# files}}",
      messageFormat: "icu",
      targetLocale: "pl-PL",
    };
    const matches = [exact("{n, plural, one {# plik} other {# pliku}}")];
    const translation = "{n, plural, one {# plik} few {# pliki} many {# plików} other {# pliku}}";
    expect(differing(matches, translation, plural)).toEqual([]);
    expect(differing(matches, translation.replace("# plik}", "# dokument}"), plural)).toHaveLength(
      1,
    );
  });
});
