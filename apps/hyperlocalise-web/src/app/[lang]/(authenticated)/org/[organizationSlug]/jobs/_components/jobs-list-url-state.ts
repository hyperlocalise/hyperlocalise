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

import { savedViewSearchParams, type SavedViewFormat } from "@/packages/saving-views/saved-view";

import { JOB_STATUS_FILTERS } from "../../_components/workspace-filter-params";

export const JOBS_LIST_STATUS_FILTERS = ["all", ...JOB_STATUS_FILTERS] as const;

export type JobsListStatusFilter = (typeof JOBS_LIST_STATUS_FILTERS)[number];

export const MY_JOBS_TABS = ["assigned", "created"] as const;

export type MyJobsTab = (typeof MY_JOBS_TABS)[number];

export const JOBS_SOURCES = ["native", "tms"] as const;

export type JobsSource = (typeof JOBS_SOURCES)[number];

/** Not `tab`, which project pages already use for their own sections. */
const MY_JOBS_TAB_PARAM = "list";
const AVAILABLE_PARAM = "available";
/** Workspace list only: Native or TMS jobs. Unset means Native. */
const SOURCE_PARAM = "source";

export type JobsListUrlState = {
  search: string;
  status: JobsListStatusFilter;
  /** My Jobs only: the open tab. Unset means the page picks one. */
  tab?: MyJobsTab;
  /** Only tasks nobody has yet that the reader may claim (`task-audience.ts`). */
  availableOnly?: boolean;
  /** Workspace list only: the open Native or TMS tab. Unset means Native. */
  source?: JobsSource;
};

const DEFAULT_STATE: JobsListUrlState = {
  search: "",
  status: "all",
};

function isJobsListStatusFilter(value: string | null): value is JobsListStatusFilter {
  return value != null && (JOBS_LIST_STATUS_FILTERS as readonly string[]).includes(value);
}

function isMyJobsTab(value: string | null): value is MyJobsTab {
  return value != null && (MY_JOBS_TABS as readonly string[]).includes(value);
}

function isJobsSource(value: string | null): value is JobsSource {
  return value != null && (JOBS_SOURCES as readonly string[]).includes(value);
}

export function parseJobsListSearchParams(searchParams: URLSearchParams): JobsListUrlState {
  const status = searchParams.get("status");
  const tab = searchParams.get(MY_JOBS_TAB_PARAM);
  const source = searchParams.get(SOURCE_PARAM);
  return {
    search: searchParams.get("search")?.trim() ?? "",
    status: isJobsListStatusFilter(status) ? status : "all",
    ...(isMyJobsTab(tab) ? { tab } : {}),
    ...(searchParams.get(AVAILABLE_PARAM) === "1" ? { availableOnly: true } : {}),
    ...(isJobsSource(source) && source !== "native" ? { source } : {}),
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
    write: ({ search, status, availableOnly, source, tab }) =>
      Object.fromEntries(
        buildJobsListSearchParams({
          search,
          status,
          ...(kind === "personal"
            ? // Assigned to me is the usual tab.
              { tab: tab === "created" ? tab : undefined }
            : { availableOnly }),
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
