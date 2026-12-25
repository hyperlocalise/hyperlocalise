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
  GlossaryExportFormat,
  GlossaryExportScope,
} from "@/packages/glossaries/exchanging-terms/export-glossary-dialog";
import {
  GLOSSARY_TABS,
  type GlossaryTab,
} from "@/packages/glossaries/editing-glossaries/glossary-tabs";
import { ConceptListStore } from "@/packages/glossaries/browsing-concepts/concept-list-store";

/** The tab a page address asks for, such as `?tab=proposals`. */
export function parseGlossaryDetailTab(value: string | null): GlossaryTab {
  return GLOSSARY_TABS.find((tab) => tab === value) ?? "concepts";
}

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

export class GlossaryDetailPageStore {
  readonly organizationSlug: string;
  readonly glossaryId: string;
  /** The Concepts tab. */
  readonly concepts = new ConceptListStore();

  projectsDialogOpen = false;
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

  tabHref(tab: GlossaryTab) {
    return tab === "concepts" ? this.glossaryHref : `${this.glossaryHref}?tab=${tab}`;
  }

  setProjectsDialogOpen(open: boolean) {
    this.projectsDialogOpen = open;
  }

  conceptHref(conceptId: string) {
    return `${this.glossaryHref}/concepts/${conceptId}`;
  }

  /** Filtered export takes the search and the Filter menu, not the term status chips. */
  get canExportFiltered() {
    return Boolean(this.concepts.search.trim()) || this.concepts.activeMenuFilterCount > 0;
  }

  get filteredExportLocales() {
    return this.concepts.filters.locale ? [this.concepts.filters.locale] : [];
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
      search: this.concepts.search.trim() || undefined,
      modifiedFrom: this.concepts.modifiedFrom,
      linguisticStatus: this.concepts.filters.linguisticStatus || undefined,
      partOfSpeech: this.concepts.filters.partOfSpeech || undefined,
      termType: this.concepts.filters.termType || undefined,
      gender: this.concepts.filters.gender || undefined,
      createdByUserId: this.concepts.filters.author || undefined,
    };
  }
}
