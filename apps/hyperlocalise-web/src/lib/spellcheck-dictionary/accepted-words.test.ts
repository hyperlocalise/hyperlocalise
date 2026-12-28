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
  acceptedSpellcheckWordsByLocale,
  capAcceptedSpellcheckWords,
  createSpellcheckPhraseMatcher,
  createSpellcheckWordMatcher,
  createUnspacedSpellcheckWordMatcher,
  spellcheckLocaleGroup,
  type SpellcheckWordRow,
} from "./accepted-words";

function row(locale: string, word: string, extra: Partial<SpellcheckWordRow> = {}) {
  return { dictionaryId: "dict-1", locale, word, matchCase: false, shared: false, ...extra };
}

describe("createSpellcheckWordMatcher", () => {
  it("accepts a case-sensitive word only as written and other words in any casing", () => {
    const accepts = createSpellcheckWordMatcher({
      words: ["AuthKit", "iPhone"],
      caseSensitiveWords: ["iPhone"],
    });
    expect(["authkit", "AUTHKIT", "iPhone"].map(accepts)).toEqual([true, true, true]);
    expect(["iphone", "IPhone", "other"].map(accepts)).toEqual([false, false, false]);
  });
});

describe("createSpellcheckPhraseMatcher", () => {
  const covers = createSpellcheckPhraseMatcher({
    words: ["Zorblax Kubrolo", "Node.js", "Quuxify Pro", "Zorblax-Kit"],
    caseSensitiveWords: ["Quuxify Pro"],
  });

  it.each([
    ["Zorblax", "Ouvrez Zorblax Kubrolo."],
    ["Kubrolo", "Ouvrez Zorblax  Kubrolo."],
    ["zorblax", "Ouvrez zorblax kubrolo."],
    ["Node", "Lancez Node.js, puis Node.js."],
    ["Quuxify", "Ouvrez Quuxify Pro."],
  ])("covers %s in: %s", (word, text) => {
    expect(covers(word, text)).toBe(true);
  });

  it.each([
    // The word also stands alone, or only alone.
    ["Zorblax", "Ouvrez Zorblax Kubrolo et Zorblax."],
    ["Zorblax", "Fermez Zorblax."],
    // The phrase runs into another word.
    ["Zorblax", "Ouvrez Zorblax Kubrolos."],
    ["Zorblax", "Ouvrez Zorblax Kubrolo-Mini."],
    // Match case, and words that no phrase or text holds.
    ["quuxify", "Ouvrez quuxify pro."],
    ["Vexqil", "Ouvrez Zorblax Kubrolo et Vexqil."],
    ["Zorblax", "Ouvrez le produit."],
  ])("does not cover %s in: %s", (word, text) => {
    expect(covers(word, text)).toBe(false);
  });
});

describe("spellcheckLocaleGroup", () => {
  it("groups regional variants by language and script", () => {
    expect(spellcheckLocaleGroup("en_US")).toBe(spellcheckLocaleGroup("en-GB"));
    expect(spellcheckLocaleGroup("zh-CN")).not.toBe(spellcheckLocaleGroup("zh-TW"));
    expect(spellcheckLocaleGroup("not a locale")).toBeNull();
  });
});

describe("acceptedSpellcheckWordsByLocale", () => {
  it("applies shared words to variants and keeps a variant's words there", () => {
    const resolved = acceptedSpellcheckWordsByLocale(
      [row("en-US", "AuthKit", { shared: true }), row("en-GB", "Lorry"), row("fr-FR", "Bonjourno")],
      ["en-US", "en_GB", "en-AU", "fr-CA"],
    );
    expect(resolved.get("en-us")?.words).toEqual(["AuthKit"]);
    expect(resolved.get("en-gb")?.words.toSorted()).toEqual(["AuthKit", "Lorry"]);
    expect(resolved.get("en-au")?.words).toEqual(["AuthKit"]);
    expect(resolved.has("fr-ca")).toBe(false);
  });

  it("lets a variant's own entry replace the shared one of the same dictionary", () => {
    const resolved = acceptedSpellcheckWordsByLocale(
      [row("en-US", "iPhone", { shared: true }), row("en-GB", "iPhone", { matchCase: true })],
      ["en-GB"],
    );
    expect(resolved.get("en-gb")).toEqual({ words: ["iPhone"], caseSensitiveWords: ["iPhone"] });
  });

  it("accepts any casing when one of several dictionaries does", () => {
    const resolved = acceptedSpellcheckWordsByLocale(
      [
        row("en-US", "iPhone", { matchCase: true }),
        row("en-US", "iphone", { dictionaryId: "dict-2" }),
      ],
      ["en-US"],
    );
    expect(resolved.get("en-us")).toEqual({ words: ["iphone"], caseSensitiveWords: [] });
  });

  it("counts casings of one word once towards the word limit", () => {
    const names = Array.from({ length: 3_000 }, (_, index) => `Brand${index}`);
    const resolved = acceptedSpellcheckWordsByLocale(
      [
        ...names.map((name) => row("en-US", name, { shared: true })),
        ...names.map((name) => row("en-GB", name.toLowerCase(), { dictionaryId: "dict-2" })),
      ],
      ["en-GB"],
    ).get("en-gb");
    expect(resolved?.words).toHaveLength(3_000);
    const accepts = createSpellcheckWordMatcher(resolved!);
    expect(names.every(accepts)).toBe(true);
  });

  it("keeps Match case entries that differ in casing", () => {
    const resolved = acceptedSpellcheckWordsByLocale(
      [
        row("en-US", "iPhone", { matchCase: true }),
        row("en-US", "IPHONE", { dictionaryId: "dict-2", matchCase: true }),
      ],
      ["en-US"],
    );
    expect(resolved.get("en-us")?.caseSensitiveWords).toEqual(["iPhone", "IPHONE"]);
  });
});

describe("capAcceptedSpellcheckWords", () => {
  it("counts a case-sensitive word twice, because it is sent in two lists", () => {
    const words = Array.from({ length: 4_000 }, (_, index) => `${index}`.padEnd(50, "a"));
    expect(capAcceptedSpellcheckWords({ words }).words).toHaveLength(4_000);
    const capped = capAcceptedSpellcheckWords({ words, caseSensitiveWords: words });
    expect(capped.words.length).toBeLessThan(4_000);
    expect(capped.caseSensitiveWords).toEqual(capped.words);
  });
});

describe("createUnspacedSpellcheckWordMatcher", () => {
  const accepts = createUnspacedSpellcheckWordMatcher({ words: ["海珀本地"] });

  it("accepts characters inside an accepted word", () => {
    expect(accepts("珀", "欢迎使用海珀本地平台")).toBe(true);
    expect(accepts("海珀本地", "欢迎使用海珀本地平台")).toBe(true);
  });

  it("does not accept them where they also stand outside it, or without the word", () => {
    expect(accepts("珀", "海珀本地的琥珀")).toBe(false);
    expect(accepts("珀", "琥珀")).toBe(false);
    expect(accepts("海珀本地平", "海珀本地平台")).toBe(false);
  });
});
