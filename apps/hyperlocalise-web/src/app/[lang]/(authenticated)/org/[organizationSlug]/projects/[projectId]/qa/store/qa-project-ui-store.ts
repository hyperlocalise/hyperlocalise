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
  applyQaFindingFocus,
  DEFAULT_QA_STATUS_FILTER,
  emptyQaFindingFilters,
  hasQaFindingFilters,
  QA_FILTER_ALL,
  type QaFindingFilterState,
  type QaFindingFocus,
} from "@/packages/qa/reviewing-findings/qa-filters-store";
import { QaSearchStore } from "@/packages/qa/reviewing-findings/qa-search-store";
import { QaSettingsStore } from "@/packages/qa/setting-checks/qa-settings-store";

export class QaProjectUiStore {
  readonly organizationSlug: string;
  readonly projectId: string;
  readonly search = new QaSearchStore();
  readonly settings = new QaSettingsStore();
  locale = QA_FILTER_ALL;
  checkType = QA_FILTER_ALL;
  severity = QA_FILTER_ALL;
  status = DEFAULT_QA_STATUS_FILTER;
  selectedRunId: string | null = null;

  constructor(organizationSlug: string, projectId: string) {
    this.organizationSlug = organizationSlug;
    this.projectId = projectId;
    makeAutoObservable(this, {}, { autoBind: true });
  }

  get isFiltered() {
    return this.hasFilters || this.search.text !== "";
  }

  /** Whether anything other than the search narrows the findings. */
  get hasFilters() {
    return hasQaFindingFilters(this);
  }

  setFilter(key: keyof QaFindingFilterState, value: string) {
    this[key] = value;
  }

  restoreFilters({ search, ...filters }: QaFindingFilterState & { search: string }) {
    Object.assign(this, filters);
    this.search.setDraft(search);
    this.search.commit();
  }

  setLocale(locale: string) {
    this.locale = locale;
  }

  setCheckType(checkType: string) {
    this.checkType = checkType;
  }

  setSeverity(severity: string) {
    this.severity = severity;
  }

  setStatus(status: string) {
    this.status = status;
  }

  showFindingsFor(filter: QaFindingFocus) {
    applyQaFindingFocus(this, filter);
  }

  clearFindingFilters({ keepSearch = false } = {}) {
    const empty = emptyQaFindingFilters();
    this.locale = empty.locale;
    this.checkType = empty.checkType;
    this.severity = empty.severity;
    this.status = empty.status;
    if (!keepSearch) this.search.clear();
  }

  selectLatestRun() {
    this.selectedRunId = null;
  }

  /** Keeps filters so the same slice can be compared across scans. */
  selectRun(runId: string, latestRunId?: string) {
    this.selectedRunId = runId === latestRunId ? null : runId;
  }

  resetAfterScanStart() {
    this.selectedRunId = null;
  }
}
