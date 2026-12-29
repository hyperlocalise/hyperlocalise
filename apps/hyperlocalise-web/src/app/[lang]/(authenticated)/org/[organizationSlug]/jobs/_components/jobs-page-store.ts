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
import { makeAutoObservable } from "mobx";

import {
  toggleFieldFilter,
  type FieldFilter,
} from "@/packages/custom-fields/listing-by-fields/field-list";
import type { FieldTableView } from "@/packages/custom-fields/listing-by-fields/field-table-view";
import {
  hasJobPlanFilter,
  NO_JOB_PLAN_FILTER,
  type JobPlanFilter,
} from "@/packages/jobs/tracking-jobs/job-plan-filter";
import type { TableSort } from "@/components/ui/table-column-layout";
import { isJobSortColumn } from "@/packages/jobs/tracking-jobs/job-sort";
import type { JobStatusFilter } from "@/packages/jobs/tracking-jobs/job-status";
import type { MyJobsTab } from "@/packages/jobs/tracking-jobs/my-jobs-sections";
import {
  clearJobsListFilters,
  parseJobsListSearchParams,
  type JobsListUrlState,
  type JobsSource,
} from "./jobs-list-url-state";
import { readJobsViewMode, writeJobsViewMode, type JobsViewMode } from "./jobs-view-helpers";

const NO_FIELD_FILTERS: readonly FieldFilter[] = [];

export class JobsPageStore {
  readonly isProject: boolean;
  state: JobsListUrlState;
  searchDraft: string;
  viewMode: JobsViewMode;
  viewModeRestored = false;
  createJobOpen = false;
  /** Jobs ticked in the list for a bulk action, in the order they were ticked. */
  selectedJobIds: string[] = [];

  constructor(projectId: string | undefined, searchParams: URLSearchParams) {
    this.isProject = Boolean(projectId);
    this.state = parseJobsListSearchParams(searchParams);
    this.searchDraft = this.state.search;
    this.viewMode = this.isProject ? "kanban" : "row";
    makeAutoObservable(this, {}, { autoBind: true });
  }

  get statusFilter() {
    return this.state.status;
  }

  get myJobsTab() {
    return this.state.tab;
  }

  get isBoardView() {
    return this.isProject && this.viewMode === "kanban";
  }

  get showStatusFilter() {
    return !this.isBoardView || this.statusFilter !== "all";
  }

  restoreViewMode() {
    this.viewMode = readJobsViewMode(this.isProject);
    this.viewModeRestored = true;
    if (this.isBoardView) this.setStatusFilter("all");
  }

  selectViewMode(mode: JobsViewMode) {
    if (!this.isProject && mode === "kanban") return;
    this.viewMode = mode;
    if (mode === "kanban") this.setStatusFilter("all");
    writeJobsViewMode(mode, this.isProject);
  }

  applyUrl(searchParams: URLSearchParams) {
    const next = parseJobsListSearchParams(searchParams);
    // The URL catching up with a committed search must not undo what was typed since.
    if (next.search !== this.state.search) this.searchDraft = next.search;
    this.state = next;
    if (this.viewModeRestored && this.isBoardView) this.setStatusFilter("all");
  }

  setStatusFilter(status: JobStatusFilter) {
    this.state = { ...this.state, status };
  }

  get availableOnly() {
    return this.state.availableOnly === true;
  }

  setAvailableOnly(availableOnly: boolean) {
    this.state = { ...this.state, availableOnly };
  }

  /** The languages, people, due dates and progress the list is narrowed to. */
  get plan(): JobPlanFilter {
    return this.state.plan ?? NO_JOB_PLAN_FILTER;
  }

  setPlan(plan: JobPlanFilter) {
    this.state = { ...this.state, plan: hasJobPlanFilter(plan) ? plan : undefined };
  }

  get fieldFilters(): readonly FieldFilter[] {
    return this.state.fieldFilters ?? NO_FIELD_FILTERS;
  }

  toggleFieldFilter(fieldId: string, value: string) {
    this.state = {
      ...this.state,
      fieldFilters: toggleFieldFilter(this.fieldFilters, fieldId, value),
    };
  }

  clearFieldFilter(fieldId: string) {
    this.state = {
      ...this.state,
      fieldFilters: this.fieldFilters.filter((filter) => filter.fieldId !== fieldId),
    };
  }

  /** What the table is sorted and grouped by. */
  get tableView(): Pick<FieldTableView, "sort" | "groupFieldId"> {
    return { sort: this.state.fieldSort ?? null, groupFieldId: this.state.groupFieldId ?? null };
  }

  setTableView(change: Partial<Pick<FieldTableView, "sort" | "groupFieldId">>) {
    const { sort, groupFieldId } = { ...this.tableView, ...change };
    this.state = {
      ...this.state,
      fieldSort: sort ?? undefined,
      groupFieldId: groupFieldId ?? undefined,
    };
  }

  /** What the list is sorted by. A field is only a column of the table. */
  get listSort(): TableSort | null {
    const { fieldSort } = this.state;
    if (!isJobSortColumn(fieldSort?.fieldId)) return null;
    return { columnId: fieldSort.fieldId, descending: fieldSort.descending };
  }

  setListSort(sort: TableSort | null) {
    this.setTableView({ sort: sort && { fieldId: sort.columnId, descending: sort.descending } });
  }

  get jobSource(): JobsSource {
    return this.state.source ?? "native";
  }

  setJobSource(source: JobsSource) {
    this.state = { ...this.state, source };
  }

  setMyJobsTab(tab: MyJobsTab) {
    this.state = { ...this.state, tab };
  }

  setSearchDraft(search: string) {
    this.searchDraft = search;
  }

  commitSearchDraft() {
    if (this.state.search !== this.searchDraft) {
      this.state = { ...this.state, search: this.searchDraft };
    }
  }

  clearFilters({ keepSearch = false } = {}) {
    const { search } = this.state;
    this.state = { ...clearJobsListFilters(this.state), search: keepSearch ? search : "" };
    if (!keepSearch) this.searchDraft = "";
  }

  /** What the list shows, with a search that is still being typed. */
  get shownState(): JobsListUrlState {
    return { ...this.state, search: this.searchDraft.trim() };
  }

  /** Shows the filters of a saved view. */
  openView(state: JobsListUrlState) {
    // The board has a column for each status and an order of its own, so it takes neither.
    const { fieldSort } = state;
    const sortsByField = fieldSort !== undefined && !isJobSortColumn(fieldSort.fieldId);
    if (sortsByField || state.groupFieldId) this.selectViewMode("table");
    else if (this.isBoardView && (state.status !== "all" || fieldSort)) this.selectViewMode("row");
    this.state = state;
    this.searchDraft = state.search;
  }

  setCreateJobOpen(open: boolean) {
    this.createJobOpen = open;
  }

  get selectedCount() {
    return this.selectedJobIds.length;
  }

  isJobSelected(jobId: string) {
    return this.selectedJobIds.includes(jobId);
  }

  toggleJobSelected(jobId: string) {
    this.setJobsSelected([jobId], !this.isJobSelected(jobId));
  }

  /** Ticks or unticks several jobs at once, such as every job in a status group. */
  setJobsSelected(jobIds: readonly string[], selected: boolean) {
    if (selected) {
      const next = new Set(this.selectedJobIds);
      for (const jobId of jobIds) next.add(jobId);
      this.selectedJobIds = [...next];
      return;
    }
    const removed = new Set(jobIds);
    this.selectedJobIds = this.selectedJobIds.filter((jobId) => !removed.has(jobId));
  }

  /** Drops ticks on jobs no longer shown, after a filter change or a delete. */
  retainSelectedJobs(visibleJobIds: readonly string[]) {
    const visible = new Set(visibleJobIds);
    if (this.selectedJobIds.every((jobId) => visible.has(jobId))) return;
    this.selectedJobIds = this.selectedJobIds.filter((jobId) => visible.has(jobId));
  }

  clearSelectedJobs() {
    this.selectedJobIds = [];
  }
}
