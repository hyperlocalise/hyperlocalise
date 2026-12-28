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
  emptyMemoryCreateForm,
  NO_MEMORY_FILTERS,
  type MemoryCreateErrors,
  type MemoryCreateForm,
  type MemoryLibraryFilters,
} from "@/packages/memories/browsing-memories/memory-list";
import type {
  MemoryDetails,
  MemoryToDelete,
} from "@/packages/memories/editing-memories/memory-details";

/** The dialog of the library that is open. */
export type MemoriesPageDialog =
  | { kind: "create" }
  | { kind: "import" }
  | { kind: "edit"; memory: MemoryDetails }
  | { kind: "delete"; memory: MemoryToDelete };

/** The filters that a link to the list can set. */
export type MemoryAddressFilters = Pick<
  MemoryLibraryFilters,
  "sourceFilter" | "providerFilter" | "syncFilter"
>;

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
   * Whether anything other than the search narrows the list. Lists read live from a TMS have no
   * sync state, so they ignore that filter.
   */
  hasOtherFilters(ignoreSyncFilter: boolean) {
    const { filters } = this;
    return (
      filters.sourceFilter !== "all" ||
      filters.providerFilter !== "all" ||
      (!ignoreSyncFilter && filters.syncFilter !== "all") ||
      filters.projectFilter !== "all" ||
      filters.tmsProjectFilter !== "" ||
      filters.accessFilter !== "all" ||
      filters.draftsOnly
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

  clearFilters({ keepSearch = false } = {}) {
    this.filters = keepSearch
      ? { ...NO_MEMORY_FILTERS, searchQuery: this.filters.searchQuery }
      : NO_MEMORY_FILTERS;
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
