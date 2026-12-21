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
  buildImportChunks,
  checkDictionaryWord,
  countEntriesByLocale,
  csvCell,
  importFileFormat,
  mergeImportResults,
  parseCsvLine,
  parseDictionaryImportFile,
  splitPastedWords,
} from "./dictionary-word-input";

describe("checkDictionaryWord", () => {
  it("accepts a single word", () => {
    expect(checkDictionaryWord("  Hyperlocalise ")).toEqual({ ok: true, word: "Hyperlocalise" });
  });

  it("accepts phrases and words with dots or ampersands", () => {
    expect(checkDictionaryWord("Hyper  Localise")).toEqual({ ok: true, word: "Hyper Localise" });
    expect(checkDictionaryWord("Node.js")).toEqual({ ok: true, word: "Node.js" });
    expect(checkDictionaryWord("AT&T")).toEqual({ ok: true, word: "AT&T" });
  });

  it("explains why a word is refused", () => {
    expect(checkDictionaryWord("   ")).toEqual({ ok: false, reason: "empty" });
    expect(checkDictionaryWord("a".repeat(65))).toEqual({ ok: false, reason: "too_long" });
    expect(checkDictionaryWord("hello!")).toEqual({ ok: false, reason: "invalid_characters" });
  });
});

describe("splitPastedWords", () => {
  it("splits on new lines and commas and keeps line numbers", () => {
    expect(splitPastedWords("Acme, Widgetly\n\nZentro\r\n")).toEqual([
      { line: 1, word: "Acme" },
      { line: 1, word: "Widgetly" },
      { line: 3, word: "Zentro" },
    ]);
  });
});

describe("parseDictionaryImportFile", () => {
  it("reads a locale,word CSV with a header", () => {
    const file = parseDictionaryImportFile("csv", 'locale,word\nen-us,Acme\nfr-FR,"Zen, tro"\n');
    expect(file.hasLocaleColumn).toBe(true);
    expect(file.lineCount).toBe(3);
    expect(file.entries).toEqual([
      { line: 2, locale: "en-US", word: "Acme" },
      { line: 3, locale: "fr-FR", word: "Zen, tro" },
    ]);
  });

  it("reads a one-column CSV without locales", () => {
    const file = parseDictionaryImportFile("csv", "word\nAcme\nWidgetly");
    expect(file.hasLocaleColumn).toBe(false);
    expect(file.entries.map((entry) => entry.word)).toEqual(["Acme", "Widgetly"]);
  });

  it("strips Hunspell flags and the count line from .dic files", () => {
    const file = parseDictionaryImportFile("dic", "3\nAcme/MS\nWidget\\/ly/S\tpo:noun\nZentro\n");
    expect(file.entries).toEqual([
      { line: 2, word: "Acme" },
      { line: 3, word: "Widget/ly" },
      { line: 4, word: "Zentro" },
    ]);
  });

  it("skips blank lines in .txt files", () => {
    expect(parseDictionaryImportFile("txt", "Acme\n\n Zentro \n").entries).toEqual([
      { line: 1, word: "Acme" },
      { line: 3, word: "Zentro" },
    ]);
  });
});

describe("file helpers", () => {
  it("knows the supported extensions", () => {
    expect(importFileFormat("Brand.TXT")).toBe("txt");
    expect(importFileFormat("words.dic")).toBe("dic");
    expect(importFileFormat("words.xlsx")).toBeNull();
  });

  it("round-trips CSV cells", () => {
    expect(parseCsvLine(`${csvCell('say "hi", ok')},plain`)).toEqual(['say "hi", ok', "plain"]);
  });
});

describe("buildImportChunks and mergeImportResults", () => {
  const entries = [
    { line: 2, locale: "en-US", word: "Acme" },
    { line: 3, locale: "fr-FR", word: "Zentro" },
    { line: 5, locale: "en-US", word: "bad!word" },
  ];

  it("groups entries by the file's locales or the chosen one", () => {
    expect(buildImportChunks(entries, "de-DE", true)).toEqual([
      { locale: "en-US", content: "Acme\nbad!word", lines: [2, 5] },
      { locale: "fr-FR", content: "Zentro", lines: [3] },
    ]);
    expect(buildImportChunks(entries, "de-DE", false)).toEqual([
      { locale: "de-DE", content: "Acme\nZentro\nbad!word", lines: [2, 3, 5] },
    ]);
    expect(countEntriesByLocale(entries, "de-DE")).toEqual([
      { locale: "en-US", count: 2 },
      { locale: "fr-FR", count: 1 },
    ]);
  });

  it("adds results up and numbers skipped lines as in the file", () => {
    const [enChunk, frChunk] = buildImportChunks(entries, "de-DE", true);
    const summary = mergeImportResults([
      {
        chunk: enChunk!,
        result: {
          imported: 1,
          skipped: 0,
          duplicates: 0,
          invalid: 1,
          skippedLines: [{ line: 2, word: "bad!word", reason: "invalid_characters" }],
        },
      },
      {
        chunk: frChunk!,
        result: {
          imported: 0,
          skipped: 1,
          duplicates: 1,
          invalid: 0,
          skippedLines: [{ line: 1, word: "Zentro", reason: "already_in_dictionary" }],
        },
      },
    ]);
    expect(summary).toEqual({
      imported: 1,
      skipped: 2,
      duplicates: 1,
      invalid: 1,
      locales: ["en-US", "fr-FR"],
      skippedLines: [
        { line: 3, locale: "fr-FR", word: "Zentro", reason: "already_in_dictionary" },
        { line: 5, locale: "en-US", word: "bad!word", reason: "invalid_characters" },
      ],
    });
  });
});
