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

import { parseCsvRows } from "@/lib/csv/parse-csv-rows";

import type { ProjectQaFinding, ProjectQaReport } from "./qa-report-client";
import { buildQaScorecardCsv, buildQaScorecardRows, qaScorecardFilename } from "./qa-scorecard";

const report: ProjectQaReport = {
  id: "run-1",
  projectId: "proj-1",
  trigger: "manual",
  status: "succeeded",
  segmentCount: 10,
  findingCount: 3,
  errorCount: 1,
  warningCount: 2,
  summary: {
    byCheckType: {},
    bySeverity: {},
    byLocale: { "de-DE": 3 },
    quality: {
      model: "mqm",
      version: 3,
      threshold: 95,
      score: 98.8,
      passed: true,
      wordCount: 500,
      totalWordCount: 1000,
      penaltyPoints: 6,
      criticalCount: 0,
      byLocale: {
        "de-DE": {
          score: 98.8,
          passed: true,
          wordCount: 500,
          totalWordCount: 1000,
          penaltyPoints: 6,
          criticalCount: 0,
        },
      },
      penaltyByDimension: { terminology: 1, accuracy: 5 },
      uncountedFindings: { repeat: 1 },
      severityPoints: { critical: 10 },
      dimensionWeights: { accuracy: 2 },
      human: {
        score: 100,
        passed: true,
        penaltyPoints: 0,
        criticalCount: 0,
        findingCount: 0,
        byLocale: {
          "de-DE": {
            score: 100,
            passed: true,
            penaltyPoints: 0,
            criticalCount: 0,
            findingCount: 0,
          },
        },
      },
    },
  },
  errorCode: null,
  errorMessage: null,
  startedAt: "2026-12-01T10:00:00.000Z",
  completedAt: "2026-12-01T10:05:00.000Z",
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:05:00.000Z",
} as unknown as ProjectQaReport;

function finding(overrides: Partial<ProjectQaFinding>): ProjectQaFinding {
  return {
    id: "f",
    runId: "run-1",
    projectId: "proj-1",
    key: "checkout.title",
    sourcePath: "en.json",
    targetLocale: "de-DE",
    checkType: "glossary_violation",
    severity: "warning",
    category: "qa",
    message: "Use Kasse",
    relatedTokens: [],
    sourceText: "Checkout",
    targetText: "Bezahlen",
    editorHref: "/editor",
    status: "open",
    mqm: {
      dimension: "terminology",
      subcategory: null,
      severity: "minor",
      points: 1,
      charge: "charged",
      origin: "automatic",
      spanStart: null,
      spanEnd: null,
      classified: false,
      scored: true,
    },
    ...overrides,
  };
}

describe("buildQaScorecardRows", () => {
  const findings = [
    finding({ id: "a" }),
    finding({
      id: "b",
      key: "cart.title",
      mqm: { ...finding({}).mqm!, points: 0, charge: "repeat" },
    }),
    finding({
      id: "c",
      checkType: "quality_estimate",
      targetText: '=HYPERLINK("x")',
      message: "+1 wrong",
      mqm: {
        ...finding({}).mqm!,
        dimension: "accuracy",
        subcategory: "mistranslation",
        severity: "major",
        points: 10,
        origin: "ai",
        spanStart: 1,
        spanEnd: 10,
      },
    }),
  ];
  const rows = buildQaScorecardRows({ projectName: "Shop", report, findings, truncated: false });

  it("lists the score, completion and reviewed score per language", () => {
    const header = rows.findIndex((row) => row[0] === "Language" && row[1] === "Score");
    expect(rows[header + 1]).toEqual([
      "de-DE",
      "98.8",
      "yes",
      "6",
      "0",
      "500",
      "1000",
      "50",
      "12",
      "6",
      "100",
      "yes",
      "0",
    ]);
    expect(rows[header + 2]?.slice(0, 1)).toEqual(["All"]);
    // Penalty points and findings per 1,000 scored words.
    expect(rows[header + 2]?.slice(8, 10)).toEqual(["12", "6"]);
    expect(rows).toContainEqual(["Severity points", "neutral 0; minor 1; major 5; critical 10"]);
  });

  it("counts only charged errors by dimension and severity", () => {
    const header = rows.findIndex((row) => row[0] === "Dimension");
    expect(rows[header + 1]).toEqual(["terminology", "0", "1", "0", "0", "1"]);
    expect(rows[header + 2]).toEqual(["accuracy", "0", "0", "1", "0", "10"]);
  });

  it("lists every finding with what it cost and neutralises formulas", () => {
    const repeat = rows.find((row) => row[2] === "cart.title");
    expect(repeat?.[8]).toBe("repeat");
    const ai = rows.find((row) => row[3] === "quality_estimate");
    expect(ai?.[12]).toBe('\'=HYPERLINK("x")');
    expect(ai?.[13]).toBe("HYPERLINK");
    expect(ai?.[14]).toBe("'+1 wrong");
  });

  it("serializes to CSV that parses back", () => {
    const csv = buildQaScorecardCsv({ projectName: "Shop", report, findings, truncated: true });
    expect(csv.startsWith("﻿")).toBe(true);
    const parsed = parseCsvRows(csv.slice(1));
    expect(parsed.some((row) => row[0] === "Note")).toBe(true);
  });

  it("names the file after the project and scan date", () => {
    expect(qaScorecardFilename({ projectName: "My Shop!", report })).toBe(
      "my-shop-lqa-scorecard-2026-12-01.csv",
    );
  });
});
