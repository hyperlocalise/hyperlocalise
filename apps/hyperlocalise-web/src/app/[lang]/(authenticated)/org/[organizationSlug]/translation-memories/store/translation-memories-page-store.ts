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

export type MemoryCreateForm = {
  name: string;
  description: string;
  importFile: File | null;
};

/** What the dialog that edits a memory's name, description and languages needs. */
export type MemoryDetails = {
  id: string;
  name: string;
  description: string;
  /** The languages its entries are translated from. Empty while it has no entries. */
  sourceLocales: readonly string[];
  /** The languages chosen for it. The source is fixed once it has entries. */
  sourceLocale: string | null;
  targetLocales: string[];
};

/** What the dialog that confirms a deletion needs. */
export type MemoryToDelete = { id: string; name: string; entryCount: number };

/** The dialog of the library that is open. */
export type MemoriesPageDialog =
  | { kind: "create" }
  | { kind: "import" }
  | { kind: "edit"; memory: MemoryDetails }
  | { kind: "delete"; memory: MemoryToDelete };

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

export type MemoryAccessFilter = "all" | "edit" | "view";

/** What narrows the library. A filter is "all" when it is off. */
export type MemoryLibraryFilters = MemoryAddressFilters & {
  searchQuery: string;
  /** The project that uses the memories. */
  projectFilter: string;
  /** A project of the TMS that is read live, instead of `projectFilter`. Empty for none. */
  tmsProjectFilter: string;
  accessFilter: MemoryAccessFilter;
  draftsOnly: boolean;
};

export const NO_MEMORY_FILTERS: MemoryLibraryFilters = {
  searchQuery: "",
  sourceFilter: "all",
  providerFilter: "all",
  syncFilter: "all",
  projectFilter: "all",
  tmsProjectFilter: "",
  accessFilter: "all",
  draftsOnly: false,
};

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
  filters: MemoryLibraryFilters = NO_MEMORY_FILTERS;
  dialog: MemoriesPageDialog | null = null;
  createForm: MemoryCreateForm = emptyMemoryCreateForm();
  createErrors: MemoryCreateErrors = {};

  constructor({ filters }: { filters?: MemoryAddressFilters } = {}) {
    this.filters = { ...NO_MEMORY_FILTERS, ...filters };
    makeAutoObservable(this, { dialog: observableRef, filters: observableRef }, { autoBind: true });
  }

  /**
   * How many filters are on, without the search and the source, which the page always shows. Lists
   * read live from a TMS have no sync state, so they ignore that filter.
   */
  activeFilterCount(ignoreSyncFilter: boolean) {
    const { filters } = this;
    return [
      filters.providerFilter !== "all",
      !ignoreSyncFilter && filters.syncFilter !== "all",
      filters.projectFilter !== "all" || filters.tmsProjectFilter !== "",
      filters.accessFilter !== "all",
      filters.draftsOnly,
    ].filter(Boolean).length;
  }

  hasActiveFilters(ignoreSyncFilter: boolean) {
    return (
      this.filters.searchQuery.trim().length > 0 ||
      this.filters.sourceFilter !== "all" ||
      this.activeFilterCount(ignoreSyncFilter) > 0
    );
  }

  changeFilters(changes: Partial<MemoryLibraryFilters>) {
    const filters = { ...this.filters, ...changes };
    // Only memories of a TMS have a provider and a sync state.
    if (changes.sourceFilter === "native") {
      filters.providerFilter = "all";
      filters.syncFilter = "all";
    }
    // A memory is looked up by one project, of the workspace or of the TMS.
    if (changes.projectFilter && changes.projectFilter !== "all") filters.tmsProjectFilter = "";
    if (changes.tmsProjectFilter) filters.projectFilter = "all";
    this.filters = filters;
  }

  resetProjectSelection() {
    this.changeFilters({ projectFilter: "all", tmsProjectFilter: "" });
  }

  clearFilters() {
    this.filters = NO_MEMORY_FILTERS;
  }

  /** The dialog that creates an empty memory. It keeps its own form. */
  get createDialogOpen() {
    return this.dialog?.kind === "create";
  }

  /** The dialog that creates a memory from a file, with the form of this store. */
  get importDialogOpen() {
    return this.dialog?.kind === "import";
  }

  /** The memory whose name, description and languages are being edited. */
  get editingMemory() {
    return this.dialog?.kind === "edit" ? this.dialog.memory : null;
  }

  /** The memory waiting for its deletion to be confirmed. */
  get deletingMemory() {
    return this.dialog?.kind === "delete" ? this.dialog.memory : null;
  }

  openCreateDialog() {
    this.dialog = { kind: "create" };
  }

  openImportDialog() {
    this.createErrors = {};
    this.dialog = { kind: "import" };
  }

  openEditDialog(memory: MemoryDetails) {
    this.dialog = { kind: "edit", memory };
  }

  openDeleteDialog(memory: MemoryToDelete) {
    this.dialog = { kind: "delete", memory };
  }

  /** Closes this dialog. Another one that has opened since stays open. */
  closeDialog(kind: MemoriesPageDialog["kind"]) {
    if (this.dialog?.kind === kind) {
      this.dialog = null;
    }
    if (kind === "import") {
      this.createErrors = {};
    }
  }

  setCreateForm(form: MemoryCreateForm) {
    this.createForm = form;
  }

  setCreateErrors(errors: MemoryCreateErrors) {
    this.createErrors = errors;
  }

  resetImportDialog() {
    this.closeDialog("import");
    this.createForm = emptyMemoryCreateForm();
  }
}
