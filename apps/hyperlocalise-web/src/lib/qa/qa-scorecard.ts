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

import { MQM_SEVERITY_WEIGHTS, mqmDimensions, mqmSeverities } from "./mqm";
import type { ProjectQaFinding, ProjectQaReport } from "./qa-report-client";

/** Findings one scorecard export reads at most; the file says when it stops early. */
export const QA_SCORECARD_MAX_FINDINGS = 20_000;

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

/**
 * An LQA scorecard for one scan as CSV rows: the score per language, the scored errors by MQM
 * dimension and severity, and every finding with what it cost. Column names are a stable
 * English export format, and dimensions, severities and checks use their ids, so the file can
 * be compared across scans and imported into other tools.
 */
export function buildQaScorecardRows(input: {
  projectName: string;
  report: ProjectQaReport;
  findings: readonly ProjectQaFinding[];
  truncated: boolean;
}): string[][] {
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

    // Charged errors by dimension and severity, from the findings this export read.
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

  rows.push(
    [],
    [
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
      "Source",
      "Translation",
      "Marked text",
      "Message",
    ],
  );
  for (const finding of findings) {
    const mqm = finding.mqm;
    const marked =
      mqm?.spanStart != null && mqm.spanEnd != null
        ? finding.targetText.slice(mqm.spanStart, mqm.spanEnd)
        : "";
    rows.push([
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
      cell(finding.sourceText),
      cell(finding.targetText),
      cell(marked),
      cell(finding.message),
    ]);
  }
  return rows;
}

/** The scorecard as a CSV file, with a byte-order mark so spreadsheets read it as UTF-8. */
export function buildQaScorecardCsv(input: Parameters<typeof buildQaScorecardRows>[0]) {
  return `﻿${serializeCsvRows(buildQaScorecardRows(input))}\n`;
}

export function qaScorecardFilename(input: { projectName: string; report: ProjectQaReport }) {
  const date = (input.report.completedAt ?? input.report.createdAt).slice(0, 10);
  const project =
    input.projectName
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/gu, "")
      .slice(0, 60) || "project";
  return `${project}-lqa-scorecard-${date}.csv`;
}
