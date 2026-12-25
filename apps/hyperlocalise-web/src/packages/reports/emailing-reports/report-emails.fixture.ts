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
import type { ReportEmail } from "./report-email";

/** The reports the person gets by email: costs, and one project's words, last not sent. */
export const reportsEmails: ReportEmail[] = [
  {
    id: "email_costs",
    report: "costs",
    view: "",
    frequency: "monthly",
    weekday: null,
    timeZone: "Europe/Berlin",
    nextRunAt: "2026-11-01T06:00:00Z",
    lastError: null,
  },
  {
    id: "email_words",
    report: "words",
    view: "project=project_web&language=de-DE",
    frequency: "weekly",
    weekday: 5,
    timeZone: "Europe/Berlin",
    nextRunAt: "2026-10-23T05:00:00Z",
    lastError: "report_unavailable",
  },
];
