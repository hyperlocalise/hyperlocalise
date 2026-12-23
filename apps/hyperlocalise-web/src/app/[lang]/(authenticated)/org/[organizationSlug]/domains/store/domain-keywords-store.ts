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
import { makeAutoObservable, observableRef } from "mobx";

import {
  DEFAULT_KEYWORD_SORT,
  EMPTY_KEYWORD_FILTERS,
  filterKeywordIdeas,
  resolveActiveKeyword,
  type KeywordFilters,
  type KeywordSort,
} from "@/lib/domains/keyword-screen";
import type {
  DomainResearchCatalog,
  KeywordIdea,
  SerpResult,
} from "@/lib/domains/research-prototype";

/** Ideas for a query, shown instead of the domain's saved keywords. */
export type KeywordExpansion = {
  seedKeyword: string;
  capturedAt?: string;
  ideas: KeywordIdea[];
};

/** Live search results for one keyword; `results` is null until they arrive. */
type KeywordSerp = { keywordId: string; results: SerpResult[] | null; loading: boolean };

/** The keyword screen of one domain in one locale. */
export class DomainKeywordsStore {
  query = "";
  search = "";
  filters: KeywordFilters = { ...EMPTY_KEYWORD_FILTERS };
  showFilters = false;
  sort: KeywordSort = { ...DEFAULT_KEYWORD_SORT };
  selected: string[] = [];
  activeId: string | null;
  expansion: KeywordExpansion | null = null;
  isExpanding = false;
  isSaving = false;
  private serp: KeywordSerp | null = null;
  private readonly initialActiveId: string | null;

  constructor({ activeId = null }: { activeId?: string | null } = {}) {
    this.activeId = activeId;
    this.initialActiveId = activeId;
    makeAutoObservable<this, "serp" | "initialActiveId">(
      this,
      { expansion: observableRef, serp: observableRef, initialActiveId: false },
      { autoBind: true },
    );
  }

  get activeFilterCount() {
    return Object.entries(this.filters).filter(
      ([key, value]) => value !== "" && !(key === "intent" && value === "all"),
    ).length;
  }

  sourceKeywords(catalog: DomainResearchCatalog) {
    return this.expansion?.ideas ?? catalog.keywords;
  }

  rows(catalog: DomainResearchCatalog, live: boolean) {
    return filterKeywordIdeas(
      this.sourceKeywords(catalog),
      live ? "" : this.search,
      this.filters,
      this.sort,
    );
  }

  active(catalog: DomainResearchCatalog, live: boolean) {
    return resolveActiveKeyword(this.rows(catalog, live), this.activeId);
  }

  selectedRows(catalog: DomainResearchCatalog, live: boolean) {
    const selected = new Set(this.selected);
    return this.rows(catalog, live).filter((row) => selected.has(row.id));
  }

  allSelected(catalog: DomainResearchCatalog, live: boolean) {
    const rows = this.rows(catalog, live);
    return rows.length > 0 && this.selectedRows(catalog, live).length === rows.length;
  }

  serpResults(catalog: DomainResearchCatalog, live: boolean) {
    const active = this.active(catalog, live);
    if (live && this.serp?.results && this.serp.keywordId === active?.id) {
      return this.serp.results;
    }
    return active ? (catalog.serpByKeywordId[active.id] ?? []) : [];
  }

  get isLoadingSerp() {
    return this.serp?.loading ?? false;
  }

  setQuery(query: string) {
    this.query = query;
  }

  toggleFilters() {
    this.showFilters = !this.showFilters;
  }

  patchFilter<K extends keyof KeywordFilters>(name: K, value: KeywordFilters[K]) {
    this.filters = { ...this.filters, [name]: value };
  }

  clearFilters() {
    this.filters = { ...EMPTY_KEYWORD_FILTERS };
  }

  toggleSort(field: KeywordSort["field"]) {
    this.sort = {
      field,
      direction: this.sort.field === field && this.sort.direction === "desc" ? "asc" : "desc",
    };
  }

  setSelectedIds(ids: string[]) {
    this.selected = ids;
  }

  toggleSelected(id: string, selected: boolean) {
    if (selected) {
      if (!this.selected.includes(id)) {
        this.selected = [...this.selected, id];
      }
      return;
    }
    this.selected = this.selected.filter((item) => item !== id);
  }

  clearSelection() {
    this.selected = [];
  }

  commitLocalSearch(catalog: DomainResearchCatalog) {
    const nextQuery = this.query.trim();
    this.search = nextQuery;
    this.selected = [];
    this.activeId =
      filterKeywordIdeas(this.sourceKeywords(catalog), nextQuery, this.filters, this.sort)[0]?.id ??
      null;
  }

  startExpanding() {
    this.isExpanding = true;
  }

  /** Without an expansion the request failed or was dropped, and the list stays as it is. */
  finishExpanding(expansion?: KeywordExpansion) {
    this.isExpanding = false;
    if (expansion) {
      this.expansion = expansion;
      this.search = "";
      this.selected = [];
      this.activeId = expansion.ideas[0]?.id ?? null;
    }
  }

  startSaving() {
    this.isSaving = true;
  }

  finishSaving() {
    this.isSaving = false;
  }

  /** The saved keywords are the domain's own now, so the ideas make way for the catalog. */
  showSavedKeywords() {
    this.selected = [];
    this.expansion = null;
  }

  /** Shows a keyword with the search results the catalog has for it. */
  showKeyword(keywordId: string) {
    this.activeId = keywordId;
    this.serp = null;
  }

  startLoadingSerp(keywordId: string) {
    this.activeId = keywordId;
    this.serp = { keywordId, results: null, loading: true };
  }

  finishLoadingSerp(keywordId: string, results: SerpResult[] | null) {
    if (this.serp?.keywordId === keywordId) {
      this.serp = { keywordId, results, loading: false };
    }
  }

  reset() {
    this.query = "";
    this.search = "";
    this.filters = { ...EMPTY_KEYWORD_FILTERS };
    this.showFilters = false;
    this.sort = { ...DEFAULT_KEYWORD_SORT };
    this.selected = [];
    this.activeId = this.initialActiveId;
    this.expansion = null;
    this.isExpanding = false;
    this.isSaving = false;
    this.serp = null;
  }
}
