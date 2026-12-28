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
import { serializeCsvRows } from "@/lib/csv/serialize-csv-rows";
import { getLocaleLabel } from "@/lib/i18n/locales";
import { SPREADSHEET_EPOCH_DAYS } from "@/lib/spreadsheet/spreadsheet-file";
import {
  numberCell,
  textCell,
  XLSX_CONTENT_TYPE,
  xlsxBytes,
  type XlsxCell,
  type XlsxLook,
  type XlsxSheet,
} from "@/lib/spreadsheet/xlsx-workbook";
import { DAY_MS } from "@/lib/time-zone/calendar-day";

import type { QaExportFormat } from "@/packages/qa/reviewing-findings/qa-export-menu";
import {
  MQM_SEVERITY_WEIGHTS,
  mqmDimensions,
  mqmSeverities,
} from "@/packages/qa/setting-checks/mqm";
import type {
  ProjectQaFinding,
  WorkspaceQaFinding,
} from "@/packages/qa/reviewing-findings/qa-finding";
import type {
  ProjectQaReport,
  WorkspaceQaReportRow,
} from "@/packages/qa/following-scans/qa-report";

/** Findings one scorecard or workspace export reads at most; the file says when it stops early. */
export const QA_SCORECARD_MAX_FINDINGS = 20_000;
/** Findings an export asks for at a time: the most go-svc returns, `qaFindingsMaxLimit`. */
export const QA_EXPORT_PAGE_SIZE = 1_000;

export const QA_EXPORT_CSV_CONTENT_TYPE = "text/csv;charset=utf-8";
export const QA_EXPORT_XLSX_CONTENT_TYPE = XLSX_CONTENT_TYPE;

const QA_FINDING_COLUMNS = [
  "Language",
  "File",
  "Key",
  "Check",
  "Dimension",
  "Subcategory",
  "Severity",
  "Points",
  "Counted",
  "Raised by",
  "Status",
  "Ignore reason",
  "Source",
  "Translation",
  "Marked text",
  "Message",
] as const;

export type QaScorecardExportInput = {
  projectName: string;
  report: ProjectQaReport;
  findings: readonly ProjectQaFinding[];
  truncated: boolean;
};

export type WorkspaceQaExportInput = {
  organizationSlug: string;
  reports: readonly WorkspaceQaReportRow[];
  findings: readonly WorkspaceQaFinding[];
  truncated: boolean;
  exportedAt?: string;
};

/**
 * A spreadsheet runs a cell that starts with one of these as a formula. Translations and
 * messages are user text, so such a cell gets a leading apostrophe.
 */
const FORMULA_PREFIX = /^[=+\-@\t\r]/u;

function cell(value: string | number | boolean | null | undefined) {
  if (value == null) return "";
  const text = typeof value === "string" ? value : String(value);
  return FORMULA_PREFIX.test(text) ? `'${text}` : text;
}

function percent(part: number, whole: number | undefined) {
  if (!whole) return "";
  return String(Math.round((part / whole) * 1000) / 10);
}

/** How many per 1,000 scored words, to compare languages and scans of different sizes. */
function perThousandWords(count: number, words: number) {
  if (!words) return "";
  return String(Math.round((count / words) * 10_000) / 10);
}

function slugifyFilenamePart(value: string, fallback: string) {
  return (
    value
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/gu, "")
      .slice(0, 60) || fallback
  );
}

function buildQaFindingRow(finding: ProjectQaFinding): string[] {
  const mqm = finding.mqm;
  const marked =
    mqm?.spanStart != null && mqm.spanEnd != null
      ? finding.targetText.slice(mqm.spanStart, mqm.spanEnd)
      : "";
  return [
    finding.targetLocale,
    cell(finding.sourcePath),
    cell(finding.key),
    finding.checkType,
    mqm?.dimension ?? "",
    mqm?.subcategory ?? "",
    mqm?.severity ?? finding.severity,
    mqm ? String(mqm.points) : "",
    finding.status === "ignored" ? "ignored" : (mqm?.charge ?? ""),
    mqm?.origin ?? "automatic",
    finding.status ?? "open",
    cell(finding.ignoreReason),
    cell(finding.sourceText),
    cell(finding.targetText),
    cell(marked),
    cell(finding.message),
  ];
}

/** Charged errors by dimension and severity, from the findings this export read. */
function countByDimension(findings: readonly ProjectQaFinding[]) {
  const matrix = new Map<string, Record<string, number>>();
  for (const finding of findings) {
    const mqm = finding.mqm;
    if (!mqm?.dimension || finding.status === "ignored") continue;
    if (mqm.charge && mqm.charge !== "charged") continue;
    const counts = matrix.get(mqm.dimension) ?? {};
    counts[mqm.severity] = (counts[mqm.severity] ?? 0) + 1;
    counts.points = (counts.points ?? 0) + mqm.points;
    matrix.set(mqm.dimension, counts);
  }
  return matrix;
}

function buildQaScorecardSummaryRows(input: QaScorecardExportInput): string[][] {
  const { report, findings } = input;
  const quality = report.summary.quality;
  const rows: string[][] = [
    ["Project", cell(input.projectName)],
    ["Scan", report.id],
    ["Completed", report.completedAt ?? ""],
  ];
  if (!quality) {
    rows.push(["Quality score", "Not scored: turn on quality scoring in QA settings"]);
  } else {
    rows.push(
      ["Model", `MQM (version ${quality.version})`],
      ["Pass threshold", String(quality.threshold)],
      [
        "Severity points",
        mqmSeverities
          .map(
            (severity) =>
              `${severity} ${quality.severityPoints?.[severity] ?? MQM_SEVERITY_WEIGHTS[severity]}`,
          )
          .join("; "),
      ],
      [
        "Dimension weights",
        mqmDimensions
          .map((dimension) => `${dimension} ${quality.dimensionWeights?.[dimension] ?? 1}`)
          .join("; "),
      ],
      [
        "Not charged",
        `repeat ${quality.uncountedFindings?.repeat ?? 0}; duplicate ${
          quality.uncountedFindings?.duplicate ?? 0
        }; unscored ${quality.uncountedFindings?.unscored ?? 0}`,
      ],
    );
  }
  if (input.truncated) {
    rows.push([
      "Note",
      `Findings stop at the first ${QA_SCORECARD_MAX_FINDINGS}; the scores cover every finding.`,
    ]);
  }

  if (quality) {
    rows.push(
      [],
      [
        "Language",
        "Score",
        "Passed",
        "Penalty points",
        "Critical errors",
        "Scored words",
        "Total words",
        "Completion %",
        "Penalty points per 1,000 words",
        "Findings per 1,000 words",
        "Reviewed score",
        "Reviewed passed",
        "Reviewed findings",
      ],
    );
    for (const [locale, row] of Object.entries(quality.byLocale).toSorted(([a], [b]) =>
      a.localeCompare(b),
    )) {
      const human = quality.human?.byLocale[locale];
      rows.push([
        locale,
        String(row.score),
        row.passed ? "yes" : "no",
        String(row.penaltyPoints),
        String(row.criticalCount),
        String(row.wordCount),
        row.totalWordCount == null ? "" : String(row.totalWordCount),
        percent(row.wordCount, row.totalWordCount),
        perThousandWords(row.penaltyPoints, row.wordCount),
        // Every finding in the scan, not only the ones this export read.
        perThousandWords(report.summary.byLocale[locale] ?? 0, row.wordCount),
        human ? String(human.score) : "",
        human ? (human.passed ? "yes" : "no") : "",
        human ? String(human.findingCount) : "",
      ]);
    }
    rows.push([
      "All",
      String(quality.score),
      quality.passed ? "yes" : "no",
      String(quality.penaltyPoints),
      String(quality.criticalCount),
      String(quality.wordCount),
      quality.totalWordCount == null ? "" : String(quality.totalWordCount),
      percent(quality.wordCount, quality.totalWordCount),
      perThousandWords(quality.penaltyPoints, quality.wordCount),
      perThousandWords(report.findingCount, quality.wordCount),
      quality.human ? String(quality.human.score) : "",
      quality.human ? (quality.human.passed ? "yes" : "no") : "",
      quality.human ? String(quality.human.findingCount) : "",
    ]);

    const matrix = countByDimension(findings);
    rows.push([], ["Dimension", ...mqmSeverities, "Penalty points"]);
    for (const dimension of mqmDimensions) {
      const counts = matrix.get(dimension);
      if (!counts) continue;
      rows.push([
        dimension,
        ...mqmSeverities.map((severity) => String(counts[severity] ?? 0)),
        String(Math.round((counts.points ?? 0) * 100) / 100),
      ]);
    }
  }

  return rows;
}

function buildQaScorecardFindingRows(findings: readonly ProjectQaFinding[]): string[][] {
  return [[...QA_FINDING_COLUMNS], ...findings.map((finding) => buildQaFindingRow(finding))];
}

const SUMMARY_WIDTHS = [30, 12, 12];
const FINDING_WIDTHS: Partial<Record<string, number>> = {
  Project: 24,
  File: 30,
  Key: 30,
  Check: 24,
  Dimension: 18,
  Subcategory: 18,
  "Ignore reason": 30,
  Source: 50,
  Translation: 50,
  "Marked text": 24,
  Message: 50,
};

function dayCell(value: string): XlsxCell {
  const at = Date.parse(value);
  if (Number.isNaN(at)) return textCell(value);
  const day = Math.floor(at / DAY_MS) + SPREADSHEET_EPOCH_DAYS;
  return { t: "n", v: day, z: "mmm d, yyyy" };
}

const resultCell = (passed: boolean) =>
  passed ? textCell("Passed", "good") : textCell("Failed", "bad");

const headingCells = (headings: readonly string[]) =>
  headings.map((heading) => textCell(heading, "heading"));

/** A number that the CSV writes as text, or an empty cell. */
const countCell = (value: string | number | null | undefined, look?: XlsxLook) =>
  value == null || value === "" ? null : numberCell(Number(value), look);

/** The findings as a table, with the same columns as the CSV. */
function findingsSheet(rows: string[][]): XlsxSheet {
  const [headings = [], ...findings] = rows;
  const points = headings.indexOf("Points");
  return {
    name: "Findings",
    rows: [
      headingCells(headings),
      ...findings.map((row) =>
        row.map((value, column) => {
          if (column === points) return countCell(value);
          return value ? textCell(value) : null;
        }),
      ),
    ],
    widths: headings.map((heading) => FINDING_WIDTHS[heading] ?? 12),
    isTable: true,
  };
}

const LANGUAGE_HEADINGS = [
  "Language",
  "Code",
  "Result",
  "Score",
  "Critical errors",
  "Penalty points",
  "Scored words",
  "Total words",
  "Completion %",
  "Penalty points per 1,000 words",
  "Findings per 1,000 words",
  "Reviewed score",
  "Reviewed result",
  "Reviewed findings",
];

type QaQuality = NonNullable<ProjectQaReport["summary"]["quality"]>;

/** One line of the scorecard: a language, or all of them. */
function scoreCells(
  names: XlsxCell[],
  row: Pick<
    QaQuality,
    "score" | "passed" | "criticalCount" | "penaltyPoints" | "wordCount" | "totalWordCount"
  >,
  findingCount: number,
  human: { score: number; passed: boolean; findingCount: number } | undefined,
  look?: XlsxLook,
): XlsxCell[] {
  return [
    ...names,
    resultCell(row.passed),
    numberCell(row.score, look),
    numberCell(row.criticalCount, row.criticalCount > 0 ? "bad" : look),
    numberCell(row.penaltyPoints, look),
    numberCell(row.wordCount, look),
    countCell(row.totalWordCount, look),
    countCell(percent(row.wordCount, row.totalWordCount), look),
    countCell(perThousandWords(row.penaltyPoints, row.wordCount), look),
    countCell(perThousandWords(findingCount, row.wordCount), look),
    countCell(human?.score, look),
    human ? resultCell(human.passed) : null,
    countCell(human?.findingCount, look),
  ];
}

/** The result first, then the languages from the lowest score up, then the errors by dimension. */
function scorecardSheets({
  projectName,
  report,
  findings,
  truncated,
}: QaScorecardExportInput): XlsxSheet[] {
  const { quality, byLocale } = report.summary;
  const rows: XlsxCell[][] = [
    [
      textCell(projectName, "bold"),
      ...(quality ? [numberCell(quality.score, "bold"), resultCell(quality.passed)] : []),
    ],
    [textCell("Scanned"), report.completedAt ? dayCell(report.completedAt) : null],
    quality
      ? [textCell("Passes at"), numberCell(quality.threshold)]
      : [textCell("Not scored: turn on quality scoring in QA settings")],
  ];
  if (truncated) {
    rows.push([
      textCell(
        `Findings stop at the first ${QA_SCORECARD_MAX_FINDINGS}; the scores cover every finding.`,
      ),
    ]);
  }
  const findingRows = findingsSheet(buildQaScorecardFindingRows(findings));
  if (!quality) return [{ name: "Summary", rows, widths: SUMMARY_WIDTHS }, findingRows];

  const languages = Object.entries(quality.byLocale).toSorted(
    ([a, one], [b, other]) => one.score - other.score || a.localeCompare(b),
  );
  rows.push(
    [],
    headingCells(LANGUAGE_HEADINGS),
    ...languages.map(([locale, row]) =>
      scoreCells(
        [textCell(getLocaleLabel(locale)), textCell(locale)],
        row,
        byLocale[locale] ?? 0,
        quality.human?.byLocale[locale],
      ),
    ),
    scoreCells(
      [textCell("All languages", "bold"), null],
      quality,
      report.findingCount,
      quality.human ?? undefined,
      "bold",
    ),
  );

  const matrix = countByDimension(findings);
  rows.push([], headingCells(["Dimension", ...mqmSeverities, "Penalty points"]));
  for (const dimension of mqmDimensions) {
    const counts = matrix.get(dimension);
    if (!counts) continue;
    rows.push([
      textCell(dimension),
      ...mqmSeverities.map((severity) => numberCell(counts[severity] ?? 0)),
      numberCell(Math.round((counts.points ?? 0) * 100) / 100),
    ]);
  }

  const { uncountedFindings, severityPoints, dimensionWeights } = quality;
  const settings: XlsxCell[][] = [
    [textCell("Model"), textCell(`MQM (version ${quality.version})`)],
    [textCell("Scan"), textCell(report.id)],
    [],
    headingCells(["Severity", "Points"]),
    ...mqmSeverities.map((severity) => [
      textCell(severity),
      numberCell(severityPoints?.[severity] ?? MQM_SEVERITY_WEIGHTS[severity]),
    ]),
    [],
    headingCells(["Dimension", "Weight"]),
    ...mqmDimensions.map((dimension) => [
      textCell(dimension),
      numberCell(dimensionWeights?.[dimension] ?? 1),
    ]),
    [],
    headingCells(["Not charged", "Findings"]),
    [textCell("Repeats"), numberCell(uncountedFindings?.repeat ?? 0)],
    [textCell("Duplicates"), numberCell(uncountedFindings?.duplicate ?? 0)],
    [textCell("Unscored"), numberCell(uncountedFindings?.unscored ?? 0)],
  ];
  return [
    {
      name: "Summary",
      rows,
      widths: [
        ...SUMMARY_WIDTHS,
        ...LANGUAGE_HEADINGS.slice(3).map((heading) => Math.max(15, heading.length + 2)),
      ],
    },
    findingRows,
    { name: "How it is scored", rows: settings, widths: [24, 24] },
  ];
}

/**
 * An LQA scorecard for one scan as CSV rows: the score per language, the scored errors by MQM
 * dimension and severity, and every finding with what it cost. Column names are a stable
 * English export format, and dimensions, severities and checks use their ids, so the file can
 * be compared across scans and imported into other tools.
 */
export function buildQaScorecardRows(input: QaScorecardExportInput): string[][] {
  return [
    ...buildQaScorecardSummaryRows(input),
    [],
    ...buildQaScorecardFindingRows(input.findings),
  ];
}

/** The scorecard as a CSV file, with a byte-order mark so spreadsheets read it as UTF-8. */
export function buildQaScorecardCsv(input: QaScorecardExportInput) {
  return `\uFEFF${serializeCsvRows(buildQaScorecardRows(input))}\n`;
}

/** The scorecard as an Excel file for people: the result, the findings and how it is scored. */
export function buildQaScorecardXlsx(input: QaScorecardExportInput) {
  return xlsxBytes(scorecardSheets(input));
}

export function qaScorecardFilename(input: {
  projectName: string;
  report: ProjectQaReport;
  format?: QaExportFormat;
}) {
  const date = (input.report.completedAt ?? input.report.createdAt).slice(0, 10);
  const project = slugifyFilenamePart(input.projectName, "project");
  const extension = input.format ?? "csv";
  return `${project}-lqa-scorecard-${date}.${extension}`;
}

function buildWorkspaceQaSummaryRows(input: WorkspaceQaExportInput): string[][] {
  const exportedAt = input.exportedAt ?? new Date().toISOString();
  const rows: string[][] = [
    ["Workspace", cell(input.organizationSlug)],
    ["Exported", exportedAt],
  ];
  if (input.truncated) {
    rows.push(["Note", `Findings stop at the first ${QA_SCORECARD_MAX_FINDINGS}.`]);
  }
  if (input.reports.length > 0) {
    rows.push([], ["Project", "Status", "Last completed scan", "Errors", "Warnings", "Segments"]);
    for (const row of [...input.reports].toSorted((a, b) =>
      a.projectName.localeCompare(b.projectName),
    )) {
      const succeeded = row.report?.status === "succeeded" ? row.report : null;
      rows.push([
        cell(row.projectName),
        row.report?.status ?? "not_scanned",
        row.lastSuccessfulAt ?? "",
        succeeded ? String(succeeded.errorCount) : "",
        succeeded ? String(succeeded.warningCount) : "",
        succeeded ? String(succeeded.segmentCount) : "",
      ]);
    }
  }
  return rows;
}

function buildWorkspaceQaFindingRows(findings: readonly WorkspaceQaFinding[]): string[][] {
  return [
    ["Project", ...QA_FINDING_COLUMNS],
    ...findings.map((finding) => [cell(finding.projectName), ...buildQaFindingRow(finding)]),
  ];
}

/** Workspace-wide QA report as flat rows: per-project summary and every finding across projects. */
export function buildWorkspaceQaRows(input: WorkspaceQaExportInput): string[][] {
  return [
    ...buildWorkspaceQaSummaryRows(input),
    [],
    ...buildWorkspaceQaFindingRows(input.findings),
  ];
}

/** Workspace-wide QA findings as a CSV file, with a UTF-8 BOM for spreadsheet compatibility. */
export function buildWorkspaceQaCsv(input: WorkspaceQaExportInput) {
  return `\uFEFF${serializeCsvRows(buildWorkspaceQaRows(input))}\n`;
}

const SCAN_STATUSES: Record<string, string> = {
  queued: "Waiting",
  running: "Scanning",
  succeeded: "Scanned",
  failed: "Failed",
  cancelled: "Cancelled",
};

function workspaceSummarySheet(input: WorkspaceQaExportInput): XlsxSheet {
  const { organizationSlug, reports, truncated } = input;
  const rows: XlsxCell[][] = [
    [textCell(organizationSlug, "bold")],
    [textCell("Exported"), dayCell(input.exportedAt ?? new Date().toISOString())],
  ];
  if (truncated) {
    rows.push([textCell(`Findings stop at the first ${QA_SCORECARD_MAX_FINDINGS}.`)]);
  }
  if (reports.length > 0) {
    rows.push(
      [],
      headingCells(["Project", "Last scan", "Scanned", "Errors", "Warnings", "Segments"]),
      ...reports
        .toSorted((a, b) => a.projectName.localeCompare(b.projectName))
        .map(({ projectName, report, lastSuccessfulAt }) => {
          const succeeded = report?.status === "succeeded" ? report : null;
          const errors = succeeded?.errorCount;
          return [
            textCell(projectName),
            textCell(report ? (SCAN_STATUSES[report.status] ?? report.status) : "Not scanned"),
            lastSuccessfulAt ? dayCell(lastSuccessfulAt) : null,
            countCell(errors, errors ? "bad" : undefined),
            countCell(succeeded?.warningCount),
            countCell(succeeded?.segmentCount),
          ];
        }),
    );
  }
  return { name: "Summary", rows, widths: [30, 14, 14, 12, 12, 12] };
}

/** Workspace-wide QA findings as an Excel file with Summary and Findings sheets. */
export function buildWorkspaceQaXlsx(input: WorkspaceQaExportInput) {
  return xlsxBytes([
    workspaceSummarySheet(input),
    findingsSheet(buildWorkspaceQaFindingRows(input.findings)),
  ]);
}

export function workspaceQaFilename(input: {
  organizationSlug: string;
  exportedAt?: string;
  format?: QaExportFormat;
}) {
  const date = (input.exportedAt ?? new Date().toISOString()).slice(0, 10);
  const workspace = slugifyFilenamePart(input.organizationSlug, "workspace");
  const extension = input.format ?? "csv";
  return `${workspace}-qa-findings-${date}.${extension}`;
}
