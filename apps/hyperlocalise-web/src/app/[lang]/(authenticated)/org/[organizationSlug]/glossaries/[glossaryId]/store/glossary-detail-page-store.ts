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

import type {
  GlossaryGender,
  GlossaryPartOfSpeech,
  GlossaryTermStatus,
  GlossaryTermType,
  GlossaryTermUsageStatus,
} from "@/lib/glossary/glossary-term-properties";

export type ConceptSortDir = "asc" | "desc";
export type ConceptModifiedPreset = "" | "24h" | "7d" | "30d";
export type GlossaryExportFormat = "csv" | "tbx" | "xlsx";
export type GlossaryExportScope = "complete" | "filtered";
export type ConceptLinguisticStatus = "" | GlossaryTermStatus;
export type ConceptPartOfSpeech = "" | GlossaryPartOfSpeech;
export type ConceptTermType = "" | GlossaryTermType;
export type ConceptGender = "" | GlossaryGender;
export type ConceptUsageStatus = "" | GlossaryTermUsageStatus;

export const GLOSSARY_DETAIL_TABS = [
  "concepts",
  "find",
  "proposals",
  "activity",
  "settings",
] as const;
export type GlossaryDetailTab = (typeof GLOSSARY_DETAIL_TABS)[number];

/** The tab a page address asks for, such as `?tab=proposals`. */
export function parseGlossaryDetailTab(value: string | null): GlossaryDetailTab {
  return GLOSSARY_DETAIL_TABS.find((tab) => tab === value) ?? "concepts";
}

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
  sort: ConceptSortDir;
};

export type ConceptFilterField = keyof ConceptFilters;

export type GlossaryFilteredExportInput = {
  format: GlossaryExportFormat;
  scope: "filtered";
  locales: string[];
  search?: string;
  modifiedFrom?: string;
  linguisticStatus?: string;
  partOfSpeech?: string;
  termType?: string;
  gender?: string;
  createdByUserId?: string;
};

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

export class GlossaryDetailPageStore {
  readonly organizationSlug: string;
  readonly glossaryId: string;

  conceptSort: ConceptSortDir = "asc";
  conceptSearch = "";
  conceptFilters: ConceptFilters = EMPTY_CONCEPT_FILTERS;
  conceptUsageStatus: ConceptUsageStatus = "";
  /** Target locales picked as table columns; null shows the first few. */
  pickedTargetLocales: string[] | null = null;
  selectedConceptIds = new Set<string>();
  bulkDeleteDialogOpen = false;
  projectsDialogOpen = false;
  conceptModifiedFrom: string | undefined = undefined;
  conceptCursor: string | undefined = undefined;
  conceptCursorStack: string[] = [];
  nameDraft = "";
  skipNameBlurSave = false;
  deleteGlossaryDialogOpen = false;
  exportDialogOpen = false;
  exportFormat: GlossaryExportFormat = "tbx";
  exportScope: GlossaryExportScope = "complete";

  constructor(organizationSlug: string, glossaryId: string) {
    this.organizationSlug = organizationSlug;
    this.glossaryId = glossaryId;
    makeAutoObservable(this, {}, { autoBind: true });
  }

  get glossaryHref() {
    return `/org/${this.organizationSlug}/glossaries/${this.glossaryId}`;
  }

  get importHref() {
    return `${this.glossaryHref}/imports/new`;
  }

  tabHref(tab: GlossaryDetailTab) {
    return tab === "concepts" ? this.glossaryHref : `${this.glossaryHref}?tab=${tab}`;
  }

  setProjectsDialogOpen(open: boolean) {
    this.projectsDialogOpen = open;
  }

  conceptHref(conceptId: string) {
    return `${this.glossaryHref}/concepts/${conceptId}`;
  }

  /** How many fields of the Filter menu are on, which leaves out the search and term status. */
  get activeMenuFilterCount() {
    return Object.values(this.conceptFilters).filter(Boolean).length;
  }

  get activeFilterCount() {
    return (
      (this.conceptSearch.trim() ? 1 : 0) +
      (this.conceptUsageStatus ? 1 : 0) +
      this.activeMenuFilterCount
    );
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
  }

  setConceptUsageStatus(status: ConceptUsageStatus) {
    this.resetConceptCursor();
    this.conceptUsageStatus = status;
  }

  get selectedConceptCount() {
    return this.selectedConceptIds.size;
  }

  isConceptSelected(conceptId: string) {
    return this.selectedConceptIds.has(conceptId);
  }

  toggleConceptSelected(conceptId: string) {
    const next = new Set(this.selectedConceptIds);
    if (next.has(conceptId)) next.delete(conceptId);
    else next.add(conceptId);
    this.selectedConceptIds = next;
  }

  /** Leaves the rest of the selection as it is. */
  setConceptsSelected(conceptIds: readonly string[], selected: boolean) {
    if (!selected) {
      this.deselectConcepts(conceptIds);
      return;
    }
    this.selectedConceptIds = new Set([...this.selectedConceptIds, ...conceptIds]);
  }

  /** Leaves the rest of the selection as it is. */
  deselectConcepts(conceptIds: readonly string[]) {
    const next = new Set(this.selectedConceptIds);
    for (const conceptId of conceptIds) next.delete(conceptId);
    this.selectedConceptIds = next;
  }

  /** Selects every concept on the page, or clears them when all are selected. */
  togglePageSelected(conceptIds: string[]) {
    const allSelected =
      conceptIds.length > 0 && conceptIds.every((id) => this.selectedConceptIds.has(id));
    this.selectedConceptIds = allSelected ? new Set() : new Set(conceptIds);
  }

  clearSelection() {
    this.selectedConceptIds = new Set();
  }

  setBulkDeleteDialogOpen(open: boolean) {
    this.bulkDeleteDialogOpen = open;
  }

  /** Filtered export takes the search and the Filter menu, not the term status chips. */
  get canExportFiltered() {
    return Boolean(this.conceptSearch.trim()) || this.activeMenuFilterCount > 0;
  }

  get filteredExportLocales() {
    return this.conceptFilters.locale ? [this.conceptFilters.locale] : [];
  }

  syncNameDraft(name: string) {
    this.nameDraft = name;
  }

  setNameDraft(name: string) {
    this.nameDraft = name;
  }

  revertNameDraft(name: string) {
    this.skipNameBlurSave = true;
    this.nameDraft = name;
  }

  consumeSkipNameBlurSave() {
    if (!this.skipNameBlurSave) return false;
    this.skipNameBlurSave = false;
    return true;
  }

  trimmedNameDraft() {
    return this.nameDraft.trim();
  }

  canSaveName(currentName: string) {
    const name = this.trimmedNameDraft();
    return Boolean(name) && name !== currentName;
  }

  setConceptSearch(search: string) {
    this.resetConceptCursor();
    this.conceptSearch = search;
  }

  toggleConceptSort() {
    this.conceptSort = this.conceptSort === "asc" ? "desc" : "asc";
    this.resetConceptCursor();
  }

  /** Back to the first page. A selection only covers the page it was made on. */
  resetConceptCursor() {
    this.conceptCursorStack = [];
    this.conceptCursor = undefined;
    this.clearSelection();
  }

  goToNextConceptPage(nextCursor: string | null | undefined) {
    if (!nextCursor) return;
    this.conceptCursorStack.push(this.conceptCursor ?? "");
    this.conceptCursor = nextCursor;
    this.clearSelection();
  }

  goToPreviousConceptPage() {
    this.conceptCursor = this.conceptCursorStack.pop() || undefined;
    this.clearSelection();
  }

  /** Rows the page shows before the current one, for the "1–10 of N" footer. */
  get conceptPageOffset() {
    return this.conceptCursorStack.length;
  }

  /** Picks a value of a field; picking the one that is on takes it off. */
  toggleConceptFilter(field: ConceptFilterField, value: string) {
    this.setConceptFilter(field, this.conceptFilters[field] === value ? "" : value);
  }

  clearConceptFilter(field: ConceptFilterField) {
    this.setConceptFilter(field, "");
  }

  private setConceptFilter(field: ConceptFilterField, value: string) {
    this.resetConceptCursor();
    this.conceptFilters = { ...this.conceptFilters, [field]: value };
    if (field === "modified") {
      // Fixed when picked, so that paging and export cover the same moment.
      this.conceptModifiedFrom = modifiedFromIso(this.conceptFilters.modified);
    }
  }

  clearAllConceptFilters() {
    this.resetConceptCursor();
    this.conceptModifiedFrom = undefined;
    this.conceptSearch = "";
    this.conceptUsageStatus = "";
    this.conceptFilters = EMPTY_CONCEPT_FILTERS;
  }

  get conceptListState(): ConceptListState {
    return {
      search: this.conceptSearch,
      usageStatus: this.conceptUsageStatus,
      filters: this.conceptFilters,
      sort: this.conceptSort,
    };
  }

  /** Shows the filters of a saved view. */
  openConceptListState({ search, usageStatus, filters, sort }: ConceptListState) {
    this.resetConceptCursor();
    this.conceptSearch = search;
    this.conceptUsageStatus = usageStatus;
    this.conceptFilters = filters;
    this.conceptModifiedFrom = modifiedFromIso(filters.modified);
    this.conceptSort = sort;
  }

  setDeleteGlossaryDialogOpen(open: boolean) {
    this.deleteGlossaryDialogOpen = open;
  }

  openExportDialog() {
    this.exportScope = this.canExportFiltered ? "filtered" : "complete";
    this.exportDialogOpen = true;
  }

  setExportDialogOpen(open: boolean) {
    this.exportDialogOpen = open;
  }

  setExportFormat(format: GlossaryExportFormat) {
    this.exportFormat = format;
  }

  setExportScope(scope: GlossaryExportScope) {
    this.exportScope = scope;
  }

  buildCompleteExportInput() {
    return { format: this.exportFormat, scope: "complete" as const };
  }

  buildFilteredExportInput(): GlossaryFilteredExportInput {
    return {
      format: this.exportFormat,
      scope: "filtered",
      locales: this.filteredExportLocales,
      search: this.conceptSearch.trim() || undefined,
      modifiedFrom: this.conceptModifiedFrom,
      linguisticStatus: this.conceptFilters.linguisticStatus || undefined,
      partOfSpeech: this.conceptFilters.partOfSpeech || undefined,
      termType: this.conceptFilters.termType || undefined,
      gender: this.conceptFilters.gender || undefined,
      createdByUserId: this.conceptFilters.author || undefined,
    };
  }
}
