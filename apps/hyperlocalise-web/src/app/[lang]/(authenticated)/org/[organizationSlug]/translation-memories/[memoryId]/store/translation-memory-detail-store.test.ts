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

import { tmEntryCursorStackStorageKey } from "./tm-entry-list-state";
import {
  emptyTmEntryForm,
  newTmEntryLocales,
  TranslationMemoryDetailStore,
} from "./translation-memory-detail-store";

describe("TranslationMemoryDetailStore", () => {
  it("tracks add-entry chrome and resets the form when the dialog closes", () => {
    const store = new TranslationMemoryDetailStore();

    store.openAddEntry();
    store.patchEntryForm({ sourceText: "Hello", targetText: "Bonjour", sourceLocale: "en-US" });
    expect(store.dialog).toBe("add-entry");
    // No target language is chosen for the user.
    expect(store.canSubmitEntry).toBe(false);
    store.patchEntryForm({ targetLocale: "fr-FR" });
    expect(store.canSubmitEntry).toBe(true);

    store.closeDialog("add-entry");
    expect(store.dialog).toBeNull();
    expect(store.entryForm).toEqual(emptyTmEntryForm());
    expect(store.canSubmitEntry).toBe(false);
  });

  it("clears the selected project after a successful attach", () => {
    const store = new TranslationMemoryDetailStore();
    store.openDialog("projects");
    store.setSelectedProjectId("proj_docs");

    expect(store.selectedProjectId).toBe("proj_docs");
    store.clearSelectedProject();
    expect(store.selectedProjectId).toBe("");
    expect(store.dialog).toBe("projects");
  });

  it("has one dialog open at a time, and closes only the one that asks", () => {
    const store = new TranslationMemoryDetailStore();
    store.openDialog("details");
    store.openDialog("delete");
    expect(store.dialog).toBe("delete");

    // A save in the first dialog that finishes late does not close the second.
    store.closeDialog("details");
    expect(store.dialog).toBe("delete");
    store.closeDialog("delete");
    expect(store.dialog).toBeNull();
  });

  it("toggles explorer selection and replaces it with the visible page", () => {
    const store = new TranslationMemoryDetailStore();
    store.toggleEntryId("entry_1", true);
    store.toggleEntryId("entry_2", true);
    store.toggleEntryId("entry_1", false);

    expect(store.selectedEntryIds).toEqual(["entry_2"]);

    store.setVisibleSelection(["entry_3", "entry_4"], true);
    expect(store.selectedEntryIds).toEqual(["entry_3", "entry_4"]);

    store.setVisibleSelection(["entry_3", "entry_4"], false);
    expect(store.selectedEntryIds).toEqual([]);
  });

  it("extends a page selection to every matching entry until it changes", () => {
    const store = new TranslationMemoryDetailStore();
    store.setVisibleSelection(["entry_1", "entry_2"], true);
    store.selectAllMatching();
    expect(store.allMatchingSelected).toBe(true);

    store.toggleEntryId("entry_1", false);
    expect(store.allMatchingSelected).toBe(false);

    store.selectAllMatching();
    store.clearSelection();
    expect(store.allMatchingSelected).toBe(false);
    expect(store.selectedEntryIds).toEqual([]);
  });

  it("holds a clean-up request until it is confirmed or dismissed", () => {
    const store = new TranslationMemoryDetailStore();
    store.requestCleanup({ kind: "rejected", filters: { reviewStatus: "rejected" }, count: 4 });
    expect(store.cleanupRequest).toEqual({
      kind: "rejected",
      filters: { reviewStatus: "rejected" },
      count: 4,
    });

    store.clearCleanupRequest();
    expect(store.cleanupRequest).toBeNull();
  });

  it("pushes and pops cursor pages against session storage", () => {
    const store = new TranslationMemoryDetailStore();
    const cursorStackKey = tmEntryCursorStackStorageKey("mem_1", {
      search: "",
      sort: "created_at",
      sortDir: "desc",
    });

    store.pushCursor(cursorStackKey, "");
    store.pushCursor(cursorStackKey, "cursor_1");
    expect(store.cursorStack).toEqual(["", "cursor_1"]);

    expect(store.popCursor(cursorStackKey)).toBe("cursor_1");
    expect(store.cursorStack).toEqual([""]);

    store.resetCursorStack(cursorStackKey);
    expect(store.cursorStack).toEqual([]);

    store.pushCursor(cursorStackKey, "cursor_2");
    store.loadCursorStack(cursorStackKey);
    expect(store.cursorStack).toEqual(["cursor_2"]);
  });

  it("opens an entry in edit mode and clears that flag on close", () => {
    const store = new TranslationMemoryDetailStore();
    store.openEntry({ edit: true });
    expect(store.startInEditMode).toBe(true);

    store.closeEntry();
    expect(store.startInEditMode).toBe(false);
  });
});

describe("newTmEntryLocales", () => {
  const project = { sourceLocale: "de-DE", targetLocales: ["fr-FR"] };

  it.each([
    [
      "the memory's own languages",
      { sourceLocale: "en-US", localeCoverage: ["en-US", "ja-JP"], projects: [project] },
      { sourceLocale: "en-US", targetLocale: "ja-JP", origin: "memory" },
    ],
    [
      "no target when the memory has several",
      { sourceLocale: "en-US", localeCoverage: ["en-US", "fr-FR", "ja-JP"], projects: [] },
      { sourceLocale: "en-US", origin: "memory" },
    ],
    [
      "a project's languages for an empty memory",
      { sourceLocale: null, localeCoverage: [], projects: [project] },
      { sourceLocale: "de-DE", targetLocale: "fr-FR", origin: "project" },
    ],
    ["nothing when nothing is known", { localeCoverage: [], projects: [] }, { origin: null }],
  ])("takes %s", (_name, input, expected) => {
    expect(newTmEntryLocales(input)).toEqual(expected);
  });
});
