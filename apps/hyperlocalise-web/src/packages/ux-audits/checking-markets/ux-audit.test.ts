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

import { captureOffset } from "./showing-markets/capture-frame";
import { parseSiteUrl } from "./site-url";
import {
  marketScore,
  priorityOf,
  rankFindings,
  scoreChange,
  scoreLabel,
  scoredMarkets,
  type UxAuditFinding,
  type UxAuditMarketRun,
  type UxAuditProblem,
} from "./ux-audit";

function finding(id: string, impact: number, confidence: number, ease: number): UxAuditFinding {
  return {
    id,
    problemId: id,
    isNew: false,
    dismissed: false,
    issues: [],
    title: id,
    headline: id,
    reason: "",
    advice: null,
    page: "home",
    pageUrl: "https://example.com/",
    devices: ["phone"],
    impact,
    confidence,
    ease,
    capture: null,
    region: null,
    captureNote: null,
    comparison: null,
    visit: null,
  };
}

function run(
  id: string,
  findings: UxAuditFinding[] = [],
  status: UxAuditMarketRun["status"] = { code: "checked" },
): UxAuditMarketRun {
  return {
    market: { id, name: id, languages: ["ja"] },
    status,
    findings,
    checkout: null,
    fixed: [],
    previous: null,
  };
}

describe("priorityOf", () => {
  it.each([
    [9, 9, "fix_first"],
    [6, 9, "fix_soon"],
    [5, 8, "fix_soon"],
    [4, 9, "minor"],
  ])("gives impact %i and confidence %i the priority %s", (impact, confidence, priority) => {
    expect(priorityOf(finding("one", impact, confidence, 1))).toBe(priority);
  });
});

describe("rankFindings", () => {
  it("puts the priority first, and then the best return for the work", () => {
    const ranked = rankFindings([
      run("japan", [finding("big and hard", 9, 9, 2), finding("small and quick", 4, 9, 10)]),
      run("germany", [finding("big and quick", 8, 8, 8)]),
    ]);
    expect(ranked.map((item) => item.finding.id)).toEqual([
      "big and quick",
      "big and hard",
      "small and quick",
    ]);
  });
});

describe("marketScore", () => {
  it("starts at 100, and each problem takes its share of what is left", () => {
    expect(marketScore(run("clean"))).toBe(100);
    expect(marketScore(run("one", [finding("one", 9, 9, 1)]))).toBe(27);
    expect(marketScore(run("two", [finding("one", 9, 9, 1), finding("two", 9, 9, 1)]))).toBe(7);
  });

  it("doesn't count how hard a problem is to fix", () => {
    const score = (ease: number) => marketScore(run("japan", [finding("one", 9, 9, ease)]));
    expect(score(1)).toBe(score(10));
  });

  it.each<UxAuditProblem>(["blocked", "timed_out", "failed", "country_unavailable", "cancelled"])(
    "gives no score when a market was %s",
    (reason) => {
      expect(
        marketScore(run("japan", [], { code: "not_finished", reason, page: null })),
      ).toBeNull();
    },
  );
});

describe("scoreLabel", () => {
  it.each([
    [50, "poor"],
    [51, "needs_work"],
    [80, "needs_work"],
    [81, "good"],
  ])("calls %i %s", (score, label) => {
    expect(scoreLabel(score)).toBe(label);
  });
});

describe("scoredMarkets", () => {
  it("starts with the lowest score, and leaves out markets without one", () => {
    const markets = scoredMarkets([
      run("clean"),
      run("blocked", [], { code: "not_finished", reason: "blocked", page: null }),
      run("poor", [finding("one", 9, 9, 1)]),
    ]);
    expect(markets.map(({ market }) => market.id)).toEqual(["poor", "clean"]);
  });
});

describe("parseSiteUrl", () => {
  it.each([
    ["example.com", "https://example.com/"],
    [" http://example.com/ja ", "http://example.com/ja"],
    ["https://例え.jp", "https://xn--r8jz45g.jp/"],
  ])("reads %s", (typed, expected) => {
    expect(parseSiteUrl(typed)).toBe(expected);
  });

  it.each(["", "example", "two words.com", "ftp://example.com", "10.0.0.1", "https://a:b@c.com"])(
    "refuses %j",
    (typed) => {
      expect(parseSiteUrl(typed)).toBeNull();
    },
  );
});

describe("captureOffset", () => {
  const capture = { url: "", width: 400, height: 2000 };
  const region = (y: number) => ({ x: 0, y, width: 1, height: 0.05 });

  it("shows the marked part, and never less than a full frame", () => {
    expect(captureOffset(capture, null)).toBe(0);
    expect(captureOffset(capture, region(0.02))).toBe(0);
    expect(captureOffset(capture, region(0.5))).toBeCloseTo(0.3917, 3);
    expect(captureOffset(capture, region(0.98))).toBeCloseTo(0.5667, 3);
    expect(captureOffset({ ...capture, height: 300 }, region(0.5))).toBe(0);
  });
});

describe("dismissed problems", () => {
  const market = run("japan", [{ ...finding("tax", 9, 9, 5), dismissed: true }]);

  it("count for nothing, and are listed on their own", () => {
    expect(marketScore(market)).toBe(100);
    expect(rankFindings([market])).toEqual([]);
    expect(rankFindings([market], { dismissed: true })).toHaveLength(1);
  });
});

describe("scoreChange", () => {
  const prices = finding("prices", 6, 9, 5);
  const payment: UxAuditFinding = { ...finding("cards", 9, 9, 5), page: "payment" };
  const later = (
    findings: UxAuditFinding[],
    before: UxAuditFinding[],
    includedCheckout = false,
  ): UxAuditMarketRun => ({
    ...run("japan", findings),
    checkout: "reached_payment",
    previous: { includedCheckout, ratings: before },
  });

  it("is null for a first check, and for one that didn't finish", () => {
    expect(scoreChange(run("japan", [prices]))).toBeNull();
    expect(
      scoreChange({
        ...later([], [prices]),
        status: { code: "not_finished", reason: "blocked", page: null },
      }),
    ).toBeNull();
  });

  it("compares with the last check", () => {
    expect(scoreChange(later([prices], [prices]))).toEqual({ code: "none" });
    expect(scoreChange(later([], [prices]))).toEqual({ code: "up", from: 68 });
    expect(scoreChange(later([prices], []))).toEqual({ code: "down", from: 100 });
  });

  it("doesn't blame the site for a checkout that wasn't checked before", () => {
    expect(scoreChange(later([prices, payment], [prices]))).toEqual({ code: "checked_more" });
    expect(scoreChange(later([prices, payment], [prices], true))).toMatchObject({ code: "down" });
    // The other pages got worse too.
    expect(scoreChange(later([prices, payment], []))).toMatchObject({ code: "down" });
  });
});
