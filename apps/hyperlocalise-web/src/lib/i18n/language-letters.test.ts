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

import { languageLetter, questionMark } from "./language-letters";
import { languageOfTheDay } from "./language-of-the-day";

describe("languageLetter", () => {
  it.each([
    ["de-AT", "ß"],
    ["zh_CN", "文"],
    ["pt-rBR", "ã"],
    ["sr-RS", "Ђ"],
    ["sr-Latn-RS", "đ"],
    ["en-US", null],
    ["not a locale", null],
    ["", null],
  ])("gives %s the letter %s", (locale, letter) => {
    expect(languageLetter(locale)).toBe(letter);
  });
});

describe("questionMark", () => {
  it.each([
    ["es-MX", "¿?"],
    ["ar", "؟"],
    ["fa-IR", "؟"],
    ["he-IL", "?"],
    ["ja", "?"],
  ])("writes %s as %s", (locale, mark) => {
    expect(questionMark(locale)).toBe(mark);
  });
});

describe("languageOfTheDay", () => {
  it("takes turns by the reader's day", () => {
    const at = (iso: string, timeZone = "UTC") =>
      languageOfTheDay({ locales: ["vi", "de", "vi"], now: Date.parse(iso), timeZone });
    expect(at("2026-03-18T09:00:00Z")).not.toBe(at("2026-03-19T09:00:00Z"));
    expect(at("2026-03-18T09:00:00Z")).toBe(at("2026-03-20T09:00:00Z"));
    expect(at("2026-03-18T23:00:00Z", "Asia/Tokyo")).toBe(at("2026-03-19T09:00:00Z"));
  });

  it("is null without languages", () => {
    expect(languageOfTheDay({ locales: [], now: 0 })).toBeNull();
  });
});
