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
  savedViewSearchParams,
  type SavedViewFormat,
} from "@/packages/workspace/saving-views/saved-view";

import type { FieldFilter } from "@/packages/custom-fields/listing-by-fields/field-list";
import {
  isFieldId,
  readFieldSort,
  writeFieldSort,
  type FieldSort,
} from "@/packages/custom-fields/listing-by-fields/field-table-view";
import {
  ASSIGNED_TO_AGENT,
  ASSIGNED_TO_ME,
  ASSIGNED_TO_NO_ONE,
  duePeriodOf,
  hasJobPlanFilter,
  isDueWord,
  isJobProgress,
  withDuePeriod,
  type JobPlanFilter,
} from "@/packages/jobs/tracking-jobs/job-plan-filter";
import { isJobSortColumn } from "@/packages/jobs/tracking-jobs/job-sort";
import { JOB_STATUS_FILTERS, type JobStatusFilter } from "@/packages/jobs/tracking-jobs/job-status";
import type { MyJobsTab } from "@/packages/jobs/tracking-jobs/my-jobs-sections";

const JOBS_LIST_STATUS_FILTERS: readonly JobStatusFilter[] = ["all", ...JOB_STATUS_FILTERS];

const MY_JOBS_TABS: readonly MyJobsTab[] = ["assigned", "created"];

export const JOBS_SOURCES = ["native", "tms"] as const;

export type JobsSource = (typeof JOBS_SOURCES)[number];

/** Not `tab`, which project pages already use for their own sections. */
const MY_JOBS_TAB_PARAM = "list";
const AVAILABLE_PARAM = "available";
/** Workspace list only: Native or TMS jobs. Unset means Native. */
const SOURCE_PARAM = "source";
/** Each `<field ID>:<value>`, with commas between them. Neither holds a comma. */
const FIELDS_PARAM = "fields";
/** A column of the list, or for the table a custom field, with a minus for descending. */
const SORT_PARAM = "sort";
/** The table only: the custom field its rows are grouped by. */
const GROUP_PARAM = "group";
/** These four hold several values with commas between them. */
const LANGUAGE_PARAM = "language";
const ASSIGNEE_PARAM = "assignee";
const DUE_PARAM = "due";
const PROGRESS_PARAM = "progress";

export type JobsListUrlState = {
  search: string;
  status: JobStatusFilter;
  /** My Jobs only: the open tab. Unset means the page picks one. */
  tab?: MyJobsTab;
  /** Only tasks nobody has yet that the reader may claim (`task-audience.ts`). */
  availableOnly?: boolean;
  /** Workspace list only: the open Native or TMS tab. Unset means Native. */
  source?: JobsSource;
  /** Only jobs with these values of the workspace's own fields. */
  fieldFilters?: readonly FieldFilter[];
  /** By a column of the list (`JobSortColumn`), or by a field, which only the table shows. */
  fieldSort?: FieldSort;
  groupFieldId?: string;
  /** Only jobs in these languages, that these people have, due then, and this far. */
  plan?: JobPlanFilter;
};

const DEFAULT_STATE: JobsListUrlState = {
  search: "",
  status: "all",
};

function isJobStatusFilter(value: string | null): value is JobStatusFilter {
  return value != null && (JOBS_LIST_STATUS_FILTERS as readonly string[]).includes(value);
}

function isMyJobsTab(value: string | null): value is MyJobsTab {
  return value != null && (MY_JOBS_TABS as readonly string[]).includes(value);
}

function isJobsSource(value: string | null): value is JobsSource {
  return value != null && (JOBS_SOURCES as readonly string[]).includes(value);
}

function parseFieldFilters(text: string | null): FieldFilter[] {
  return (text ?? "").split(",").flatMap((entry) => {
    const [fieldId, value, more] = entry.split(":");
    return isFieldId(fieldId) && value && more === undefined ? [{ fieldId, value }] : [];
  });
}

const ASSIGNEE_WORDS: readonly string[] = [ASSIGNED_TO_ME, ASSIGNED_TO_NO_ONE, ASSIGNED_TO_AGENT];
const USER_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const LANGUAGE = /^[\w-]{1,35}$/;

/** Leaves out what the service would refuse, so a mistyped link still shows a list. */
function parsePlan(searchParams: URLSearchParams): JobPlanFilter {
  const values = (param: string) => [...new Set((searchParams.get(param) ?? "").split(","))];
  const due = values(DUE_PARAM);
  return {
    locales: values(LANGUAGE_PARAM).filter((value) => LANGUAGE.test(value)),
    assignees: values(ASSIGNEE_PARAM).filter(
      (value) => ASSIGNEE_WORDS.includes(value) || USER_ID.test(value),
    ),
    due: withDuePeriod(due.filter(isDueWord), duePeriodOf(due)),
    progress: values(PROGRESS_PARAM).filter(isJobProgress),
  };
}

export function parseJobsListSearchParams(searchParams: URLSearchParams): JobsListUrlState {
  const status = searchParams.get("status");
  const tab = searchParams.get(MY_JOBS_TAB_PARAM);
  const source = searchParams.get(SOURCE_PARAM);
  const fieldFilters = parseFieldFilters(searchParams.get(FIELDS_PARAM));
  const fieldSort = readFieldSort(searchParams.get(SORT_PARAM), isJobSortColumn);
  const groupFieldId = searchParams.get(GROUP_PARAM);
  const plan = parsePlan(searchParams);
  return {
    search: searchParams.get("search")?.trim() ?? "",
    status: isJobStatusFilter(status) ? status : "all",
    ...(isMyJobsTab(tab) ? { tab } : {}),
    ...(searchParams.get(AVAILABLE_PARAM) === "1" ? { availableOnly: true } : {}),
    ...(isJobsSource(source) && source !== "native" ? { source } : {}),
    ...(fieldFilters.length > 0 ? { fieldFilters } : {}),
    ...(fieldSort ? { fieldSort } : {}),
    ...(isFieldId(groupFieldId) ? { groupFieldId } : {}),
    ...(hasJobPlanFilter(plan) ? { plan } : {}),
  };
}

export function buildJobsListSearchParams(
  state: JobsListUrlState,
  current?: URLSearchParams,
): URLSearchParams {
  const params = new URLSearchParams(current?.toString());
  const search = state.search.trim();
  if (search) {
    params.set("search", search);
  } else {
    params.delete("search");
  }
  if (state.status !== "all") {
    params.set("status", state.status);
  } else {
    params.delete("status");
  }
  if (state.tab) {
    params.set(MY_JOBS_TAB_PARAM, state.tab);
  } else {
    params.delete(MY_JOBS_TAB_PARAM);
  }
  if (state.availableOnly) {
    params.set(AVAILABLE_PARAM, "1");
  } else {
    params.delete(AVAILABLE_PARAM);
  }
  if (state.source && state.source !== "native") {
    params.set(SOURCE_PARAM, state.source);
  } else {
    params.delete(SOURCE_PARAM);
  }
  if (state.fieldFilters?.length) {
    params.set(
      FIELDS_PARAM,
      state.fieldFilters.map(({ fieldId, value }) => `${fieldId}:${value}`).join(","),
    );
  } else {
    params.delete(FIELDS_PARAM);
  }
  if (state.fieldSort) {
    params.set(SORT_PARAM, writeFieldSort(state.fieldSort));
  } else {
    params.delete(SORT_PARAM);
  }
  if (state.groupFieldId) {
    params.set(GROUP_PARAM, state.groupFieldId);
  } else {
    params.delete(GROUP_PARAM);
  }
  for (const [param, values] of [
    [LANGUAGE_PARAM, state.plan?.locales],
    [ASSIGNEE_PARAM, state.plan?.assignees],
    [DUE_PARAM, state.plan?.due],
    [PROGRESS_PARAM, state.plan?.progress],
  ] as const) {
    if (values?.length) params.set(param, values.join(","));
    else params.delete(param);
  }
  return params;
}

export function buildJobsListHref(
  pathname: string,
  state: JobsListUrlState,
  current?: URLSearchParams,
) {
  const query = buildJobsListSearchParams(state, current).toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function clearJobsListFilters(state: JobsListUrlState): JobsListUrlState {
  return {
    ...state,
    search: "",
    status: "all",
    availableOnly: false,
    fieldFilters: undefined,
    plan: undefined,
  };
}

export function defaultJobsListUrlState(): JobsListUrlState {
  return { ...DEFAULT_STATE };
}

/** The lists that show jobs. My jobs has tabs of its own, so it keeps its own views. */
export type JobsListKind = "workspace" | "project" | "personal";

/** The list a job view is saved under. The workspace and its projects share theirs. */
export function jobsSavedViewList(kind: JobsListKind) {
  return kind === "personal" ? "my-jobs" : "jobs";
}

/** How a view of the jobs is saved: as the fields of the list's address that this list uses. */
export function jobsListViewFormat(kind: JobsListKind): SavedViewFormat<JobsListUrlState> {
  return {
    write: ({ search, status, availableOnly, source, tab, plan, ...fields }) =>
      Object.fromEntries(
        buildJobsListSearchParams({
          search,
          status,
          ...(kind === "personal"
            ? // Assigned to me is the usual tab.
              {
                tab: tab === "created" ? tab : undefined,
                plan: plan && { ...plan, assignees: [] },
              }
            : { availableOnly, plan, ...fields }),
          ...(kind === "workspace" ? { source } : {}),
        }),
      ),
    read: (saved) => {
      // A project has no Native and TMS tabs, so a view of the TMS jobs only shows in the workspace.
      if (kind === "project" && saved[SOURCE_PARAM] === "tms") return null;
      const state = parseJobsListSearchParams(savedViewSearchParams(saved));
      return kind === "personal" ? { ...state, tab: state.tab ?? "assigned" } : state;
    },
    // An open tab alone is one click away already.
    isWorthSaving: (written) =>
      Object.keys(written).some((key) => key !== SOURCE_PARAM && key !== MY_JOBS_TAB_PARAM),
  };
}
