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
export const REPORT_EMAIL_FREQUENCIES = ["daily", "weekly", "monthly"] as const;
export type ReportEmailFrequency = (typeof REPORT_EMAIL_FREQUENCIES)[number];

/** When a report comes by email; the weekday, 1 (Monday) to 7 (Sunday), is for weekly ones. */
export type ReportEmailSchedule = {
  report: string;
  /** The page's filters as a query string, without the dates. */
  view: string;
  frequency: ReportEmailFrequency;
  weekday: number | null;
  timeZone: string;
};

/** A report the person gets by email. */
export type ReportEmail = ReportEmailSchedule & {
  id: string;
  nextRunAt: string;
  /** Why the last one that was due was not sent, as a code. */
  lastError: string | null;
};
