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

import { GlossaryDetailPageStore, parseGlossaryDetailTab } from "./glossary-detail-page-store";

function createStore() {
  return new GlossaryDetailPageStore("acme", "glo_1");
}

describe("GlossaryDetailPageStore", () => {
  it("builds glossary and concept hrefs from the route ids", () => {
    const store = createStore();
    expect(store.glossaryHref).toBe("/org/acme/glossaries/glo_1");
    expect(store.conceptHref("con_1")).toBe("/org/acme/glossaries/glo_1/concepts/con_1");
  });

  it("opens export on the filtered scope when filters are active", () => {
    const store = createStore();
    store.concepts.setSearch("checkout");
    store.openExportDialog();
    expect(store.exportDialogOpen).toBe(true);
    expect(store.exportScope).toBe("filtered");

    store.setExportFormat("csv");
    expect(store.buildCompleteExportInput()).toEqual({ format: "csv", scope: "complete" });
    expect(store.buildFilteredExportInput()).toEqual({
      format: "csv",
      scope: "filtered",
      locales: [],
      search: "checkout",
      modifiedFrom: undefined,
      linguisticStatus: undefined,
      partOfSpeech: undefined,
      termType: undefined,
      gender: undefined,
      createdByUserId: undefined,
    });
  });

  it("exports the locale picked in the Filter menu, but not the term status", () => {
    const store = createStore();
    store.concepts.setUsageStatus("forbidden");
    expect(store.canExportFiltered).toBe(false);
    store.concepts.toggleFilter("locale", "fr-FR");
    expect(store.canExportFiltered).toBe(true);
    expect(store.filteredExportLocales).toEqual(["fr-FR"]);
    store.concepts.clearAllFilters();
    expect(store.canExportFiltered).toBe(false);
  });

  it("keeps the open tab in the address and falls back to Concepts", () => {
    const store = new GlossaryDetailPageStore("acme", "glossary-1");
    expect(store.tabHref("concepts")).toBe("/org/acme/glossaries/glossary-1");
    expect(store.tabHref("proposals")).toBe("/org/acme/glossaries/glossary-1?tab=proposals");
    expect(parseGlossaryDetailTab("settings")).toBe("settings");
    expect(parseGlossaryDetailTab("nope")).toBe("concepts");
    expect(parseGlossaryDetailTab(null)).toBe("concepts");
  });
});
