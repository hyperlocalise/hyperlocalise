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
import { describe, expect, it, vi } from "vite-plus/test";

import { ConceptListStore, EMPTY_CONCEPT_FILTERS } from "./concept-list-store";

describe("ConceptListStore", () => {
  it("resets pagination when search or sort changes", () => {
    const store = new ConceptListStore();
    store.goToNextPage("cursor-2");
    expect(store.cursor).toBe("cursor-2");

    store.setSearch("checkout");
    expect(store.search).toBe("checkout");
    expect(store.cursor).toBeUndefined();
    expect(store.cursorStack).toEqual([]);

    store.goToNextPage("cursor-2");
    store.setSort({ columnId: "review", descending: false });
    expect(store.sort.columnId).toBe("review");
    expect(store.cursor).toBeUndefined();
  });

  it("opens a saved view on the first page, with its period counted from now", () => {
    const store = new ConceptListStore();
    store.goToNextPage("cursor-2");
    store.openListState({
      search: "checkout",
      usageStatus: "deprecated",
      filters: { ...EMPTY_CONCEPT_FILTERS, modified: "7d" },
      sort: { columnId: "source", descending: true },
    });
    expect(store.cursor).toBeUndefined();
    expect(store.modifiedFrom).toBeDefined();
    expect(store.activeFilterCount).toBe(3);

    store.openListState({ ...store.listState, filters: EMPTY_CONCEPT_FILTERS });
    expect(store.modifiedFrom).toBeUndefined();
  });

  it("walks concept pages forward and back", () => {
    const store = new ConceptListStore();
    store.goToNextPage("page-2");
    store.goToNextPage("page-3");
    expect(store.cursor).toBe("page-3");
    expect(store.cursorStack).toEqual(["", "page-2"]);

    store.goToPreviousPage();
    expect(store.cursor).toBe("page-2");
    store.goToPreviousPage();
    expect(store.cursor).toBeUndefined();
    store.goToPreviousPage();
    expect(store.cursor).toBeUndefined();
  });

  it("applies each filter as it is picked, and counts the ones that are on", () => {
    vi.useFakeTimers({ now: Date.parse("2026-10-17T00:00:00.000Z") });
    const store = new ConceptListStore();
    store.goToNextPage("page-2");
    store.toggleFilter("locale", "fr-FR");
    expect(store.cursor).toBeUndefined();
    store.toggleFilter("modified", "24h");
    store.toggleFilter("linguisticStatus", "preferred");
    expect(store.filters).toEqual({
      ...EMPTY_CONCEPT_FILTERS,
      locale: "fr-FR",
      modified: "24h",
      linguisticStatus: "preferred",
    });
    expect(store.modifiedFrom).toBe("2026-10-16T00:00:00.000Z");
    expect(store.activeMenuFilterCount).toBe(3);

    store.setSearch("pay");
    expect(store.activeFilterCount).toBe(4);

    store.clearAllFilters();
    expect(store.search).toBe("");
    expect(store.filters).toEqual(EMPTY_CONCEPT_FILTERS);
    expect(store.modifiedFrom).toBeUndefined();
    expect(store.activeFilterCount).toBe(0);
    vi.useRealTimers();
  });

  it("takes a filter off when its value is picked again or its chip is removed", () => {
    const store = new ConceptListStore();
    store.toggleFilter("partOfSpeech", "noun");
    store.toggleFilter("partOfSpeech", "verb");
    expect(store.filters.partOfSpeech).toBe("verb");
    store.toggleFilter("partOfSpeech", "verb");
    expect(store.filters.partOfSpeech).toBe("");

    store.toggleFilter("modified", "7d");
    store.clearFilter("modified");
    expect(store.modifiedFrom).toBeUndefined();
  });

  it("shows the first target languages until someone picks their own", () => {
    const store = new ConceptListStore();
    const targets = ["fr-FR", "de-DE", "es-ES", "ja-JP"];
    expect(store.visibleTargetLocales(targets)).toEqual(["fr-FR", "de-DE", "es-ES"]);

    store.toggleTargetLocale("de-DE", targets);
    expect(store.visibleTargetLocales(targets)).toEqual(["fr-FR", "es-ES"]);

    store.toggleTargetLocale("ja-JP", targets);
    expect(store.visibleTargetLocales(targets)).toEqual(["fr-FR", "es-ES", "ja-JP"]);
  });

  it("filters by term status as an active filter outside the Filter menu", () => {
    const store = new ConceptListStore();
    store.goToNextPage("cursor-2");

    store.setUsageStatus("forbidden");
    expect(store.cursor).toBeUndefined();
    expect(store.activeFilterCount).toBe(1);
    expect(store.activeMenuFilterCount).toBe(0);

    store.clearAllFilters();
    expect(store.usageStatus).toBe("");
  });

  it("selects concepts on one page and clears the selection when the page changes", () => {
    const store = new ConceptListStore();
    store.toggleSelected("con_1");
    expect(store.isSelected("con_1")).toBe(true);

    store.togglePageSelected(["con_1", "con_2"]);
    expect(store.selectedCount).toBe(2);
    store.togglePageSelected(["con_1", "con_2"]);
    expect(store.selectedCount).toBe(0);

    store.togglePageSelected(["con_1", "con_2"]);
    store.goToNextPage("cursor-2");
    expect(store.selectedCount).toBe(0);
    expect(store.pageOffset).toBe(1);
  });
});
