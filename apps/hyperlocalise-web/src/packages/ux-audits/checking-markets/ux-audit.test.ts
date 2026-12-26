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
import { pagePath, parseSiteUrl } from "./site-url";
import {
  frictionScore,
  marketLabel,
  rankFindings,
  summarizeMarkets,
  type UxAuditFinding,
  type UxAuditMarketRun,
  type UxAuditProblem,
} from "./ux-audit";

function finding(id: string, impact: number, confidence: number, ease: number): UxAuditFinding {
  return {
    id,
    title: id,
    summary: "",
    advice: null,
    pageUrl: "https://example.com/",
    impact,
    confidence,
    ease,
    capture: null,
    region: null,
  };
}

function run(
  id: string,
  findings: UxAuditFinding[] = [],
  status: UxAuditMarketRun["status"] = { code: "checked", stoppedAt: null },
): UxAuditMarketRun {
  return {
    market: { id, name: id, locale: "ja-JP" },
    status,
    currentUrl: null,
    latestCapture: null,
    pageUrls: [],
    findings,
  };
}

describe("rankFindings", () => {
  it("puts the finding with the highest ICE on top", () => {
    const ranked = rankFindings([
      run("japan", [finding("hard", 9, 9, 2)]),
      run("germany", [finding("quick", 7, 8, 8)]),
    ]);
    expect(ranked.map((item) => item.finding.id)).toEqual(["quick", "hard"]);
  });
});

describe("marketLabel", () => {
  it("never says that a market works well when its problem is only hard to fix", () => {
    const hard = finding("hard", 9, 9, 2);
    expect(frictionScore(hard)).toBe(73);
    expect(marketLabel(run("japan", [hard]), "germany")).toBe("needs_work");
  });

  it.each<UxAuditProblem>(["blocked", "timed_out", "failed", "country_unavailable", "cancelled"])(
    "says that a market is not finished when it was %s",
    (reason) => {
      expect(marketLabel(run("japan", [], { code: "not_finished", reason }), null)).toBe(
        "not_finished",
      );
    },
  );

  it("says that a market works well when every problem is small", () => {
    expect(marketLabel(run("france", [finding("small", 3, 9, 9)]), "japan")).toBe("works_well");
  });

  it("starts to say needs work at a friction of 20", () => {
    expect(frictionScore(finding("just", 5, 8, 1))).toBe(20);
    expect(marketLabel(run("france", [finding("just", 5, 8, 1)]), "japan")).toBe("needs_work");
  });
});

describe("summarizeMarkets", () => {
  it("shows the market to fix first, then by how much its biggest problem gets in the way", () => {
    const summaries = summarizeMarkets([
      run("clean"),
      run("hard", [finding("hard", 9, 9, 2)]),
      run("small", [finding("small", 3, 9, 1)]),
      run("quick", [finding("quick", 7, 8, 8), finding("other", 8, 8, 1)]),
    ]);
    expect(summaries.map((summary) => summary.run.market.id)).toEqual([
      "quick",
      "hard",
      "small",
      "clean",
    ]);
    expect(summaries[0]).toMatchObject({
      label: "fix_first",
      biggest: { id: "quick" },
      otherCount: 1,
    });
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

describe("pagePath", () => {
  it("shows the path as people read it", () => {
    expect(pagePath("https://example.com/%E6%96%99%E9%87%91?a=1")).toBe("/料金?a=1");
    expect(pagePath("https://example.com/%E0%A4%A")).toBe("/%E0%A4%A");
  });
});

describe("captureOffset", () => {
  const capture = { url: "", width: 400, height: 2000 };
  const region = (y: number) => ({ x: 0, y, width: 1, height: 0.05 });

  it("shows the marked part, and never less than a full frame", () => {
    expect(captureOffset(capture, null)).toBe(0);
    expect(captureOffset(capture, region(0.02))).toBe(0);
    expect(captureOffset(capture, region(0.5))).toBeCloseTo(0.4375);
    expect(captureOffset(capture, region(0.98))).toBeCloseTo(0.75);
    expect(captureOffset({ ...capture, height: 300 }, region(0.5))).toBe(0);
  });
});
