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

import { suggestedMemoryNameFromFilename } from "@/lib/memory/decode-import-file";

import type { MemoryListRow } from "../_components/memory-list";

export type MemoryCreateForm = {
  name: string;
  description: string;
  importFile: File | null;
};

export type MemoryCreateErrors = {
  name?: string;
  importFile?: string;
};

/** The filters that a link to the list can set. */
export type MemoryAddressFilters = {
  sourceFilter: string;
  providerFilter: string;
  syncFilter: string;
};

export type MemoryListFilters = MemoryAddressFilters & { searchQuery: string };

export function emptyMemoryCreateForm(): MemoryCreateForm {
  return { name: "", description: "", importFile: null };
}

/**
 * The form with another import file, or none. A name suggested from the previous file goes with
 * that file; a name the person typed stays.
 */
export function withMemoryImportFile(form: MemoryCreateForm, file: File | null): MemoryCreateForm {
  const name = form.name.trim();
  const isSuggested =
    form.importFile !== null && name === suggestedMemoryNameFromFilename(form.importFile.name);
  const suggestedName = file ? suggestedMemoryNameFromFilename(file.name) : "";
  return { ...form, name: name && !isSuggested ? name : suggestedName, importFile: file };
}

export class TranslationMemoriesPageStore {
  searchQuery = "";
  sourceFilter = "all";
  providerFilter = "all";
  syncFilter = "all";
  projectFilter = "all";
  selectedExternalProjectId = "";
  /** The dialog that creates an empty memory. It keeps its own form. */
  createDialogOpen = false;
  /** The dialog that creates a memory from a file, with the form below. */
  importDialogOpen = false;
  createForm: MemoryCreateForm = emptyMemoryCreateForm();
  createErrors: MemoryCreateErrors = {};
  /** The memory whose name and description are being edited. */
  editingMemory: MemoryListRow | null = null;
  /** The memory waiting for its deletion to be confirmed. */
  deletingMemory: MemoryListRow | null = null;

  constructor({ filters }: { filters?: MemoryAddressFilters } = {}) {
    if (filters) {
      this.sourceFilter = filters.sourceFilter;
      this.providerFilter = filters.providerFilter;
      this.syncFilter = filters.syncFilter;
    }
    makeAutoObservable(
      this,
      { editingMemory: observableRef, deletingMemory: observableRef },
      { autoBind: true },
    );
  }

  /** Lists read live from a provider have no sync state, so they ignore that filter. */
  effectiveSyncFilter(ignoreSyncFilter: boolean) {
    return ignoreSyncFilter ? "all" : this.syncFilter;
  }

  listFilters(ignoreSyncFilter: boolean): MemoryListFilters {
    return {
      searchQuery: this.searchQuery,
      sourceFilter: this.sourceFilter,
      providerFilter: this.providerFilter,
      syncFilter: this.effectiveSyncFilter(ignoreSyncFilter),
    };
  }

  activeFilterCount(ignoreSyncFilter: boolean) {
    return [
      this.sourceFilter,
      this.providerFilter,
      this.effectiveSyncFilter(ignoreSyncFilter),
    ].filter((filter) => filter !== "all").length;
  }

  hasActiveFilters(ignoreSyncFilter: boolean) {
    return (
      this.searchQuery.trim().length > 0 ||
      this.activeFilterCount(ignoreSyncFilter) > 0 ||
      this.projectFilter !== "all"
    );
  }

  setSearchQuery(searchQuery: string) {
    this.searchQuery = searchQuery;
  }

  setSourceFilter(sourceFilter: string) {
    this.sourceFilter = sourceFilter;
  }

  setProviderFilter(providerFilter: string) {
    this.providerFilter = providerFilter;
  }

  setSyncFilter(syncFilter: string) {
    this.syncFilter = syncFilter;
  }

  setProjectFilter(projectFilter: string) {
    this.projectFilter = projectFilter;
  }

  setSelectedExternalProjectId(selectedExternalProjectId: string) {
    this.selectedExternalProjectId = selectedExternalProjectId;
  }

  resetProjectSelection() {
    this.selectedExternalProjectId = "";
    this.projectFilter = "all";
  }

  clearFilters() {
    this.searchQuery = "";
    this.sourceFilter = "all";
    this.providerFilter = "all";
    this.syncFilter = "all";
    this.projectFilter = "all";
  }

  setCreateDialogOpen(open: boolean) {
    this.createDialogOpen = open;
  }

  setImportDialogOpen(open: boolean) {
    this.importDialogOpen = open;
    if (!open) {
      this.createErrors = {};
    }
  }

  openImportDialog() {
    this.createDialogOpen = false;
    this.createErrors = {};
    this.importDialogOpen = true;
  }

  setCreateForm(form: MemoryCreateForm) {
    this.createForm = form;
  }

  setCreateErrors(errors: MemoryCreateErrors) {
    this.createErrors = errors;
  }

  setEditingMemory(memory: MemoryListRow | null) {
    this.editingMemory = memory;
  }

  setDeletingMemory(memory: MemoryListRow | null) {
    this.deletingMemory = memory;
  }

  resetImportDialog() {
    this.importDialogOpen = false;
    this.createForm = emptyMemoryCreateForm();
    this.createErrors = {};
  }
}
