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
  createReportsWordCounts,
  reportsActivity,
  reportsAiUsage,
  reportsContributors,
  reportsCosts,
  reportsLaraAiUsage,
  reportsLoggedTime,
} from "@/packages/reports/reading-reports/reports.fixture";
import { reportsBudgets } from "@/packages/reports/pricing-work/pricing-work.fixture";
import { DEFAULT_REPORTS_STATE } from "@/packages/reports/filtering-reports/reports-url-state";
import type { InternalReport } from "@/lib/go-svc/go-svc-reports-api";

import { formatReportDates, reportEmailContent, reportEmailFilters } from "./report-email-content";

const answer = (body: Record<string, unknown>) => body as unknown as InternalReport;

const wordCounts = {
  unit: "words",
  step: "translation",
  mode: "arrived",
  groupBy: "project",
  ...createReportsWordCounts(),
};

describe("reportEmailContent", () => {
  it("gives an activity report's figures against the days before", () => {
    const content = reportEmailContent("activity", answer({ activity: reportsActivity }));
    expect(content.figures).toEqual([
      { label: "Words finished", value: "389,450", change: "+18% on the 28 days before" },
      { label: "Words reviewed", value: "159,675", change: "+10% on the 28 days before" },
      { label: "Words to translate", value: "412,900", change: "+9% on the 28 days before" },
    ]);
    expect(content.table?.columns).toEqual(["Language", "Words finished"]);
    expect(content.table?.rows[0]).toEqual(["de-DE", "98,420"]);
  });

  it("compares with nothing when Reports was not counting the days before", () => {
    const period = { ...reportsActivity.period, hasEarlierData: false };
    const content = reportEmailContent(
      "activity",
      answer({ activity: { ...reportsActivity, period } }),
    );
    expect(content.figures.map(({ change }) => change)).toEqual([null, null, null]);
  });

  it("lists the first ten rows and counts the rest", () => {
    const [row] = wordCounts.rows;
    const content = reportEmailContent(
      "words",
      answer({
        wordCounts: {
          ...wordCounts,
          uncounted: 1,
          groupCount: 64,
          rows: Array.from({ length: 50 }, () => row),
        },
      }),
    );
    expect(content.figures[0]).toMatchObject({
      label: "Words that arrived (translation)",
      value: "58,290",
    });
    expect(content.table?.rows).toHaveLength(10);
    expect(content.table?.moreRows).toBe(54);
    expect(content.notes).toEqual(["1 string could not be counted."]);
  });

  it("names a language once when words are grouped by it", () => {
    const content = reportEmailContent(
      "words",
      answer({ wordCounts: { ...wordCounts, groupBy: "language" } }),
    );
    expect(content.table?.columns).toEqual(["Language", "Words"]);
    expect(content.table?.rows[0]).toEqual(["de-DE", "18,420"]);
  });

  it("has no table when there is nothing to list", () => {
    const content = reportEmailContent(
      "words",
      answer({ wordCounts: { ...wordCounts, rows: [], total: 0, groupCount: 0 } }),
    );
    expect(content.table).toBeNull();
  });

  it("gives people's work, time and cost, and says what has no price", () => {
    const content = reportEmailContent(
      "contributors",
      answer({ contributors: reportsContributors }),
    );
    expect(content.table?.rows[0]).toEqual(["Mina Park", "6,200", "4 h 00 min", "$512.40"]);
    expect(content.notes).toEqual(["3 finished strings have no price yet."]);
  });

  it("gives the time logged per task", () => {
    const content = reportEmailContent("time", answer({ time: reportsLoggedTime }));
    expect(content.figures[0]).toEqual({
      label: "Time logged",
      value: "64 h 30 min",
      change: "-8% on the 28 days before",
    });
    expect(content.table?.rows).toEqual([["Release 4.2 strings", "ja-JP", "9 h 15 min"]]);
  });

  it("shows the characters Lara translated, which has no tokens", () => {
    const content = reportEmailContent("ai", answer({ aiUsage: reportsLaraAiUsage }));
    expect(content.figures.map(({ label, value }) => [label, value])).toEqual([
      ["AI credit", "$12.50"],
      ["AI calls", "460"],
      ["Tokens", "1,580,000"],
      ["Characters translated", "2,600,000"],
    ]);
    expect(content.table?.rows[0]).toEqual(["lara/lara", "320", "0", "2,600,000", "$9.10"]);
  });

  it("counts every token the page counts, and keeps the second detail", () => {
    const withCache = { ...reportsAiUsage.totals, cacheAndReasoningTokens: 1_000_000 };
    const content = reportEmailContent(
      "ai",
      answer({ aiUsage: { ...reportsAiUsage, totals: withCache, totalGroups: 5 } }),
    );
    expect(content.figures[2]).toMatchObject({ label: "Tokens", value: "25,000,000" });
    expect(content.table?.columns).toEqual(["Area · Model", "Calls", "Tokens", "AI credit"]);
    expect(content.table?.rows[0]).toEqual([
      "Translation · openai/gpt-6-luna",
      "2,140",
      "22,300,000",
      "$38.40",
    ]);
    expect(content.table?.moreRows).toBe(2);
  });

  it("lists what was spent outside projects with the projects", () => {
    const content = reportEmailContent("costs", answer({ costs: reportsCosts }));
    expect(content.table?.rows).toEqual([
      ["Web app", "$3,410.00", "$612.40", "$4,022.40"],
      ["Outside any project", "", "$18.20", "$18.20"],
    ]);
  });

  it("counts the budgets that are over, or will be", () => {
    const content = reportEmailContent("budgets", answer({ budgets: reportsBudgets }));
    expect(content.figures.map(({ value }) => value)).toEqual(["2", "0", "1"]);
    expect(content.table?.rows[1]).toEqual([
      "Help centre",
      "$5,000.00",
      "$4,880.00",
      "$5,780.00",
      "Forecast over",
    ]);
  });
});

describe("how an email names its report", () => {
  it("writes one day once", () => {
    expect(formatReportDates({ from: "2026-12-14", to: "2026-12-20" })).toBe(
      "Dec 14, 2026 to Dec 20, 2026",
    );
    expect(formatReportDates({ from: "2026-12-23", to: "2026-12-23" })).toBe("Dec 23, 2026");
  });

  it("says what the report is narrowed to", () => {
    expect(
      reportEmailFilters(
        { ...DEFAULT_REPORTS_STATE, targetLocale: "de-DE", jobId: "job_1" },
        "Web",
      ),
    ).toEqual(["Web", "one job", "German (Germany)"]);
  });
});
