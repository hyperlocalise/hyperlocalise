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
  customPlaceholderFeedback,
  customPlaceholderInstructions,
  findCustomPlaceholderMismatch,
  findJobCustomPlaceholderMismatch,
  joinInstructions,
  MAX_LISTED_CUSTOM_PLACEHOLDERS,
  partitionPrefillsByCustomPlaceholders,
} from "./custom-placeholder-protection";

const PATTERNS = ["⟦[A-Z]+\\d+⟧"];
const HTML_TAG = "\u001eHLHTPH_0123456789AB_1\u001f";

describe("findCustomPlaceholderMismatch", () => {
  it("accepts the same tokens in another order", () => {
    expect(
      findCustomPlaceholderMismatch(
        "Pay ⟦AMOUNT1⟧ by ⟦DATE1⟧",
        "Bis ⟦DATE1⟧ ⟦AMOUNT1⟧ zahlen",
        PATTERNS,
      ),
    ).toBeNull();
  });

  it("reports dropped, changed and duplicated tokens", () => {
    expect(
      findCustomPlaceholderMismatch("Pay ⟦AMOUNT1⟧ by ⟦DATE1⟧", "Zahlen ⟦AMOUNT 1⟧", PATTERNS),
    ).toEqual({ missing: ["⟦AMOUNT1⟧", "⟦DATE1⟧"], extra: [] });
    expect(findCustomPlaceholderMismatch("⟦DAYS1⟧ days", "⟦DAYS1⟧ Tage ⟦DAYS1⟧", PATTERNS)).toEqual(
      { missing: [], extra: ["⟦DAYS1⟧"] },
    );
  });

  it("does nothing without usable patterns", () => {
    expect(findCustomPlaceholderMismatch("⟦A1⟧", "", [])).toBeNull();
    expect(findCustomPlaceholderMismatch("⟦A1⟧", "", null)).toBeNull();
    expect(findCustomPlaceholderMismatch("⟦A1⟧", "", ["a*"])).toBeNull();
  });

  it("ignores text inside internal markup sentinels", () => {
    expect(
      findCustomPlaceholderMismatch(`Hi ${HTML_TAG}there`, "Hallo", ["HLHTPH_\\w+"]),
    ).toBeNull();
  });
});

describe("findJobCustomPlaceholderMismatch", () => {
  const input = { sourceText: "Pay ⟦AMOUNT1⟧", patterns: PATTERNS };

  it("keeps an approved translation unchanged even when it breaks a placeholder", () => {
    expect(
      findJobCustomPlaceholderMismatch({
        ...input,
        translatedText: "Payez",
        approvedText: "Payez",
      }),
    ).toBeNull();
  });

  it("checks new text, and text that differs from the approved one", () => {
    expect(findJobCustomPlaceholderMismatch({ ...input, translatedText: "Payez" })).toEqual({
      missing: ["⟦AMOUNT1⟧"],
      extra: [],
    });
    expect(
      findJobCustomPlaceholderMismatch({
        ...input,
        translatedText: "Payez vite",
        approvedText: "Payez",
      }),
    ).not.toBeNull();
  });
});

describe("findJobCustomPlaceholderMismatch for Office text", () => {
  const open = "\u001eHLOXPH_6F30_0\u001f";
  const close = "\u001eHLOXPH_6330_1\u001f";
  const input = {
    sourceText: `Read the ${open}terms${close}.`,
    patterns: [],
    officeMarkup: true,
  };

  it("reports formatting tokens that are lost", () => {
    expect(
      findJobCustomPlaceholderMismatch({ ...input, translatedText: `Lisez les ${open}termes.` }),
    ).toEqual({ missing: [close], extra: [] });
  });

  it("passes when all are there, or when the file's own reader checks them", () => {
    expect(
      findJobCustomPlaceholderMismatch({
        ...input,
        translatedText: `${open}Termes${close} à lire.`,
      }),
    ).toBeNull();
    expect(
      findJobCustomPlaceholderMismatch({
        ...input,
        officeMarkup: false,
        translatedText: "Lisez les termes.",
      }),
    ).toBeNull();
  });
});

describe("customPlaceholderFeedback", () => {
  it("names the tokens", () => {
    expect(customPlaceholderFeedback({ missing: ["⟦A1⟧"], extra: [] })).toBe(
      "Placeholders: keep these placeholders exactly as written: ⟦A1⟧.",
    );
  });
});

describe("customPlaceholderInstructions", () => {
  it("lists distinct tokens in first-seen order", () => {
    const text = customPlaceholderInstructions(
      ["Pay ⟦AMOUNT1⟧", "by ⟦DATE1⟧ or ⟦AMOUNT1⟧", "plain"],
      PATTERNS,
    );
    expect(text).toContain("such as ⟦AMOUNT1⟧, ⟦DATE1⟧.");
    expect(text).toContain("exactly as written");
  });

  it("is null when no source text holds a token", () => {
    expect(customPlaceholderInstructions(["plain"], PATTERNS)).toBeNull();
    expect(customPlaceholderInstructions(["⟦A1⟧"], [])).toBeNull();
  });

  it("caps the list", () => {
    const texts = Array.from(
      { length: MAX_LISTED_CUSTOM_PLACEHOLDERS + 5 },
      (_, index) => `⟦T${index}⟧`,
    );
    const text = customPlaceholderInstructions(texts, PATTERNS)!;
    expect(text).toContain(`⟦T${MAX_LISTED_CUSTOM_PLACEHOLDERS - 1}⟧`);
    expect(text).not.toContain(`⟦T${MAX_LISTED_CUSTOM_PLACEHOLDERS}⟧`);
    expect(text).toContain("(and others like them)");
  });
});

describe("partitionPrefillsByCustomPlaceholders", () => {
  it("keeps reuse that preserves the tokens and rejects the rest", () => {
    expect(
      partitionPrefillsByCustomPlaceholders({
        sourceEntries: { a: "Pay ⟦AMOUNT1⟧", b: "Due ⟦DATE1⟧", c: "Plain" },
        prefills: { a: "Zahlen ⟦AMOUNT1⟧", b: "Fällig am 1. Mai", c: "Einfach", d: "x" },
        patterns: PATTERNS,
      }),
    ).toEqual({ kept: { a: "Zahlen ⟦AMOUNT1⟧", c: "Einfach", d: "x" }, rejectedKeys: ["b"] });
  });

  it("keeps everything without patterns", () => {
    expect(
      partitionPrefillsByCustomPlaceholders({
        sourceEntries: { b: "Due ⟦DATE1⟧" },
        prefills: { b: "Fällig" },
        patterns: [],
      }),
    ).toEqual({ kept: { b: "Fällig" }, rejectedKeys: [] });
  });
});

describe("joinInstructions", () => {
  it("joins non-empty parts", () => {
    expect(joinInstructions("a", null, "  ", "b")).toBe("a\n\nb");
    expect(joinInstructions(null, undefined)).toBeNull();
  });
});
