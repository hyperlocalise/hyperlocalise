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
import type { ReportQuery } from "@/lib/go-svc/go-svc-reports-api";
import type { ReportEmailReport } from "@/packages/reports/emailing-reports/report-email-view";
import type { ReportsUrlState } from "@/packages/reports/filtering-reports/reports-url-state";
import type { ReportWeekStart } from "@/packages/reports/measuring-work/report-units";

import {
  activityQuery,
  aiUsageQuery,
  budgetsQuery,
  contributorsQuery,
  costsQuery,
  loggedTimeQuery,
  wordCountsQuery,
} from "./reports-section-queries";

/** What the report route is asked for: the same as the page asks for in the same state. */
export function reportEmailQuery(
  organizationSlug: string,
  report: ReportEmailReport,
  state: ReportsUrlState,
  today: string,
  weekStart?: ReportWeekStart,
): ReportQuery {
  const input = { organizationSlug, state, today, startedDay: null, weekStart };
  switch (report) {
    case "activity":
      return activityQuery(input);
    case "words":
      return wordCountsQuery(input);
    case "contributors":
      return contributorsQuery(input);
    case "time":
      return loggedTimeQuery(input);
    case "ai":
      return aiUsageQuery(input);
    case "costs":
      return costsQuery(input);
    case "budgets":
      return budgetsQuery(state.projectId);
  }
}
