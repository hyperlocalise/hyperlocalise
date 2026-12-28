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
import type { OrganizationIssuesListQuery } from "@/lib/go-svc/go-svc-client.types";
import {
  DEFAULT_ISSUE_LIST_STATE as DEFAULT_STATE,
  defaultSortDirForField,
  getActiveIssueFilterChips,
  ISSUE_ASSIGNEE_FILTERS,
  ISSUE_LIST_SORT_DIRECTIONS,
  ISSUE_LIST_SORT_FIELDS,
  ISSUE_LIST_VIEWS,
  ISSUE_PRIORITIES,
  ISSUE_STATUS_FILTERS,
  ISSUE_TYPE_FILTERS,
  type IssueListState,
} from "@/packages/queries/tracking-queries/issue-list-state";
import {
  savedViewSearchParams,
  type SavedViewFormat,
} from "@/packages/workspace/saving-views/saved-view";
import {
  translationQaScanCheckTypes,
  type TranslationQaCheckType,
} from "@/packages/qa/setting-checks/qa-check";

/** The state of a list as its address keeps it, with a kind of check that only a link can set. */
export type IssueListUrlState = IssueListState & { qaCheckType?: TranslationQaCheckType };

function readAllowedValue<T extends string>(
  searchParams: URLSearchParams,
  key: string,
  allowed: readonly T[],
): T | undefined {
  const value = searchParams.get(key);
  if (value && (allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  return undefined;
}

export function parseIssueListSearchParams(
  searchParams: URLSearchParams,
  options?: { includeProject?: boolean },
): IssueListUrlState {
  const view = readAllowedValue(searchParams, "view", ISSUE_LIST_VIEWS) ?? DEFAULT_STATE.view;
  const sort = readAllowedValue(searchParams, "sort", ISSUE_LIST_SORT_FIELDS) ?? DEFAULT_STATE.sort;
  const sortDir =
    readAllowedValue(searchParams, "sortDir", ISSUE_LIST_SORT_DIRECTIONS) ??
    defaultSortDirForField(sort);
  const status = readAllowedValue(searchParams, "status", ISSUE_STATUS_FILTERS);
  const issueType = readAllowedValue(searchParams, "issueType", ISSUE_TYPE_FILTERS);
  const priority = readAllowedValue(searchParams, "priority", ISSUE_PRIORITIES);
  const assignee = readAllowedValue(searchParams, "assignee", ISSUE_ASSIGNEE_FILTERS);
  const locale = searchParams.get("locale")?.trim() || undefined;
  const qaCheckType = readAllowedValue(searchParams, "qaCheckType", translationQaScanCheckTypes);
  const search = searchParams.get("search")?.trim() ?? "";
  const projectId = options?.includeProject
    ? searchParams.get("projectId")?.trim() || undefined
    : undefined;

  return {
    view,
    status,
    issueType,
    priority,
    locale,
    qaCheckType,
    assignee,
    projectId,
    search,
    sort,
    sortDir,
  };
}

export function buildIssueListSearchParams(
  state: IssueListUrlState,
  options?: { includeProject?: boolean },
): URLSearchParams {
  const params = new URLSearchParams();
  if (state.view !== DEFAULT_STATE.view) {
    params.set("view", state.view);
  }
  if (state.status) {
    params.set("status", state.status);
  }
  if (state.issueType) {
    params.set("issueType", state.issueType);
  }
  if (state.priority) {
    params.set("priority", state.priority);
  }
  if (state.locale) {
    params.set("locale", state.locale);
  }
  if (state.qaCheckType) {
    params.set("qaCheckType", state.qaCheckType);
  }
  if (state.assignee) {
    params.set("assignee", state.assignee);
  }
  if (options?.includeProject && state.projectId) {
    params.set("projectId", state.projectId);
  }
  if (state.search.trim()) {
    params.set("search", state.search.trim());
  }
  if (state.sort !== DEFAULT_STATE.sort) {
    params.set("sort", state.sort);
  }
  if (state.sortDir !== DEFAULT_STATE.sortDir) {
    params.set("sortDir", state.sortDir);
  }
  return params;
}

export function buildIssueListHref(
  pathname: string,
  state: IssueListUrlState,
  options?: { includeProject?: boolean },
) {
  const params = buildIssueListSearchParams(state, options);
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/**
 * How a view of the queries is saved: as the fields of the list's address. The workspace's list and
 * each project's list share their views, except that a view of one project only shows in the
 * workspace's list.
 */
export function issueListViewFormat(options?: {
  includeProject?: boolean;
}): SavedViewFormat<IssueListUrlState> {
  return {
    write: (state) => Object.fromEntries(buildIssueListSearchParams(state, options)),
    read: (saved) =>
      saved.projectId && !options?.includeProject
        ? null
        : parseIssueListSearchParams(savedViewSearchParams(saved), options),
    // Only a built-in view, such as Mine, is there already.
    isWorthSaving: (written) => Object.keys(written).some((key) => key !== "view"),
  };
}

/** Whether the list shows less than all open queries, so an empty list says nothing about them. */
export function isIssueListFiltered(state: IssueListUrlState): boolean {
  return (
    state.view !== DEFAULT_STATE.view ||
    Boolean(state.qaCheckType) ||
    getActiveIssueFilterChips(state, { includeProject: true }).length > 0
  );
}

export function issueListStateToApiQuery(
  state: IssueListUrlState,
  options?: { includeProject?: boolean; limit?: number; offset?: number },
): OrganizationIssuesListQuery {
  const query: OrganizationIssuesListQuery = {
    view: state.view,
    sort: state.sort,
    sortDir: state.sortDir,
    limit: options?.limit ?? 50,
    offset: options?.offset ?? 0,
  };
  if (state.status) {
    query.status = state.status;
  }
  if (state.issueType) {
    query.issueType = state.issueType;
  }
  if (state.priority) {
    query.priority = state.priority;
  }
  if (state.locale) {
    query.locale = state.locale;
  }
  if (state.qaCheckType) {
    query.qaCheckType = state.qaCheckType;
  }
  if (state.assignee) {
    query.assignee = state.assignee;
  }
  if (options?.includeProject && state.projectId) {
    query.projectId = state.projectId;
  }
  if (state.search.trim()) {
    query.search = state.search.trim();
  }
  return query;
}
