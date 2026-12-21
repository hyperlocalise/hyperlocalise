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

import type { GlossaryImportInspection } from "@/lib/go-svc/go-svc-client.types";

import { GlossaryImportPageStore } from "./glossary-import-page-store";

const wide: GlossaryImportInspection = {
  layout: "wide",
  columns: [
    {
      header: "en_us",
      sample: ["cart"],
      suggestion: { kind: "locale", value: "en-US" },
      exact: true,
    },
    { header: "French", sample: ["panier"], suggestion: null, exact: false },
    { header: "Owner", sample: ["Ada"], suggestion: null, exact: false },
  ],
  locales: ["en-US"],
  sourceLocale: "en-US",
  availableLocales: ["en-US", "fr-FR"],
};

function createStore(inspection: GlossaryImportInspection | null = wide) {
  const store = new GlossaryImportPageStore("acme", "glossary-1");
  if (inspection) {
    store.finishUpload(store.beginUpload(), {
      reportId: "run-1",
      filename: "terms.csv",
      inspection,
    });
  }
  return store;
}

describe("GlossaryImportPageStore", () => {
  it("starts from the suggested columns and leaves unmatched ones out of the import", () => {
    const store = createStore();
    expect(store.unmatchedColumns).toEqual(["French", "Owner"]);
    expect(store.canPreview).toBe(true);

    store.setColumnTarget("French", { kind: "locale", value: "fr-FR" });
    expect(store.unmatchedColumns).toEqual(["Owner"]);
    expect(store.columnMapping).toEqual({
      en_us: { kind: "locale", value: "en-US" },
      French: { kind: "locale", value: "fr-FR" },
      Owner: { kind: "ignore" },
    });
  });

  it("needs a column for the source language", () => {
    const store = createStore();
    store.setColumnTarget("en_us", { kind: "ignore" });
    expect(store.missesSourceLanguage).toBe(true);
    expect(store.canPreview).toBe(false);

    store.setColumnTarget("French", { kind: "locale", value: "en-us" });
    expect(store.canPreview).toBe(true);
  });

  it("finds the column that already holds a language", () => {
    const store = createStore();
    expect(store.columnUsing({ kind: "locale", value: "en-US" }, "French")).toBe("en_us");
    expect(store.columnUsing({ kind: "locale", value: "en-US" }, "en_us")).toBeNull();

    store.setColumnTarget("Owner", { kind: "ignore" });
    expect(store.columnUsing({ kind: "ignore" }, "French")).toBeNull();
  });

  it("sends no mapping for files that name their own languages", () => {
    const store = createStore({ ...wide, layout: "tbx", columns: [] });
    expect(store.needsMapping).toBe(false);
    expect(store.columnMapping).toBeUndefined();
    expect(store.canPreview).toBe(true);
  });

  it("ignores an upload that finishes after another file was chosen", () => {
    const store = createStore(null);
    const first = store.beginUpload();
    const second = store.beginUpload();
    store.finishUpload(first, { reportId: "run-1", filename: "old.csv", inspection: wide });
    expect(store.upload).toBeNull();

    store.finishUpload(second, { reportId: "run-2", filename: "new.csv", inspection: wide });
    expect(store.upload?.reportId).toBe("run-2");
  });

  it("previews a TMS glossary once one is picked", () => {
    const store = createStore(null);
    store.setSource("tms");
    expect(store.canPreview).toBe(false);
    store.setTmsGlossaryId("crowdin-7");
    store.setMode("update");
    store.setDeduplicate(false);
    expect(store.canPreview).toBe(true);
    expect(store.previewOptions).toEqual({
      mode: "preview",
      previewForMode: "update",
      deduplicate: false,
    });
  });
});
