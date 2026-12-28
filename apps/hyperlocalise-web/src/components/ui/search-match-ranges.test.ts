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
  clipRanges,
  matchesWords,
  phraseMatcher,
  searchExcerpt,
  wordsMatcher,
} from "./search-match-ranges";
import type { SearchMatcher } from "./search-match-ranges";

function found(matcher: SearchMatcher | null, text: string) {
  return matcher?.(text).map(({ start, end }) => text.slice(start, end));
}

describe("phraseMatcher", () => {
  it("finds the phrase in any case, with its signs taken as they are", () => {
    expect(found(phraseMatcher(" save (1) "), "Save (1) and save (1), not save 1")).toEqual([
      "Save (1)",
      "save (1)",
    ]);
  });

  it("looks for nothing without a search", () => {
    expect(phraseMatcher("  ")).toBeNull();
  });

  it("finds an accent written as one character or as two", () => {
    expect(found(phraseMatcher("caf\u00e9"), "cafe\u0301, caf\u00e9")).toHaveLength(2);
    expect(found(phraseMatcher("cafe\u0301"), "caf\u00e9")).toHaveLength(1);
  });

  it("finds whole words in any script", () => {
    const matcher = phraseMatcher("file", { wholeWord: true });
    expect(found(matcher, "File, files, my_file and a file.")).toEqual(["File", "file"]);
    expect(found(phraseMatcher("tệp", { wholeWord: true }), "tệp và tệpé")).toEqual(["tệp"]);
  });
});

describe("wordsMatcher", () => {
  it("finds every word, in any order", () => {
    expect(found(wordsMatcher("spring mobile"), "Mobile app, spring release")).toEqual([
      "Mobile",
      "spring",
    ]);
  });

  it("marks the longer of two words that start the same", () => {
    expect(found(wordsMatcher("pro project"), "Project")).toEqual(["Project"]);
  });
});

describe("clipRanges", () => {
  it("keeps what is in the part, as positions in that part", () => {
    expect(clipRanges([{ start: 2, end: 8 }], 5, 20)).toEqual([{ start: 0, end: 3 }]);
    expect(clipRanges([{ start: 2, end: 5 }], 5, 20)).toEqual([]);
  });
});

describe("searchExcerpt", () => {
  const excerpt = (text: string, query: string) =>
    searchExcerpt(text, phraseMatcher(query)?.(text) ?? []);

  it("keeps a text whose match is near its start", () => {
    expect(excerpt("Shown to the reviewer", "review")).toBe("Shown to the reviewer");
  });

  it("starts at a word shortly before a match further on", () => {
    expect(excerpt("A long note that says a lot before it names the reviewer", "review")).toBe(
      "…it names the reviewer",
    );
  });

  it("cuts between two characters where a text has no spaces", () => {
    expect(excerpt("😀".repeat(40) + "審査", "審査")).toBe("…" + "😀".repeat(7) + "審査");
  });
});

describe("matchesWords", () => {
  it("finds every word in any order, also in different texts", () => {
    expect(matchesWords("german checkout", ["Checkout page", "German"])).toBe(true);
    expect(matchesWords("german  CHECK", ["Checkout page", null, "German"])).toBe(true);
    expect(matchesWords("german cart", ["Checkout page", "German"])).toBe(false);
  });

  it("lets every row through while nothing is typed", () => {
    expect(matchesWords("  ", ["Checkout page"])).toBe(true);
  });
});
