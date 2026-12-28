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

import { findUneditedMatch, uneditedMatchMessage } from "./unedited-match";

const SOURCE = "Delete these files";
const TEXT = "Supprimer le fichier";

const close = (
  rest: Partial<ContentEditorTranslationMemoryMatch> = {},
): ContentEditorTranslationMemoryMatch => ({
  id: "close",
  sourceText: "Delete this file",
  targetText: TEXT,
  matchPercent: 82,
  matchKind: "fuzzy",
  ...rest,
});
const exact = (rest: Partial<ContentEditorTranslationMemoryMatch> = {}) =>
  close({ id: "exact", sourceText: SOURCE, matchPercent: 100, matchKind: "exact", ...rest });

const found = (
  matches: ContentEditorTranslationMemoryMatch[] | undefined,
  text = TEXT,
  rest: { isMachineText?: boolean; isPluralForm?: boolean } = {},
) => findUneditedMatch(matches, SOURCE, { text, ...rest })?.id;

describe("findUneditedMatch", () => {
  it("finds the close match whose translation was left as it was", () => {
    expect(found([close()])).toBe("close");
    expect(found([close()], "Supprimer les fichiers")).toBeUndefined();
    expect(found(undefined)).toBeUndefined();
  });

  it("names the best of several", () => {
    expect(found([close({ id: "worse", matchPercent: 60 }), close()])).toBe("close");
  });

  it("does not count outer spaces, line ends or how accents are stored", () => {
    const match = close({ targetText: "Créer\nun fichier" });
    expect(found([match], " Cre\u0301er\r\nun fichier ")).toBe("close");
  });

  it("reads a match with swapped numbers as changed, and one with the old numbers as not", () => {
    const match = close({ targetText: "Page 3", originalTargetText: "Page 2" });
    expect(found([match], "Page 3")).toBeUndefined();
    expect(found([match], "Page 2")).toBe("close");
  });

  it("is quiet when an exact match has the same translation", () => {
    expect(found([close(), exact()])).toBeUndefined();
    expect(found([close(), exact({ matchPercent: 101, matchKind: "context" })])).toBeUndefined();
    expect(found([close(), exact({ targetText: "Supprimer les fichiers" })])).toBe("close");
    expect(found([close(), exact({ needsReview: true })])).toBe("close");
  });

  it.each<[string, Partial<ContentEditorTranslationMemoryMatch>]>([
    ["differs only in case and spaces", { sourceText: "delete  These Files" }],
    ["needs review", { needsReview: true }],
    ["comes from another language", { matchLocale: "fr-CA" }],
  ])("is quiet about a match that %s", (_, rest) => {
    expect(found([close(rest)])).toBeUndefined();
  });

  it("is quiet about AI's text, plural forms and text without letters", () => {
    expect(found([close()], TEXT, { isMachineText: true })).toBeUndefined();
    expect(found([close()], TEXT, { isPluralForm: true })).toBeUndefined();
    expect(found([close({ targetText: "2024" })], "2024")).toBeUndefined();
  });
});

describe("uneditedMatchMessage", () => {
  it("names the match, on one line and shortened", () => {
    expect(uneditedMatchMessage({ sourceText: "Delete\nthis file", matchPercent: 82 })).toBe(
      "Same as the translation of a close memory match, “Delete this file” (82%). Check whether it needs a change.",
    );
    const long = uneditedMatchMessage({ sourceText: "é".repeat(200), matchPercent: 82 });
    expect(long).toContain(`“${"é".repeat(79)}…”`);
  });
});
