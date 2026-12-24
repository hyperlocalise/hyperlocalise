"use client";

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

import { compareMemoryPlaceholders } from "./compare-memory-placeholders";

describe("compareMemoryPlaceholders", () => {
  it.each([
    ["no tokens", "Save 12 files", "Enregistrer 12 fichiers", [], [], []],
    ["another order", "{a} of {b}", "{b} / {a}", ["{a}", "{b}"], [], []],
    ["spaces in braces", "Hi {{ name }}", "Salut {{name}}", ["{{ name }}"], [], []],
    ["a missing placeholder", "Hi {name}", "Salut", [], ["{name}"], []],
    ["a renamed placeholder", "Hi {name}", "Salut {nom}", [], ["{name}"], ["{nom}"]],
    ["a missing repeat", "%s and %s", "%s et", ["%s"], ["%s"], []],
    ["a dropped closing tag", "<b>Go</b>", "<b>Aller", ["<b>"], ["</b>"], []],
    ["a void tag", "a<br>b", "a b", [], ["<br>"], []],
    [
      "another address",
      '<a href="/en">x</a>',
      '<a href="/fr">y</a>',
      ['<a href="/en">', "</a>"],
      [],
      [],
    ],
  ])("%s", (_name, source, target, matching, missing, extra) => {
    const result = compareMemoryPlaceholders(source, target);
    expect(result.matching.map(({ text }) => text)).toEqual(matching);
    expect(result.missing.map(({ text }) => text)).toEqual(missing);
    expect(result.extra.map(({ text }) => text)).toEqual(extra);
    expect(result.messageIssues).toEqual([]);
  });

  it("reads plural branches as syntax, not as placeholders", () => {
    const source = "{count, plural, one {# file} other {# files}}";
    expect(
      compareMemoryPlaceholders(source, "{count, plural, one {# fichier} other {# fichiers}}")
        .messageIssues,
    ).toEqual([]);
    expect(compareMemoryPlaceholders(source, "fichiers").messageIssues).not.toEqual([]);
  });
});
