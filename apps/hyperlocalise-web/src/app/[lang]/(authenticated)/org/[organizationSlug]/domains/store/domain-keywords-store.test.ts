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

import { getResearchPrototypeCatalog } from "@/lib/domains/research-prototype";

import { DomainKeywordsStore } from "./domain-keywords-store";

const catalog = getResearchPrototypeCatalog("hyperlocalise-com")!;
const [first, second] = catalog.keywords;
const idea = { ...first!, id: "idea", keyword: "expanded keyword" };

describe("DomainKeywordsStore", () => {
  it("filters, selects, and resets against the catalog", () => {
    const store = new DomainKeywordsStore({ activeId: second!.id });

    store.setQuery(first!.keyword);
    store.commitLocalSearch(catalog);
    expect(store.search).toBe(first!.keyword);
    expect(store.active(catalog, false)?.id).toBe(first!.id);

    store.toggleSelected(first!.id, true);
    expect(store.selectedRows(catalog, false)).toHaveLength(1);

    store.patchFilter("minVolume", "999999");
    expect(store.activeFilterCount).toBe(1);
    expect(store.rows(catalog, false)).toHaveLength(0);

    store.reset();
    expect(store.query).toBe("");
    expect(store.search).toBe("");
    expect(store.activeFilterCount).toBe(0);
    expect(store.selected).toEqual([]);
    expect(store.active(catalog, false)?.id).toBe(second!.id);
  });

  it("shows ideas until they are saved, then the catalog again", () => {
    const store = new DomainKeywordsStore();
    store.toggleSelected(first!.id, true);
    store.startExpanding();
    store.finishExpanding({ seedKeyword: "seed", ideas: [idea] });

    expect(store.isExpanding).toBe(false);
    expect(store.sourceKeywords(catalog)).toEqual([idea]);
    expect(store.active(catalog, true)?.id).toBe("idea");
    expect(store.selected).toEqual([]);

    store.showSavedKeywords();
    expect(store.sourceKeywords(catalog)).toEqual(catalog.keywords);
  });

  it("keeps the list when expanding fails", () => {
    const store = new DomainKeywordsStore();
    store.finishExpanding({ seedKeyword: "seed", ideas: [idea] });
    store.startExpanding();
    store.finishExpanding();

    expect(store.sourceKeywords(catalog)).toEqual([idea]);
  });

  it("takes live results only for the keyword it is loading", () => {
    const store = new DomainKeywordsStore();
    store.startLoadingSerp(first!.id);
    store.startLoadingSerp(second!.id);
    store.finishLoadingSerp(first!.id, []);
    expect(store.isLoadingSerp).toBe(true);

    const results = Object.values(catalog.serpByKeywordId).flat().slice(0, 1);
    store.finishLoadingSerp(second!.id, results);
    expect(store.isLoadingSerp).toBe(false);
    expect(store.serpResults(catalog, true)).toEqual(results);

    store.showKeyword(first!.id);
    expect(store.serpResults(catalog, true)).toEqual(catalog.serpByKeywordId[first!.id] ?? []);
  });
});
