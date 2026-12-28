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

import {
  buildReportsSearchParams,
  DEFAULT_REPORTS_STATE,
  parseReportsSearchParams,
  type ReportsTab,
  type ReportsUrlState,
} from "@/packages/reports/filtering-reports/reports-url-state";

/**
 * Reports by email: what is kept of the page's state for one, and how it is read back when the
 * email is built. An estimate is made for chosen tasks and not for dates, so it has no email.
 */

/** Opens the person's report emails on the Reports page, from the link in each email. */
export const REPORT_EMAILS_HASH = "report-emails";

export const REPORT_EMAIL_REPORTS = [
  "activity",
  "words",
  "contributors",
  "time",
  "ai",
  "costs",
  "budgets",
] as const satisfies readonly ReportsTab[];
export type ReportEmailReport = (typeof REPORT_EMAIL_REPORTS)[number];

export function isReportEmailReport(report: string): report is ReportEmailReport {
  return (REPORT_EMAIL_REPORTS as readonly string[]).includes(report);
}

/** The state each report reads besides the dates, which follow from when its email comes. */
export const REPORT_EMAIL_KEYS: Record<ReportEmailReport, readonly (keyof ReportsUrlState)[]> = {
  activity: ["projectId", "jobId", "targetLocale", "step"],
  words: ["projectId", "jobId", "targetLocale", "step", "unit", "mode", "groupBy"],
  contributors: ["projectId", "jobId", "targetLocale", "step", "unit", "person"],
  time: ["projectId", "jobId", "targetLocale"],
  ai: ["projectId", "jobId", "aiGroup", "aiThen", "aiMeasure", "aiFilters"],
  costs: ["projectId", "targetLocale"],
  budgets: ["projectId"],
};

/**
 * The filters an email keeps, as a query string. What the report does not read is left out, so
 * the same report with the same filters is always the same email.
 */
export function reportEmailView(report: ReportEmailReport, state: ReportsUrlState): string {
  const kept = Object.fromEntries(REPORT_EMAIL_KEYS[report].map((key) => [key, state[key]]));
  return buildReportsSearchParams({ ...DEFAULT_REPORTS_STATE, ...kept }).toString();
}

/** The page's state for an email: what its link opens and what its figures are asked for with. */
export function reportEmailState(
  report: ReportEmailReport,
  view: string,
  dates?: { from: string; to: string },
): ReportsUrlState {
  return {
    ...parseReportsSearchParams(new URLSearchParams(view)),
    tab: report,
    ...(dates ? { range: "custom" as const, ...dates } : {}),
  };
}
