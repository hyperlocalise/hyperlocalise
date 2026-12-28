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
// @vitest-environment happy-dom

import { describe, expect, it } from "vite-plus/test";

import { TranslationMemoriesPageStore } from "./translation-memories-page-store";

describe("TranslationMemoriesPageStore", () => {
  it("starts from the filters it is given, or from none", () => {
    const filters = {
      sourceFilter: "external_tms",
      providerFilter: "crowdin",
      syncFilter: "stale",
    };

    expect(new TranslationMemoriesPageStore({ filters }).filters).toMatchObject({
      searchQuery: "",
      projectFilter: "all",
      ...filters,
    });
    expect(new TranslationMemoriesPageStore().hasOtherFilters(false)).toBe(false);
  });

  it("ignores the sync filter for lists read live", () => {
    const store = new TranslationMemoriesPageStore();
    store.changeFilters({ syncFilter: "error" });
    expect(store.hasOtherFilters(true)).toBe(false);
    expect(store.hasOtherFilters(false)).toBe(true);
  });

  it("drops the filters that no workspace memory can match when only those are shown", () => {
    const store = new TranslationMemoriesPageStore();
    store.changeFilters({ providerFilter: "phrase", syncFilter: "error", accessFilter: "view" });
    store.changeFilters({ sourceFilter: "native" });
    expect(store.filters).toMatchObject({
      providerFilter: "all",
      syncFilter: "all",
      accessFilter: "view",
    });
  });

  it("keeps one project, of the workspace or of the TMS", () => {
    const store = new TranslationMemoriesPageStore();
    store.changeFilters({ projectFilter: "project_docs" });
    store.changeFilters({ tmsProjectFilter: "ext_1" });
    expect(store.filters).toMatchObject({ projectFilter: "all", tmsProjectFilter: "ext_1" });

    store.changeFilters({ projectFilter: "project_docs" });
    expect(store.filters).toMatchObject({ projectFilter: "project_docs", tmsProjectFilter: "" });

    store.resetProjectSelection();
    expect(store.hasOtherFilters(false)).toBe(false);
  });

  it("clears the filters and keeps the search", () => {
    const store = new TranslationMemoriesPageStore();
    store.changeFilters({ searchQuery: "brand", accessFilter: "view" });
    store.clearFilters({ keepSearch: true });
    expect(store.hasOtherFilters(false)).toBe(false);
    expect(store.filters.searchQuery).toBe("brand");
  });

  it("clears the search and every filter together", () => {
    const store = new TranslationMemoriesPageStore();
    store.changeFilters({
      searchQuery: "brand",
      sourceFilter: "external_tms",
      providerFilter: "lokalise",
      syncFilter: "synced",
      projectFilter: "project_docs",
      accessFilter: "view",
      draftsOnly: true,
    });
    expect(store.hasOtherFilters(false)).toBe(true);

    store.clearFilters();
    expect(store.filters).toEqual(new TranslationMemoriesPageStore().filters);
    expect(store.hasOtherFilters(false)).toBe(false);
  });

  it("tracks import-dialog chrome and resets after a successful submit", () => {
    const store = new TranslationMemoriesPageStore();
    const importFile = new File(["source,target"], "memory.csv", { type: "text/csv" });

    store.openImportDialog();
    store.setCreateForm({ name: "Brand TM", description: "Protected terms", importFile });
    store.setCreateErrors({ name: "Name is required" });
    expect(store.importDialogOpen).toBe(true);
    expect(store.createForm.name).toBe("Brand TM");

    store.closeDialog("import");
    expect(store.importDialogOpen).toBe(false);
    expect(store.createErrors).toEqual({});
    expect(store.createForm.name).toBe("Brand TM");

    store.openImportDialog();
    store.setCreateErrors({ importFile: "Unsupported format" });
    store.resetImportDialog();
    expect(store.importDialogOpen).toBe(false);
    expect(store.createForm).toEqual({ name: "", description: "", importFile: null });
    expect(store.createErrors).toEqual({});
  });

  it("has one dialog open at a time, and closes only the one that asks", () => {
    const store = new TranslationMemoriesPageStore();
    const edited = {
      id: "memory_1",
      name: "Brand",
      description: "",
      sourceLocales: ["en-US"],
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    };
    const deleted = { id: "memory_2", name: "Old", entryCount: 3 };

    store.openEditDialog(edited);
    expect(store.editingMemory).toEqual(edited);

    store.openDeleteDialog(deleted);
    expect(store.editingMemory).toBeNull();
    expect(store.deletingMemory).toEqual(deleted);

    // A save or a creation that finishes late does not close the dialog opened since.
    store.closeDialog("edit");
    store.resetImportDialog();
    expect(store.deletingMemory).toEqual(deleted);

    store.closeDialog("delete");
    expect(store.dialog).toBeNull();
  });
});
