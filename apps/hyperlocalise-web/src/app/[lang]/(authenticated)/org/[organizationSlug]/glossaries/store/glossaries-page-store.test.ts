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

import {
  CROWDIN_GLOSSARIES_DEFAULT_ORDER,
  crowdinGlossariesOrder,
  GlossariesPageStore,
} from "./glossaries-page-store";

describe("GlossariesPageStore", () => {
  it("counts search and each filter, and clears them together", () => {
    const store = new GlossariesPageStore("acme");

    expect(store.hasActiveFilters).toBe(false);
    expect(store.activeFilterCount).toBe(0);

    store.setSearchQuery("  brand  ");
    store.setFilter("locale", "fr-FR");
    store.setFilter("source", "native");
    expect(store.filters).toEqual({
      searchQuery: "  brand  ",
      projectId: null,
      locale: "fr-FR",
      source: "native",
    });
    expect(store.hasActiveFilters).toBe(true);
    expect(store.activeFilterCount).toBe(3);

    store.clearFilters();
    expect(store.filters).toEqual({
      searchQuery: "",
      projectId: null,
      locale: null,
      source: null,
    });
    expect(store.hasActiveFilters).toBe(false);
  });

  it("keeps the sort and search when the external project picker resets", () => {
    const store = new GlossariesPageStore("acme");
    store.setSort("name_asc");
    store.setSelectedExternalProjectId("ext_1");
    store.setSearchQuery("legal");

    store.resetExternalProjectSelection();
    expect(store.selectedExternalProjectId).toBe("");
    expect(store.sort).toBe("name_asc");
    expect(store.searchQuery).toBe("legal");
  });

  it("falls back to Crowdin's default order for sorts it does not have", () => {
    expect(crowdinGlossariesOrder("name_desc")).toBe("name desc");
    expect(crowdinGlossariesOrder("updated_desc")).toBe(CROWDIN_GLOSSARIES_DEFAULT_ORDER);
  });

  it("tracks create-dialog chrome and resets after a successful submit", () => {
    const store = new GlossariesPageStore("acme");

    store.setCreateDialogOpen(true);
    store.setCreateForm({
      name: "Legal terms",
      description: "Contract language",
      sourceLocale: "fr-FR",
      projectIds: ["project_docs"],
    });
    store.setCreateErrors({ name: "Name is required" });
    expect(store.createDialogOpen).toBe(true);

    store.setCreateDialogOpen(false);
    expect(store.createDialogOpen).toBe(false);
    expect(store.createErrors).toEqual({});
    expect(store.createForm.name).toBe("Legal terms");

    store.setCreateDialogOpen(true);
    store.setCreateErrors({ projectIds: "Select a project" });
    store.resetCreateDialog();
    expect(store.createDialogOpen).toBe(false);
    expect(store.createForm).toEqual({
      name: "",
      description: "",
      sourceLocale: "en-US",
      projectIds: [],
    });
    expect(store.createErrors).toEqual({});
  });
});
