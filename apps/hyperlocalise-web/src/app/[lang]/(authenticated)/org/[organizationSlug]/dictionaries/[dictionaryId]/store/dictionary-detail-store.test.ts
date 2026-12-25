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
import { describe, expect, it } from "vite-plus/test";

import type { DictionaryImportSummary } from "@/packages/dictionaries/adding-words/dictionary-import-summary";

import { DictionaryDetailStore } from "./dictionary-detail-store";

const summary: DictionaryImportSummary = {
  imported: 2,
  skipped: 1,
  duplicates: 1,
  invalid: 0,
  locales: ["en-US"],
  skippedLines: [{ line: 3, locale: "en-US", word: "Acme", reason: "duplicate_in_file" }],
};

describe("DictionaryDetailStore", () => {
  it("starts with no locale chosen, words from A to Z and nothing open", () => {
    const store = new DictionaryDetailStore();

    expect(store.locale).toBe("");
    expect(store.searchQuery).toBe("");
    expect(store.sort).toBe("az");
    expect(store.newWord).toBe("");
    expect(store.dialog).toBeNull();
    expect(store.importResult).toBeNull();
  });

  it("keeps the typed word and the search when the locale changes", () => {
    const store = new DictionaryDetailStore();
    store.setNewWord("Hyperlocalise");
    store.setSearchQuery("hyper");
    store.setSort("newest");

    store.setLocale("vi-VN");

    expect(store.locale).toBe("vi-VN");
    expect(store.newWord).toBe("Hyperlocalise");
    expect(store.searchQuery).toBe("hyper");
    expect(store.sort).toBe("newest");
  });

  it("opens one dialog at a time", () => {
    const store = new DictionaryDetailStore();

    store.setDialogOpen("edit", true);
    store.setDialogOpen("delete", true);
    expect(store.dialog).toBe("delete");

    store.setDialogOpen("delete", false);
    expect(store.dialog).toBeNull();
  });

  it("ignores a dialog that reports closing after another one opened", () => {
    const store = new DictionaryDetailStore();
    store.setDialogOpen("edit", true);
    store.setDialogOpen("import", true);

    store.setDialogOpen("edit", false);
    expect(store.dialog).toBe("import");

    store.closeDialog();
    expect(store.dialog).toBeNull();
  });

  it("swaps the import dialog for its result until that is dismissed", () => {
    const store = new DictionaryDetailStore();
    store.setDialogOpen("import", true);

    store.finishImport(summary, "words.csv");
    expect(store.dialog).toBeNull();
    expect(store.importResult).toEqual({ summary, fileName: "words.csv" });

    store.dismissImportResult();
    expect(store.importResult).toBeNull();
  });
});
