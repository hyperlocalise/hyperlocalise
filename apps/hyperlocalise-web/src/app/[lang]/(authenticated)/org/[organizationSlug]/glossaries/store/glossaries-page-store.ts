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
  GlossaryCreateErrors,
  GlossaryCreateForm,
  GlossaryFilterField,
  GlossaryFilterValues,
  GlossarySort,
} from "@/packages/glossaries/browsing-glossaries/glossary-list";

export const CROWDIN_GLOSSARIES_DEFAULT_ORDER = "createdAt desc,name";

/** Crowdin cannot order glossaries by when they changed, so those sorts use its default. */
export function crowdinGlossariesOrder(sort: GlossarySort) {
  if (sort === "name_asc") return "name asc";
  if (sort === "name_desc") return "name desc";
  return CROWDIN_GLOSSARIES_DEFAULT_ORDER;
}

export type GlossaryListFilters = GlossaryFilterValues & {
  searchQuery: string;
};

export function emptyGlossaryCreateForm(): GlossaryCreateForm {
  return {
    name: "",
    description: "",
    sourceLocale: "en-US",
    projectIds: [],
  };
}

export class GlossariesPageStore {
  readonly organizationSlug: string;
  searchQuery = "";
  projectId: string | null = null;
  locale: string | null = null;
  source: GlossaryFilterValues["source"] = null;
  sort: GlossarySort = "updated_desc";
  selectedExternalProjectId = "";
  createDialogOpen = false;
  createForm: GlossaryCreateForm = emptyGlossaryCreateForm();
  createErrors: GlossaryCreateErrors = {};

  constructor(organizationSlug: string) {
    this.organizationSlug = organizationSlug;
    makeAutoObservable(this, {}, { autoBind: true });
  }

  get filters(): GlossaryListFilters {
    return {
      searchQuery: this.searchQuery,
      projectId: this.projectId,
      locale: this.locale,
      source: this.source,
    };
  }

  get activeFilterCount() {
    return [this.searchQuery.trim(), this.projectId, this.locale, this.source].filter(Boolean)
      .length;
  }

  get hasActiveFilters() {
    return this.activeFilterCount > 0;
  }

  setSearchQuery(searchQuery: string) {
    this.searchQuery = searchQuery;
  }

  setFilter(field: GlossaryFilterField, value: string | null) {
    if (field === "source") {
      this.source = value === "native" || value === "external_tms" ? value : null;
    } else {
      this[field] = value;
    }
  }

  restoreFilters({ sort, ...filters }: GlossaryListFilters & { sort: GlossarySort }) {
    Object.assign(this, filters);
    this.sort = sort;
  }

  setSort(sort: GlossarySort) {
    this.sort = sort;
  }

  setSelectedExternalProjectId(selectedExternalProjectId: string) {
    this.selectedExternalProjectId = selectedExternalProjectId;
  }

  resetExternalProjectSelection() {
    this.selectedExternalProjectId = "";
  }

  clearFilters({ keepSearch = false } = {}) {
    if (!keepSearch) this.searchQuery = "";
    this.projectId = null;
    this.locale = null;
    this.source = null;
  }

  setCreateDialogOpen(open: boolean) {
    this.createDialogOpen = open;
    if (!open) {
      this.createErrors = {};
    }
  }

  setCreateForm(form: GlossaryCreateForm) {
    this.createForm = form;
  }

  setCreateErrors(errors: GlossaryCreateErrors) {
    this.createErrors = errors;
  }

  resetCreateDialog() {
    this.createDialogOpen = false;
    this.createForm = emptyGlossaryCreateForm();
    this.createErrors = {};
  }
}
