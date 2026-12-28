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
export const ISSUE_LIST_VIEWS = ["my_work", "qa_triage", "source_context", "all_open"] as const;
export const ISSUE_LIST_SORT_FIELDS = ["updated_at", "created_at", "priority", "status"] as const;
export const ISSUE_LIST_SORT_DIRECTIONS = ["asc", "desc"] as const;
export const ISSUE_PRIORITIES = ["P0", "P1", "P2"] as const;

export type IssueListView = (typeof ISSUE_LIST_VIEWS)[number];
export type IssueListSortField = (typeof ISSUE_LIST_SORT_FIELDS)[number];
export type IssueListSortDirection = (typeof ISSUE_LIST_SORT_DIRECTIONS)[number];
export type IssuePriority = (typeof ISSUE_PRIORITIES)[number];

export const ISSUE_STATUS_FILTERS = ["open", "in_progress", "resolved", "wont_fix"] as const;

export const ISSUE_TYPE_FILTERS = [
  "general_question",
  "translation_mistake",
  "context_request",
  "source_mistake",
  "glossary_violation",
  "qa_failure",
] as const;

export const ISSUE_ASSIGNEE_FILTERS = ["me", "unassigned"] as const;

export type IssueStatusFilter = (typeof ISSUE_STATUS_FILTERS)[number];
export type IssueTypeFilter = (typeof ISSUE_TYPE_FILTERS)[number];
export type IssueAssigneeFilter = (typeof ISSUE_ASSIGNEE_FILTERS)[number];

/** Which queries a list shows, and in which order. */
export type IssueListState = {
  view: IssueListView;
  status?: IssueStatusFilter;
  issueType?: IssueTypeFilter;
  priority?: IssuePriority;
  locale?: string;
  assignee?: IssueAssigneeFilter;
  projectId?: string;
  search: string;
  sort: IssueListSortField;
  sortDir: IssueListSortDirection;
};

/** All open queries, before anyone narrows or sorts them. */
export const DEFAULT_ISSUE_LIST_STATE: IssueListState = {
  view: "all_open",
  search: "",
  sort: "status",
  sortDir: "asc",
};

/** The sort of a list nobody changed. */
export const DEFAULT_ISSUE_LIST_SORT = {
  sort: DEFAULT_ISSUE_LIST_STATE.sort,
  sortDir: DEFAULT_ISSUE_LIST_STATE.sortDir,
};

export function clearIssueListFilters(state: IssueListState): IssueListState {
  return {
    view: state.view,
    search: "",
    sort: state.sort,
    sortDir: state.sortDir,
  };
}

export type IssueFilterChip =
  | { key: "status"; value: IssueStatusFilter }
  | { key: "issueType"; value: IssueTypeFilter }
  | { key: "priority"; value: IssuePriority }
  | { key: "locale"; value: string }
  | { key: "assignee"; value: IssueAssigneeFilter }
  | { key: "projectId"; value: string; projectName: string }
  | { key: "search"; value: string };

export function getActiveIssueFilterChips(
  state: IssueListState,
  options?: {
    includeProject?: boolean;
    projectNameById?: Record<string, string>;
  },
): IssueFilterChip[] {
  const chips: IssueFilterChip[] = [];
  if (state.status) {
    chips.push({ key: "status", value: state.status });
  }
  if (state.issueType) {
    chips.push({ key: "issueType", value: state.issueType });
  }
  if (state.priority) {
    chips.push({ key: "priority", value: state.priority });
  }
  if (state.locale) {
    chips.push({ key: "locale", value: state.locale });
  }
  if (state.assignee) {
    chips.push({ key: "assignee", value: state.assignee });
  }
  if (options?.includeProject && state.projectId) {
    const projectName = options.projectNameById?.[state.projectId] ?? state.projectId;
    chips.push({ key: "projectId", value: state.projectId, projectName });
  }
  if (state.search.trim()) {
    chips.push({ key: "search", value: state.search.trim() });
  }
  return chips;
}

export function defaultSortDirForField(sort: IssueListSortField): IssueListSortDirection {
  return sort === "priority" || sort === "status" ? "asc" : "desc";
}
