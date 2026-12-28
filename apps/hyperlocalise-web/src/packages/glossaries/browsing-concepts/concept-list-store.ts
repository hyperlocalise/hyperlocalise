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

import type { TableSort } from "@/components/ui/table-column-layout";
import type {
  GlossaryGender,
  GlossaryPartOfSpeech,
  GlossaryTermStatus,
  GlossaryTermType,
  GlossaryTermUsageStatus,
} from "@/lib/glossary/glossary-term-properties";

import { DEFAULT_CONCEPT_SORT, languageColumnId } from "./concept-sort";

export type ConceptModifiedPreset = "" | "24h" | "7d" | "30d";
export type ConceptLinguisticStatus = "" | GlossaryTermStatus;
export type ConceptPartOfSpeech = "" | GlossaryPartOfSpeech;
export type ConceptTermType = "" | GlossaryTermType;
export type ConceptGender = "" | GlossaryGender;
export type ConceptUsageStatus = "" | GlossaryTermUsageStatus;

/** Target languages shown as table columns before someone picks their own. */
export const DEFAULT_VISIBLE_TARGET_LOCALES = 3;

export type ConceptFilters = {
  locale: string;
  modified: ConceptModifiedPreset;
  linguisticStatus: ConceptLinguisticStatus;
  partOfSpeech: ConceptPartOfSpeech;
  termType: ConceptTermType;
  gender: ConceptGender;
  author: string;
};

/** What the concept list shows, which a saved view holds. */
export type ConceptListState = {
  search: string;
  usageStatus: ConceptUsageStatus;
  filters: ConceptFilters;
  sort: TableSort;
};

export type ConceptFilterField = keyof ConceptFilters;

export const EMPTY_CONCEPT_FILTERS: ConceptFilters = {
  locale: "",
  modified: "",
  linguisticStatus: "",
  partOfSpeech: "",
  termType: "",
  gender: "",
  author: "",
};

const modifiedPresetHours = { "24h": 24, "7d": 24 * 7, "30d": 24 * 30 } as const;

export function modifiedFromIso(
  preset: ConceptModifiedPreset,
  now = Date.now(),
): string | undefined {
  if (!preset) return undefined;
  return new Date(now - modifiedPresetHours[preset] * 3_600_000).toISOString();
}

/** The glossary's concepts as someone looks at them: filters, sort, page and selection. */
export class ConceptListStore {
  sort: TableSort = DEFAULT_CONCEPT_SORT;
  search = "";
  filters: ConceptFilters = EMPTY_CONCEPT_FILTERS;
  usageStatus: ConceptUsageStatus = "";
  /** Target locales picked as table columns; null shows the first few. */
  pickedTargetLocales: string[] | null = null;
  selectedIds = new Set<string>();
  deleteDialogOpen = false;
  modifiedFrom: string | undefined = undefined;
  cursor: string | undefined = undefined;
  cursorStack: string[] = [];

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  /** How many fields of the Filter menu are on, which leaves out the search and term status. */
  get activeMenuFilterCount() {
    return Object.values(this.filters).filter(Boolean).length;
  }

  get activeFilterCount() {
    return (this.search.trim() ? 1 : 0) + (this.usageStatus ? 1 : 0) + this.activeMenuFilterCount;
  }

  /** The target locales to show as columns, in the glossary's language order. */
  visibleTargetLocales(targetLocales: string[]) {
    if (!this.pickedTargetLocales) return targetLocales.slice(0, DEFAULT_VISIBLE_TARGET_LOCALES);
    const picked = new Set(this.pickedTargetLocales);
    return targetLocales.filter((locale) => picked.has(locale));
  }

  toggleTargetLocale(locale: string, targetLocales: string[]) {
    const visible = this.visibleTargetLocales(targetLocales);
    this.pickedTargetLocales = visible.includes(locale)
      ? visible.filter((value) => value !== locale)
      : [...visible, locale];
    // Nothing would show why the concepts have that order.
    if (visible.includes(locale) && this.sort.columnId === languageColumnId(locale)) {
      this.setSort(null);
    }
  }

  setUsageStatus(status: ConceptUsageStatus) {
    this.resetCursor();
    this.usageStatus = status;
  }

  get selectedCount() {
    return this.selectedIds.size;
  }

  isSelected(conceptId: string) {
    return this.selectedIds.has(conceptId);
  }

  toggleSelected(conceptId: string) {
    const next = new Set(this.selectedIds);
    if (next.has(conceptId)) next.delete(conceptId);
    else next.add(conceptId);
    this.selectedIds = next;
  }

  /** Leaves the rest of the selection as it is. */
  setSelected(conceptIds: readonly string[], selected: boolean) {
    if (!selected) {
      this.deselect(conceptIds);
      return;
    }
    this.selectedIds = new Set([...this.selectedIds, ...conceptIds]);
  }

  /** Leaves the rest of the selection as it is. */
  deselect(conceptIds: readonly string[]) {
    const next = new Set(this.selectedIds);
    for (const conceptId of conceptIds) next.delete(conceptId);
    this.selectedIds = next;
  }

  /** Selects every concept on the page, or clears them when all are selected. */
  togglePageSelected(conceptIds: string[]) {
    const allSelected = conceptIds.length > 0 && conceptIds.every((id) => this.selectedIds.has(id));
    this.selectedIds = allSelected ? new Set() : new Set(conceptIds);
  }

  clearSelection() {
    this.selectedIds = new Set();
  }

  setDeleteDialogOpen(open: boolean) {
    this.deleteDialogOpen = open;
  }

  setSearch(search: string) {
    this.resetCursor();
    this.search = search;
  }

  /** Null goes back to the usual order. */
  setSort(sort: TableSort | null) {
    this.sort = sort ?? DEFAULT_CONCEPT_SORT;
    this.resetCursor();
  }

  /** Back to the first page. A selection only covers the page it was made on. */
  resetCursor() {
    this.cursorStack = [];
    this.cursor = undefined;
    this.clearSelection();
  }

  goToNextPage(nextCursor: string | null | undefined) {
    if (!nextCursor) return;
    this.cursorStack.push(this.cursor ?? "");
    this.cursor = nextCursor;
    this.clearSelection();
  }

  goToPreviousPage() {
    this.cursor = this.cursorStack.pop() || undefined;
    this.clearSelection();
  }

  /** Rows the page shows before the current one, for the "1–10 of N" footer. */
  get pageOffset() {
    return this.cursorStack.length;
  }

  /** Picks a value of a field; picking the one that is on takes it off. */
  toggleFilter(field: ConceptFilterField, value: string) {
    this.setFilter(field, this.filters[field] === value ? "" : value);
  }

  clearFilter(field: ConceptFilterField) {
    this.setFilter(field, "");
  }

  private setFilter(field: ConceptFilterField, value: string) {
    this.resetCursor();
    this.filters = { ...this.filters, [field]: value };
    if (field === "modified") {
      // Fixed when picked, so that paging and export cover the same moment.
      this.modifiedFrom = modifiedFromIso(this.filters.modified);
    }
  }

  clearAllFilters({ keepSearch = false } = {}) {
    this.resetCursor();
    this.modifiedFrom = undefined;
    if (!keepSearch) this.search = "";
    this.usageStatus = "";
    this.filters = EMPTY_CONCEPT_FILTERS;
  }

  /** What brings people back to the same page of the list, which a saved view does not hold. */
  get place() {
    return {
      ...this.listState,
      modifiedFrom: this.modifiedFrom,
      cursor: this.cursor,
      cursorStack: [...this.cursorStack],
    };
  }

  returnTo({ modifiedFrom, cursor, cursorStack, ...list }: ConceptListStore["place"]) {
    this.openListState(list);
    this.modifiedFrom = modifiedFrom;
    this.cursor = cursor;
    this.cursorStack = cursorStack;
  }

  get listState(): ConceptListState {
    return {
      search: this.search,
      usageStatus: this.usageStatus,
      filters: this.filters,
      sort: this.sort,
    };
  }

  /** Shows the filters of a saved view. */
  openListState({ search, usageStatus, filters, sort }: ConceptListState) {
    this.resetCursor();
    this.search = search;
    this.usageStatus = usageStatus;
    this.filters = filters;
    this.modifiedFrom = modifiedFromIso(filters.modified);
    this.sort = sort;
  }
}
