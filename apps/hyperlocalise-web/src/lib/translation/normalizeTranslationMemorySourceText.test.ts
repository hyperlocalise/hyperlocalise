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
  foldTranslationSourceText,
  normalizeTranslationMemorySourceText,
} from "./normalizeTranslationMemorySourceText";

describe("normalizeTranslationMemorySourceText", () => {
  it("trims and collapses repeated whitespace, keeping case", () => {
    expect(normalizeTranslationMemorySourceText("  Hello   WORLD \n\t again  ")).toBe(
      "Hello WORLD again",
    );
  });

  it("keeps differently cased sources as separate memory units", () => {
    expect(normalizeTranslationMemorySourceText("US")).toBe("US");
    expect(normalizeTranslationMemorySourceText("us")).toBe("us");
    expect(normalizeTranslationMemorySourceText("US")).not.toBe(
      normalizeTranslationMemorySourceText("us"),
    );
  });

  it("normalizes Unicode compatibility forms before deduping", () => {
    expect(normalizeTranslationMemorySourceText("Ｆｕｌｌｗｉｄｔｈ Café")).toBe("Fullwidth Café");
  });

  it("collapses the same whitespace as the Go normalizer", () => {
    expect(normalizeTranslationMemorySourceText("\u00a0Hello\u2003World ")).toBe("Hello World");
    expect(normalizeTranslationMemorySourceText("\ufeffHi\u0085there")).toBe("Hi there");
  });

  it("is idempotent", () => {
    const normalized = normalizeTranslationMemorySourceText("  Hello   WORLD  ");

    expect(normalizeTranslationMemorySourceText(normalized)).toBe(normalized);
  });
});

describe("foldTranslationSourceText", () => {
  it("trims, case-folds, and collapses repeated whitespace", () => {
    expect(foldTranslationSourceText("  Hello   WORLD \n\t again  ")).toBe("hello world again");
    expect(foldTranslationSourceText("US")).toBe(foldTranslationSourceText("us"));
  });
});
