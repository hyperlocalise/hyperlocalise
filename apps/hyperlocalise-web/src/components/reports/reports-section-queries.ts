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

import { reportDates, type ReportView } from "@/packages/reports/filtering-reports/report-dates";
import { defaultReportStep } from "@/packages/reports/filtering-reports/reports-url-state";
import type { ReportWeekStart } from "@/packages/reports/measuring-work/report-units";

/** What each section of the Reports page asks go-svc for, from the page's state. */

type Query = Record<string, string | undefined>;

/** A query without the parameters left unset. */
export function compact(query: Query): ReportQuery {
  return Object.fromEntries(
    Object.entries(query).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
}

export const optional = (value: string | null) => value ?? undefined;

/** What a section is filtered by: the page's state, in one workspace. */
export type SectionInput = ReportView & {
  organizationSlug: string;
  /** The day the person's weeks start on; Monday when left out. */
  weekStart?: ReportWeekStart;
};

function scope({ state, today, startedDay }: SectionInput) {
  return {
    ...reportDates(state, today, startedDay),
    projectId: optional(state.projectId),
    targetLocale: optional(state.targetLocale),
    jobId: optional(state.jobId),
  };
}

/** The step a section is asked for: the chosen one, or its tab's own. */
function stepOf({ state }: SectionInput) {
  return optional(state.step ?? defaultReportStep(state.tab));
}

export function activityQuery(input: SectionInput) {
  return compact({ ...scope(input), step: stepOf(input), weekStart: input.weekStart });
}

export function stepTimesQuery(input: SectionInput) {
  return compact(scope(input));
}

export function aiUsageQuery(input: SectionInput) {
  const { state } = input;
  const { from, to, projectId, jobId } = scope(input);
  const { automation, member, thread, ...filters } = state.aiFilters;
  return compact({
    from,
    to,
    projectId,
    jobId,
    automationId: automation,
    memberId: member,
    threadId: thread,
    ...filters,
    groupBy: state.aiGroup,
    thenBy: optional(state.aiThen),
    // The chart's measure is also what the largest groups are by.
    rankBy: state.aiMeasure,
    page: String(state.page),
    weekStart: input.weekStart,
  });
}

export function wordCountsQuery(input: SectionInput) {
  const { state } = input;
  return compact({
    ...scope(input),
    unit: state.unit,
    step: stepOf(input),
    mode: state.mode,
    groupBy: state.groupBy,
    page: String(state.page),
    weekStart: input.weekStart,
  });
}

export function wordSeriesQuery(input: SectionInput) {
  const { state } = input;
  return compact({
    ...scope(input),
    unit: state.unit,
    step: stepOf(input),
    mode: state.mode,
    split: state.split,
    per: optional(state.per),
    weekStart: input.weekStart,
  });
}

export function loggedTimeQuery(input: SectionInput) {
  return compact({ ...scope(input), page: String(input.state.page) });
}

export function contributorsQuery(input: SectionInput) {
  return compact({
    ...scope(input),
    unit: input.state.unit,
    step: stepOf(input),
    person: optional(input.state.person),
  });
}

export function costsQuery(input: SectionInput) {
  const { from, to, projectId, targetLocale } = scope(input);
  return compact({ from, to, projectId, targetLocale });
}

export function costEstimateQuery(input: SectionInput) {
  const { state } = input;
  return compact({
    projectId: optional(state.projectId),
    targetLocale: optional(state.targetLocale),
    jobIds: state.jobIds.join(","),
    unit: state.unit,
    rateCard: optional(state.rateCard),
  });
}

export function budgetsQuery(projectId: string | null) {
  return compact({ projectId: optional(projectId) });
}
