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
import * as XLSX from "xlsx";

import { parseCsvRows } from "@/lib/csv/parse-csv-rows";

import type {
  ProjectQaFinding,
  WorkspaceQaFinding,
} from "@/packages/qa/reviewing-findings/qa-finding";
import type {
  ProjectQaReport,
  WorkspaceQaReportRow,
} from "@/packages/qa/following-scans/qa-report";
import {
  buildQaScorecardCsv,
  buildQaScorecardRows,
  buildQaScorecardXlsx,
  buildWorkspaceQaCsv,
  buildWorkspaceQaRows,
  buildWorkspaceQaXlsx,
  qaScorecardFilename,
  workspaceQaFilename,
} from "./qa-scorecard";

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
      status: "ignored",
      ignoreReason: "=Brand name in German",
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

  it("lists every finding with ignore reason and neutralises formulas", () => {
    const header = rows.find((row) => row[0] === "Language" && row[2] === "Key");
    expect(header?.[10]).toBe("Status");
    expect(header?.[11]).toBe("Ignore reason");
    const ignored = rows.find((row) => row[2] === "cart.title");
    expect(ignored?.[8]).toBe("ignored");
    expect(ignored?.[10]).toBe("ignored");
    expect(ignored?.[11]).toBe("'=Brand name in German");
    const ai = rows.find((row) => row[3] === "quality_estimate");
    expect(ai?.[11]).toBe("");
    expect(ai?.[13]).toBe('\'=HYPERLINK("x")');
    expect(ai?.[14]).toBe("HYPERLINK");
    expect(ai?.[15]).toBe("'+1 wrong");
  });

  it("serializes to CSV that parses back", () => {
    const csv = buildQaScorecardCsv({ projectName: "Shop", report, findings, truncated: true });
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const parsed = parseCsvRows(csv.slice(1));
    expect(parsed.some((row) => row[0] === "Note")).toBe(true);
  });

  it("writes an Excel file with the result first, real numbers and dates, and colors", async () => {
    const bytes = await buildQaScorecardXlsx({
      projectName: "Shop",
      report,
      findings,
      truncated: false,
    });
    const workbook = XLSX.read(bytes, { type: "array", bookFiles: true, cellNF: true });
    expect(workbook.SheetNames).toEqual(["Summary", "Findings", "How it is scored"]);
    const summary = workbook.Sheets.Summary!;
    const summaryRows = XLSX.utils.sheet_to_json<string[]>(summary, { header: 1 });
    expect(summaryRows[0]).toEqual(["Shop", 98.8, "Passed"]);
    expect(summary.B2).toMatchObject({ t: "n", w: "Dec 1, 2026" });
    expect(summaryRows).toContainEqual(
      expect.arrayContaining(["German (Germany)", "de-DE", "Passed", 98.8, 0, 6]),
    );
    const { files } = workbook as unknown as { files: Record<string, { content: Uint8Array }> };
    const xml = (path: string) => new TextDecoder().decode(new Uint8Array(files[path]!.content));
    expect(xml("xl/styles.xml")).toContain('<b/><sz val="12"/><color rgb="FF0F7A33"/>');
    expect(xml("xl/worksheets/sheet2.xml")).toContain('state="frozen"');
    const findingRows = XLSX.utils.sheet_to_json<string[]>(workbook.Sheets.Findings!, {
      header: 1,
    });
    expect(findingRows[0]?.[11]).toBe("Ignore reason");
    expect(findingRows[2]?.[11]).toBe("'=Brand name in German");
  });

  it("names the file after the project, scan date, and format", () => {
    expect(qaScorecardFilename({ projectName: "My Shop!", report })).toBe(
      "my-shop-lqa-scorecard-2026-12-01.csv",
    );
    expect(qaScorecardFilename({ projectName: "My Shop!", report, format: "xlsx" })).toBe(
      "my-shop-lqa-scorecard-2026-12-01.xlsx",
    );
  });
});

describe("workspace QA export", () => {
  const workspaceReports: WorkspaceQaReportRow[] = [
    {
      projectId: "proj-1",
      projectName: "Website",
      cadence: "daily",
      lastRunAt: "2026-12-01T10:05:00.000Z",
      lastSuccessfulAt: "2026-12-01T10:05:00.000Z",
      report: {
        id: "run-1",
        projectId: "proj-1",
        trigger: "manual",
        status: "succeeded",
        segmentCount: 100,
        findingCount: 2,
        errorCount: 1,
        warningCount: 1,
        summary: { byCheckType: {}, bySeverity: {}, byLocale: { "de-DE": 2 } },
        errorCode: null,
        errorMessage: null,
        startedAt: "2026-12-01T10:00:00.000Z",
        completedAt: "2026-12-01T10:05:00.000Z",
        createdAt: "2026-12-01T10:00:00.000Z",
      },
    },
  ];
  const workspaceFindings: WorkspaceQaFinding[] = [
    {
      ...finding({
        id: "wf-1",
        status: "ignored",
        ignoreReason: "Intentional for this market",
      }),
      projectName: "Website",
    },
  ];

  it("includes Project and Ignore reason columns in workspace CSV and XLSX exports", async () => {
    const input = {
      organizationSlug: "acme-corp",
      reports: workspaceReports,
      findings: workspaceFindings,
      truncated: false,
      exportedAt: "2026-12-02T09:00:00.000Z",
    };
    const rows = buildWorkspaceQaRows(input);
    const findingsHeader = rows.find((row) => row[0] === "Project" && row[1] === "Language");
    expect(findingsHeader?.[12]).toBe("Ignore reason");
    const findingRow = rows.find((row) => row[3] === "checkout.title");
    expect(findingRow?.[0]).toBe("Website");
    expect(findingRow?.[11]).toBe("ignored");
    expect(findingRow?.[12]).toBe("Intentional for this market");

    const csv = buildWorkspaceQaCsv(input);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const parsed = parseCsvRows(csv.slice(1));
    expect(parsed[0]).toEqual(["Workspace", "acme-corp"]);

    const bytes = await buildWorkspaceQaXlsx(input);
    const workbook = XLSX.read(bytes, { type: "array" });
    expect(workbook.SheetNames).toEqual(["Summary", "Findings"]);
    const xlsxFindings = XLSX.utils.sheet_to_json<string[]>(workbook.Sheets.Findings!, {
      header: 1,
    });
    expect(xlsxFindings[0]?.[0]).toBe("Project");
    expect(xlsxFindings[0]?.[12]).toBe("Ignore reason");
    expect(xlsxFindings[1]?.[0]).toBe("Website");
    expect(xlsxFindings[1]?.[12]).toBe("Intentional for this market");
  });

  it("names the workspace export file after the workspace, date, and format", () => {
    expect(
      workspaceQaFilename({
        organizationSlug: "Acme Corp!",
        exportedAt: "2026-12-02T09:00:00.000Z",
        format: "csv",
      }),
    ).toBe("acme-corp-qa-findings-2026-12-02.csv");
    expect(
      workspaceQaFilename({
        organizationSlug: "Acme Corp!",
        exportedAt: "2026-12-02T09:00:00.000Z",
        format: "xlsx",
      }),
    ).toBe("acme-corp-qa-findings-2026-12-02.xlsx");
  });
});
