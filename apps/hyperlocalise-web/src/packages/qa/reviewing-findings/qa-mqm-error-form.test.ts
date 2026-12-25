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

import { locateMqmSpan } from "@/packages/qa/setting-checks/mqm";

import { snapToWords } from "./qa-mqm-error-form";

describe("snapToWords", () => {
  const text = "Starten Sie Ihre 40 Tage kostenlose Testversion";

  it("widens a selection that starts or ends inside a word to whole words", () => {
    // "0 Tage kos" → "40 Tage kostenlose"
    expect(snapToWords(text, 18, 28)).toEqual({ spanStart: 17, spanEnd: 35 });
  });

  it("keeps a selection that already covers whole words", () => {
    expect(snapToWords(text, 17, 24)).toEqual({ spanStart: 17, spanEnd: 24 });
  });

  it("keeps the exact selection in scripts written without spaces", () => {
    expect(snapToWords("我们今天去公园散步", 2, 4)).toEqual({ spanStart: 2, spanEnd: 4 });
  });

  it("treats accented letters as part of the word", () => {
    expect(snapToWords("Réglez maintenant", 1, 3)).toEqual({ spanStart: 0, spanEnd: 6 });
  });
});

describe("locateMqmSpan", () => {
  it("finds typed words in the translation", () => {
    expect(locateMqmSpan("Starten Sie Ihre 40 Tage", " 40 Tage ")).toEqual({
      spanStart: 17,
      spanEnd: 24,
    });
  });

  it("returns null for words that are not there", () => {
    expect(locateMqmSpan("Speichern", "Sichern")).toBeNull();
    expect(locateMqmSpan("Speichern", "  ")).toBeNull();
  });

  it("finds the same words without matching case, when lowercasing keeps the length", () => {
    expect(locateMqmSpan("Hallo WELT heute", "welt")).toEqual({ spanStart: 6, spanEnd: 10 });
  });
});
