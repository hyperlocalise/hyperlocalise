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

import { hiddenCharacterRanges, type HiddenCharacterOptions } from "./hidden-characters";

const kinds = (text: string, options: Partial<HiddenCharacterOptions> = {}) =>
  hiddenCharacterRanges(text, { showSpaces: false, ...options }).map(({ kind }) => kind);

describe("hiddenCharacterRanges", () => {
  it("finds what looks like an ordinary space, or like nothing", () => {
    expect(hiddenCharacterRanges("10\u00a0km, 5\u202f%", { showSpaces: false })).toEqual([
      { start: 2, end: 3, kind: "noBreakSpace" },
      { start: 8, end: 9, kind: "narrowNoBreakSpace" },
    ]);
    expect(kinds("a\tb\u2009c\u00add\u200be\u2060f\ufeffg\u200fh\u2066i")).toEqual([
      "tab",
      "otherSpace",
      "softHyphen",
      "zeroWidthSpace",
      "zeroWidthNoBreak",
      "zeroWidthNoBreak",
      "directionMark",
      "directionMark",
    ]);
  });

  it("leaves out what is in nearly every text until people ask for it", () => {
    const text = "a b\nc\u3000d\u200ce";
    expect(kinds(text)).toEqual([]);
    expect(kinds(text, { showSpaces: true })).toEqual([
      "space",
      "lineBreak",
      "fullWidthSpace",
      "joiner",
    ]);
  });

  it("leaves out zero-width spaces in languages that separate words with them", () => {
    expect(kinds("ខ្ញុំ\u200bស្រឡាញ់", { locale: "km-KH" })).toEqual([]);
    expect(kinds("ខ្ញុំ\u200bស្រឡាញ់", { locale: "km-KH", showSpaces: true })).toEqual([
      "zeroWidthSpace",
    ]);
    expect(kinds("ein\u200bWort", { locale: "de-DE" })).toEqual(["zeroWidthSpace"]);
  });

  it("keeps emoji of several parts whole", () => {
    expect(kinds("👨‍👩‍👧 👩🏽‍💻 ❤️‍🔥", { showSpaces: true })).toEqual(["space", "space"]);
  });

  it("doesn't take our own marks around tags for hidden characters", () => {
    expect(kinds("\u001eHLMDPH_8E6DFE8F53EA_0\u001f", { showSpaces: true })).toEqual([]);
  });
});
