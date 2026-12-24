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

import {
  emptyMemoryCreateForm,
  TranslationMemoriesPageStore,
  withMemoryImportFile,
} from "./translation-memories-page-store";

describe("withMemoryImportFile", () => {
  const notes = new File(["notes"], "notes.pdf");
  const launch = new File(["source,target"], "launch.csv", { type: "text/csv" });

  it("names the memory after the file it has now, not after one that was removed", () => {
    const refused = withMemoryImportFile(emptyMemoryCreateForm(), notes);
    expect(refused.name).toBe("notes.pdf");

    const removed = withMemoryImportFile(refused, null);
    expect(removed).toEqual({ name: "", description: "", importFile: null });

    expect(withMemoryImportFile(removed, launch)).toMatchObject({ name: "launch" });
    expect(withMemoryImportFile(refused, launch)).toMatchObject({ name: "launch" });
  });

  it("keeps a name the person typed, before or after choosing a file", () => {
    const typedFirst = withMemoryImportFile({ ...emptyMemoryCreateForm(), name: "Brand" }, notes);
    expect(typedFirst.name).toBe("Brand");
    expect(withMemoryImportFile(typedFirst, null).name).toBe("Brand");

    const typedLater = { ...withMemoryImportFile(emptyMemoryCreateForm(), notes), name: "Brand" };
    expect(withMemoryImportFile(typedLater, launch).name).toBe("Brand");
  });
});

describe("TranslationMemoriesPageStore", () => {
  it("starts from the filters it is given, or from none", () => {
    const filters = { sourceFilter: "native", providerFilter: "crowdin", syncFilter: "stale" };

    expect(new TranslationMemoriesPageStore({ filters }).listFilters(false)).toEqual({
      searchQuery: "",
      ...filters,
    });
    expect(new TranslationMemoriesPageStore().hasActiveFilters(false)).toBe(false);
  });

  it("treats live-provider lists as unfiltered by sync and counts only remaining filters", () => {
    const store = new TranslationMemoriesPageStore();
    store.setSourceFilter("external_tms");
    store.setProviderFilter("phrase");
    store.setSyncFilter("error");

    expect(store.effectiveSyncFilter(true)).toBe("all");
    expect(store.activeFilterCount(true)).toBe(2);
    expect(store.activeFilterCount(false)).toBe(3);
    expect(store.listFilters(true).syncFilter).toBe("all");
  });

  it("clears search, source, provider, sync, and project filters together", () => {
    const store = new TranslationMemoriesPageStore();
    store.setSearchQuery("brand");
    store.setSourceFilter("native");
    store.setProviderFilter("lokalise");
    store.setSyncFilter("synced");
    store.setProjectFilter("project_docs");
    store.setSelectedExternalProjectId("ext_1");

    expect(store.hasActiveFilters(false)).toBe(true);

    store.clearFilters();
    expect(store.searchQuery).toBe("");
    expect(store.sourceFilter).toBe("all");
    expect(store.providerFilter).toBe("all");
    expect(store.syncFilter).toBe("all");
    expect(store.projectFilter).toBe("all");
    expect(store.selectedExternalProjectId).toBe("ext_1");
    expect(store.hasActiveFilters(false)).toBe(false);
  });

  it("resets project pickers when the org or live-provider mode changes", () => {
    const store = new TranslationMemoriesPageStore();
    store.setProjectFilter("project_docs");
    store.setSelectedExternalProjectId("ext_1");

    store.resetProjectSelection();
    expect(store.projectFilter).toBe("all");
    expect(store.selectedExternalProjectId).toBe("");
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
