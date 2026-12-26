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
import { countSourceCharacters, countSourceWords, matchBucket } from "./word-analysis";
import { usdUnits, usdString, unitCost, paidPercent } from "./money";
import { REPORT_QUERY_SCHEMAS } from "@/api/routes/mcp/report-query-schema";

describe("prospective translation accounting", () => {
  it("counts literal ICU alternatives without counting arguments or tags", () => {
    expect(countSourceWords("<b>Hello</b> {name}!", "en")).toBe(1);
    expect(countSourceWords("{count, plural, one {One file} other {Many files}}", "en")).toBe(4);
    expect(countSourceWords("Hi {{name}} %s ${value}", "en")).toBe(1);
    expect(countSourceWords("", "en")).toBe(0);
    expect(countSourceWords("!!!", "en")).toBe(0);
    expect(countSourceWords("日本語の翻訳", "ja")).toBeGreaterThan(0);
    // A string that is not an ICU message is counted as plain text, never left without a count.
    expect(countSourceWords("{unclosed", "en")).toBe(1);
    expect(countSourceWords("Type { to open a block for {name}", "en")).toBe(6);
    // Only markup tags are removed: a literal comparison is text.
    expect(countSourceWords("if a < b > c then", "en")).toBe(5);
    expect(countSourceWords('<x id="1"/>Open <!-- note --> the <a href="#">link</a>', "en")).toBe(
      3,
    );
    expect(countSourceWords("Hello world", "not a locale")).toBe(2);
  });
  it.each([
    [100, "100"],
    [99, "95-99"],
    [95, "95-99"],
    [94, "85-94"],
    [85, "85-94"],
    [84, "75-84"],
    [75, "75-84"],
    [74, "50-74"],
    [50, "50-74"],
    [49, "new"],
    [0, "new"],
    [null, "unavailable"],
    [101, "101"],
    [102, "unavailable"],
  ] as const)("classifies %s", (score, expected) => expect(matchBucket(score)).toBe(expected));
  it("counts characters as a reader sees them, with and without spaces", () => {
    expect(countSourceCharacters("Hello world", "en")).toEqual({
      withoutSpaces: 10,
      withSpaces: 11,
    });
    expect(countSourceCharacters("日本語の翻訳を確認", "ja")).toEqual({
      withoutSpaces: 9,
      withSpaces: 9,
    });
    expect(countSourceCharacters("你好，世界", "zh")).toEqual({ withoutSpaces: 5, withSpaces: 5 });
    // An emoji with a skin tone, and a letter with a combining accent, are one character each.
    expect(countSourceCharacters("👍🏽 ok", "en")).toEqual({ withoutSpaces: 3, withSpaces: 4 });
    expect(countSourceCharacters("e\u0301", "en")).toEqual({ withoutSpaces: 1, withSpaces: 1 });
    // Tags, placeholders and arguments are not counted; every plural option is.
    expect(countSourceCharacters("Hi {{name}} %s ${value}", "en")).toEqual({
      withoutSpaces: 2,
      withSpaces: 2,
    });
    expect(
      countSourceCharacters("{count, plural, one {One file} other {Many files}}", "en"),
    ).toEqual({ withoutSpaces: 16, withSpaces: 19 });
    expect(countSourceCharacters("", "en")).toEqual({ withoutSpaces: 0, withSpaces: 0 });
    expect(countSourceCharacters("{unclosed", "en")).toEqual({ withoutSpaces: 9, withSpaces: 9 });
  });

  it("gives repetitions precedence and never invents unavailable matches", () => {
    expect(matchBucket(100, true)).toBe("repetition");
    expect(matchBucket(null)).toBe("unavailable");
  });
  it("keeps decimal costs exact", () => {
    expect(usdString(usdUnits("0.10") + usdUnits("0.20"))).toBe("0.30000000");
    expect(unitCost("0.12", 1000, 25)).toBe("30.00000000");
    expect(unitCost("0.00000001", 1)).toBe("0.00000001");
    expect(() => usdUnits("-1")).toThrow();
    expect(paidPercent({ new: 50 }, "unavailable")).toBe(50);
    expect(paidPercent({ new: 50 }, "new")).toBe(50);
    expect(paidPercent({ "100": 0 }, "unavailable")).toBe(100);
    expect(paidPercent(null, "new")).toBe(100);
    // An in-context match is paid as a 100% match unless the line prices it.
    expect(paidPercent({ "100": 10 }, "101")).toBe(10);
    expect(paidPercent({ "100": 10, "101": 0 }, "101")).toBe(0);
    expect(paidPercent(null, "101")).toBe(100);
  });
  it("rejects invalid date ranges", () => {
    expect(
      REPORT_QUERY_SCHEMAS.activity.safeParse({ from: "2026-09-06", to: "2026-09-01" }).success,
    ).toBe(false);
  });
});
