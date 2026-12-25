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

import type { ContentEditorSegmentIntelligence } from "@/packages/strings/describing-strings/string-types";

import { buildVocabulary, collectProjectWords, suggestWords } from "./suggest-words";

function term(source: string, target: string, forbidden = false) {
  return { id: source + target, source, target, approved: !forbidden, forbidden };
}

function vocabulary(
  targetLocale: string,
  intelligence: Partial<ContentEditorSegmentIntelligence> = {},
  { placeholders = [], others = [] }: { placeholders?: string[]; others?: string[] } = {},
) {
  return buildVocabulary({
    targetLocale,
    intelligence: { glossaryTerms: [], ...intelligence },
    placeholders,
    projectWords: collectProjectWords(others, targetLocale),
  });
}

const texts = (match: ReturnType<typeof suggestWords>) =>
  match?.suggestions.map((word) => word.text) ?? [];

const tm = (targetText: string, matchPercent = 80) => ({
  id: targetText,
  sourceText: "",
  targetText,
  matchPercent,
});

describe("suggestWords", () => {
  const german = vocabulary(
    "de-DE",
    {
      glossaryTerms: [term("workspace", "Arbeitsbereich"), term("delete", "Arbeitsende", true)],
      aiSuggestion: "Arbeitsbereich dauerhaft löschen",
      translationMemoryMatches: [tm("Arbeitsplatz einrichten", 84)] as never,
    },
    { others: ["Arbeitszeit erfassen", "Die Arbeitszeit endet", "Arbeitsende melden"] },
  );

  it("offers the string's own words first, then words of the project's translations", () => {
    expect(suggestWords(german, "arbeits", "")).toEqual({
      typedLength: 7,
      suggestions: [
        { text: "Arbeitsbereich", origin: "glossary", sourceTerm: "workspace" },
        { text: "Arbeitsplatz", origin: "memory", matchPercent: 84 },
        { text: "Arbeitszeit", origin: "project" },
      ],
    });
  });

  it("never offers a banned glossary term, whatever its origin", () => {
    expect(texts(suggestWords(german, "Arbeitsen", ""))).toEqual([]);
  });

  it("waits for two characters, and saves at least two", () => {
    expect(suggestWords(german, "d", "")).toBeNull();
    expect(texts(suggestWords(german, "da", ""))).toEqual(["dauerhaft"]);
    expect(suggestWords(german, "dauerhaf", "")).toBeNull();
  });

  it("offers nothing in the middle of a word", () => {
    expect(suggestWords(german, "dau", "er")).toBeNull();
    expect(texts(suggestWords(german, "dau", " löschen"))).toEqual(["dauerhaft"]);
  });

  it("finds a word typed without its accents", () => {
    expect(texts(suggestWords(german, "lo", ""))).toEqual(["löschen"]);
  });

  it("puts words with the accents as typed first", () => {
    const words = vocabulary(
      "vi",
      { aiSuggestion: "dung lượng" },
      { others: ["dừng lại, sử dụng"] },
    );
    expect(texts(suggestWords(words, "dụ", ""))).toEqual(["dung", "dụng", "dừng"]);
    const project = vocabulary("vi", {}, { others: ["dừng dừng dung dung dụng"] });
    expect(texts(suggestWords(project, "dụ", ""))[0]).toBe("dụng");
  });

  it("keeps the capitals people type", () => {
    expect(texts(suggestWords(german, "Dau", ""))).toEqual(["Dauerhaft"]);
    expect(texts(suggestWords(german, "DAU", ""))).toEqual(["DAUERHAFT"]);
    expect(
      texts(suggestWords(vocabulary("tr-TR", { aiSuggestion: "indir hemen" }), "İn", "")),
    ).toEqual(["İndir"]);
  });

  it("puts the word that usually comes next first, and one already written last", () => {
    const words = vocabulary("de-DE", { aiSuggestion: "Konto kopieren oder Kontakt kontaktieren" });
    expect(texts(suggestWords(words, "oder kont", ""))[0]).toBe("Kontakt");
    expect(texts(suggestWords(words, "Kontakt kont", ""))[0]).toBe("kontaktieren");
    expect(texts(suggestWords(words, "Kontakt kont", "")).at(-1)).toBe("Kontakt");
  });

  it("completes a glossary phrase over several words", () => {
    const words = vocabulary("fr-FR", { glossaryTerms: [term("wishlist", "liste de souhaits")] });
    expect(suggestWords(words, "Votre liste de s", "")).toMatchObject({
      typedLength: 10,
      suggestions: [{ text: "liste de souhaits" }],
    });
  });

  it("tidies spaces and line breaks of an imported term, and skips one without text", () => {
    const words = vocabulary("de-DE", {
      glossaryTerms: [term("user", "  Benannter\nBenutzer "), term("terms", "")],
    });
    expect(texts(suggestWords(words, "Ben", ""))).toEqual(["Benannter Benutzer"]);
  });

  it("offers the source's placeholders from their first character, as they are written", () => {
    const words = vocabulary("de-DE", {}, { placeholders: ["{userName}", "%1$s"] });
    expect(texts(suggestWords(words, "Hallo {", ""))).toEqual(["{userName}"]);
    expect(texts(suggestWords(words, "Hallo%", ""))).toEqual(["%1$s"]);
  });

  it("works in Arabic and in languages without spaces", () => {
    expect(
      texts(suggestWords(vocabulary("ar", { aiSuggestion: "حذف مساحة العمل" }), "حذف مس", "")),
    ).toEqual(["مساحة"]);
    const japanese = vocabulary(
      "ja-JP",
      { glossaryTerms: [term("workspace", "ワークスペース")] },
      { others: ["プロジェクトを削除"] },
    );
    expect(suggestWords(japanese, "この", "")).toBeNull();
    expect(suggestWords(japanese, "このワー", "を")).toMatchObject({
      typedLength: 2,
      suggestions: [{ text: "ワークスペース" }],
    });
    expect(texts(suggestWords(japanese, "このプロ", ""))).toEqual(["プロジェクト"]);
  });

  it("accepts a locale code that is no language tag", () => {
    expect(
      texts(suggestWords(vocabulary("de_DE@x", { aiSuggestion: "dauerhaft" }), "dau", "")),
    ).toEqual(["dauerhaft"]);
  });
});

describe("collectProjectWords", () => {
  const words = (locale: string, ...translations: string[]) =>
    collectProjectWords(translations, locale).map((word) => word.text);

  it("puts the most used word first, written as it stands inside a sentence", () => {
    expect(words("de-DE", "Speichern", "Jetzt speichern", "Neue Seite")).toEqual([
      "speichern",
      "Jetzt",
      "Neue",
      "Seite",
    ]);
  });

  it("leaves out markup, addresses, placeholders and the keywords of plural messages", () => {
    expect(
      words(
        "de-DE",
        "Hallo <strong>{userName}</strong>, siehe https://example.com/hilfe oder hilfe@example.com",
        "{count, plural, one {# Datei} other {Dateien}}",
      ),
    ).toEqual(["Hallo", "siehe", "oder", "Datei", "Dateien"]);
  });
});
