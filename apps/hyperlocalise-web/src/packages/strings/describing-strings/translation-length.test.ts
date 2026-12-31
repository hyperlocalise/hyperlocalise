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
  charactersOverLimit,
  lastCharactersStart,
  limitInLengthMessage,
  translationLength,
} from "./translation-length";

describe("translationLength", () => {
  // The same cases as TestTranslationLength in internal/i18n/segmentvalidate/length_test.go.
  it.each([
    ["Bonjour", 7],
    ["Prêt 🎉", 6],
    ["กำลัง", 5],
    ["{count, plural, one {# fichier} other {# fichiers}}", 10],
    ["Encore {count, plural, =0 {rien} one {# jour} other {# jours}} !", 16],
    ["{n, plural, offset:1 one {a} other {abc}}", 3],
    ["{g, select, female {Elle a {n, plural, one {# ami} other {# amis}}} other {Il}}", 13],
    ["{n, plural, other {'{'x'}'}}", 7],
    ["{n, plural, other {l'ami {name}}}", 12],
    ["{n, plural, other {}}", 0],
    // Not closed, so it counts as it is written.
    ["{n, plural, other {abc}", 23],
    ["Hi {name}, {date, date, short}", 30],
  ])("%s is %i long", (text, length) => {
    expect(translationLength(text)).toBe(length);
  });

  it("counts a file whose braces are not ICU as it is written", () => {
    expect(translationLength("{n, plural, other {abc}}", "i18next")).toBe(24);
  });
});

describe("charactersOverLimit", () => {
  it("is 0 at the limit and without one", () => {
    expect(charactersOverLimit("🎉🎉🎉", 3)).toBe(0);
    expect(charactersOverLimit("abc", undefined)).toBe(0);
    expect(charactersOverLimit("abcd", 3)).toBe(1);
  });
});

describe("lastCharactersStart", () => {
  it("doesn't cut a letter in two", () => {
    expect(lastCharactersStart("abcd", 1)).toBe(3);
    expect(lastCharactersStart("ab🎉", 1)).toBe(2);
    expect(lastCharactersStart("aกำ", 1)).toBe(1);
    expect(lastCharactersStart("ab", 9)).toBe(0);
    expect(lastCharactersStart("ab", 0)).toBe(2);
  });
});

describe("limitInLengthMessage", () => {
  it("reads the limit of a length check only", () => {
    expect(limitInLengthMessage("Translation exceeds 24 characters.")).toBe(24);
    expect(limitInLengthMessage("Target value is empty.")).toBeUndefined();
  });
});
