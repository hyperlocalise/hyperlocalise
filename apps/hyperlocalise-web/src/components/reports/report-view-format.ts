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
  type SavedViewFormat,
  savedViewSearchParams,
} from "@/packages/workspace/saving-views/saved-view";

import { REPORT_EMAIL_KEYS } from "@/packages/reports/emailing-reports/report-email-view";
import {
  buildReportsSearchParams,
  DEFAULT_REPORTS_STATE,
  parseReportsSearchParams,
  type ReportsTab,
  type ReportsUrlState,
} from "@/packages/reports/filtering-reports/reports-url-state";

const DATES = ["range", "from", "to"] as const;

/** The state each report reads, without the page of its table. The rest stays out of its views. */
const VIEW_KEYS: Record<ReportsTab, readonly (keyof ReportsUrlState)[]> = {
  activity: [...REPORT_EMAIL_KEYS.activity, ...DATES],
  words: [...REPORT_EMAIL_KEYS.words, ...DATES, "split", "per"],
  contributors: [...REPORT_EMAIL_KEYS.contributors, ...DATES],
  time: [...REPORT_EMAIL_KEYS.time, ...DATES],
  ai: [...REPORT_EMAIL_KEYS.ai, ...DATES],
  costs: [...REPORT_EMAIL_KEYS.costs, ...DATES],
  estimate: ["projectId", "targetLocale", "jobIds", "unit", "rateCard"],
  budgets: REPORT_EMAIL_KEYS.budgets,
};

/** The report with what it reads, and everything else at its default. */
function viewState(state: ReportsUrlState): ReportsUrlState {
  const kept = Object.fromEntries(VIEW_KEYS[state.tab].map((key) => [key, state[key]]));
  return { ...DEFAULT_REPORTS_STATE, ...kept, tab: state.tab };
}

/** The project a view on this project's Reports page names: its own for tasks, or none. */
function namedProject(state: ReportsUrlState, projectId: string) {
  return state.jobId || state.jobIds.length > 0 ? projectId : null;
}

/**
 * A view opens one report with its filters. On a project's own Reports page a view leaves the
 * project out, so it opens in every project. Tasks belong to one project, so a view of tasks does
 * name it, and only shows there and in the workspace's Reports.
 */
export function reportViewFormat({
  tabs,
  fixedProjectId,
}: {
  /** The reports this person can see. */
  tabs: readonly ReportsTab[];
  /** Set on a project's own Reports page. */
  fixedProjectId?: string;
}): SavedViewFormat<ReportsUrlState> {
  return {
    write: (state) => {
      const view = viewState(state);
      if (fixedProjectId) view.projectId = namedProject(view, fixedProjectId);
      return Object.fromEntries(buildReportsSearchParams(view));
    },
    read: (saved) => {
      const view = viewState(parseReportsSearchParams(savedViewSearchParams(saved)));
      if (!tabs.includes(view.tab)) return null;
      if (!fixedProjectId) return view;
      if (view.projectId !== namedProject(view, fixedProjectId)) return null;
      return { ...view, projectId: null };
    },
    // The tabs already open a report without filters.
    isWorthSaving: (written) => Object.keys(written).some((key) => key !== "tab"),
  };
}
