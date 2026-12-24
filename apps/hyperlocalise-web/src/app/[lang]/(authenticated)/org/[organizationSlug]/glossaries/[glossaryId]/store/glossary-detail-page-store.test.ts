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

import { describe, expect, it, vi } from "vite-plus/test";

import {
  EMPTY_CONCEPT_FILTERS,
  GlossaryDetailPageStore,
  parseGlossaryDetailTab,
} from "./glossary-detail-page-store";

function createStore() {
  return new GlossaryDetailPageStore("acme", "glo_1");
}

describe("GlossaryDetailPageStore", () => {
  it("builds glossary and concept hrefs from the route ids", () => {
    const store = createStore();
    expect(store.glossaryHref).toBe("/org/acme/glossaries/glo_1");
    expect(store.conceptHref("con_1")).toBe("/org/acme/glossaries/glo_1/concepts/con_1");
  });

  it("resets pagination when search or sort changes", () => {
    const store = createStore();
    store.goToNextConceptPage("cursor-2");
    expect(store.conceptCursor).toBe("cursor-2");

    store.setConceptSearch("checkout");
    expect(store.conceptSearch).toBe("checkout");
    expect(store.conceptCursor).toBeUndefined();
    expect(store.conceptCursorStack).toEqual([]);

    store.goToNextConceptPage("cursor-2");
    store.toggleConceptSort();
    expect(store.conceptSort).toBe("desc");
    expect(store.conceptCursor).toBeUndefined();
  });

  it("opens a saved view on the first page, with its period counted from now", () => {
    const store = createStore();
    store.goToNextConceptPage("cursor-2");
    store.openConceptListState({
      search: "checkout",
      usageStatus: "deprecated",
      filters: { ...EMPTY_CONCEPT_FILTERS, modified: "7d" },
      sort: "desc",
    });
    expect(store.conceptCursor).toBeUndefined();
    expect(store.conceptModifiedFrom).toBeDefined();
    expect(store.activeFilterCount).toBe(3);

    store.openConceptListState({ ...store.conceptListState, filters: EMPTY_CONCEPT_FILTERS });
    expect(store.conceptModifiedFrom).toBeUndefined();
  });

  it("walks concept pages forward and back", () => {
    const store = createStore();
    store.goToNextConceptPage("page-2");
    store.goToNextConceptPage("page-3");
    expect(store.conceptCursor).toBe("page-3");
    expect(store.conceptCursorStack).toEqual(["", "page-2"]);

    store.goToPreviousConceptPage();
    expect(store.conceptCursor).toBe("page-2");
    store.goToPreviousConceptPage();
    expect(store.conceptCursor).toBeUndefined();
    store.goToPreviousConceptPage();
    expect(store.conceptCursor).toBeUndefined();
  });

  it("applies each filter as it is picked, and counts the ones that are on", () => {
    vi.useFakeTimers({ now: Date.parse("2026-10-17T00:00:00.000Z") });
    const store = createStore();
    store.goToNextConceptPage("page-2");
    store.toggleConceptFilter("locale", "fr-FR");
    expect(store.conceptCursor).toBeUndefined();
    store.toggleConceptFilter("modified", "24h");
    store.toggleConceptFilter("linguisticStatus", "preferred");
    expect(store.conceptFilters).toEqual({
      ...EMPTY_CONCEPT_FILTERS,
      locale: "fr-FR",
      modified: "24h",
      linguisticStatus: "preferred",
    });
    expect(store.conceptModifiedFrom).toBe("2026-10-16T00:00:00.000Z");
    expect(store.activeMenuFilterCount).toBe(3);
    expect(store.canExportFiltered).toBe(true);
    expect(store.filteredExportLocales).toEqual(["fr-FR"]);

    store.setConceptSearch("pay");
    expect(store.activeFilterCount).toBe(4);

    store.clearAllConceptFilters();
    expect(store.conceptSearch).toBe("");
    expect(store.conceptFilters).toEqual(EMPTY_CONCEPT_FILTERS);
    expect(store.conceptModifiedFrom).toBeUndefined();
    expect(store.activeFilterCount).toBe(0);
    expect(store.canExportFiltered).toBe(false);
    vi.useRealTimers();
  });

  it("takes a filter off when its value is picked again or its chip is removed", () => {
    const store = createStore();
    store.toggleConceptFilter("partOfSpeech", "noun");
    store.toggleConceptFilter("partOfSpeech", "verb");
    expect(store.conceptFilters.partOfSpeech).toBe("verb");
    store.toggleConceptFilter("partOfSpeech", "verb");
    expect(store.conceptFilters.partOfSpeech).toBe("");

    store.toggleConceptFilter("modified", "7d");
    store.clearConceptFilter("modified");
    expect(store.conceptModifiedFrom).toBeUndefined();
  });

  it("opens export on the filtered scope when filters are active", () => {
    const store = createStore();
    store.setConceptSearch("checkout");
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

  it("tracks name-draft save eligibility and escape revert", () => {
    const store = createStore();
    store.syncNameDraft("Brand terms");
    expect(store.canSaveName("Brand terms")).toBe(false);

    store.setNameDraft("  Brand glossary  ");
    expect(store.trimmedNameDraft()).toBe("Brand glossary");
    expect(store.canSaveName("Brand terms")).toBe(true);

    store.revertNameDraft("Brand terms");
    expect(store.nameDraft).toBe("Brand terms");
    expect(store.consumeSkipNameBlurSave()).toBe(true);
    expect(store.consumeSkipNameBlurSave()).toBe(false);
  });

  it("shows the first target languages until someone picks their own", () => {
    const store = createStore();
    const targets = ["fr-FR", "de-DE", "es-ES", "ja-JP"];
    expect(store.visibleTargetLocales(targets)).toEqual(["fr-FR", "de-DE", "es-ES"]);

    store.toggleTargetLocale("de-DE", targets);
    expect(store.visibleTargetLocales(targets)).toEqual(["fr-FR", "es-ES"]);

    store.toggleTargetLocale("ja-JP", targets);
    expect(store.visibleTargetLocales(targets)).toEqual(["fr-FR", "es-ES", "ja-JP"]);
  });

  it("filters by term status as an active filter that filtered export ignores", () => {
    const store = createStore();
    store.goToNextConceptPage("cursor-2");

    store.setConceptUsageStatus("forbidden");
    expect(store.conceptCursor).toBeUndefined();
    expect(store.activeFilterCount).toBe(1);
    expect(store.canExportFiltered).toBe(false);

    store.clearAllConceptFilters();
    expect(store.conceptUsageStatus).toBe("");
  });

  it("selects concepts on one page and clears the selection when the page changes", () => {
    const store = createStore();
    store.toggleConceptSelected("con_1");
    expect(store.isConceptSelected("con_1")).toBe(true);

    store.togglePageSelected(["con_1", "con_2"]);
    expect(store.selectedConceptCount).toBe(2);
    store.togglePageSelected(["con_1", "con_2"]);
    expect(store.selectedConceptCount).toBe(0);

    store.togglePageSelected(["con_1", "con_2"]);
    store.goToNextConceptPage("cursor-2");
    expect(store.selectedConceptCount).toBe(0);
    expect(store.conceptPageOffset).toBe(1);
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
