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

import {
  getResearchPrototypeCatalog,
  type KeywordIdea,
  type SerpResult,
} from "@/lib/domains/research-prototype";

import { DomainKeywordsController, type DomainKeywordsApi } from "./domain-keywords-controller";
import { DomainKeywordsStore } from "./domain-keywords-store";

const prototype = getResearchPrototypeCatalog("hyperlocalise-com")!;
const catalog = { ...prototype, serpByKeywordId: {} };
const [first, second] = catalog.keywords;
const [resultA, resultB] = Object.values(prototype.serpByKeywordId).flat();

function idea(keyword: string): KeywordIdea {
  return { ...first!, id: keyword, keyword };
}

function setup(overrides: Partial<DomainKeywordsApi> | null = {}) {
  const store = new DomainKeywordsStore();
  const api = overrides && {
    expandKeywords: vi.fn(async () => ({ ideas: [idea("idea")], capturedAt: "2026-01-01" })),
    inspectSerp: vi.fn(async () => ({ results: [resultA!] })),
    saveKeywords: vi.fn(async () => {}),
    trackRanks: vi.fn(async () => {}),
    reloadResearch: vi.fn(async () => {}),
    ...overrides,
  };
  const events = {
    onExpanded: vi.fn(),
    onExpandFailed: vi.fn(),
    onSerpFailed: vi.fn(),
    onSaved: vi.fn(),
    onSaveFailed: vi.fn(),
  };
  return {
    store,
    api,
    events,
    controller: new DomainKeywordsController(store, { api, ...events }),
  };
}

describe("DomainKeywordsController", () => {
  it("expands the query and loads the first idea's search results", async () => {
    const { store, api, events, controller } = setup();
    store.setQuery("  seed ");
    await controller.search(catalog);

    expect(api!.expandKeywords).toHaveBeenCalledWith(
      { seedKeyword: "seed", marketId: catalog.market.id },
      { signal: expect.any(AbortSignal) },
    );
    expect(store.sourceKeywords(catalog).map((row) => row.id)).toEqual(["idea"]);
    expect(store.serpResults(catalog, true)).toEqual([resultA]);
    expect(events.onExpanded).toHaveBeenCalledTimes(1);
    expect(api!.reloadResearch).toHaveBeenCalledTimes(1);
  });

  it("filters what a preview domain has", async () => {
    const { store, events, controller } = setup(null);
    store.setQuery(first!.keyword);
    await controller.search(catalog);
    expect(store.search).toBe(first!.keyword);

    await controller.showKeyword(catalog, second!);
    expect(store.activeId).toBe(second!.id);
    expect(store.isLoadingSerp).toBe(false);

    store.toggleSelected(first!.id, true);
    await controller.saveSelected(catalog, "keywords");
    expect(store.selected).toEqual([]);
    expect(events.onSaved).toHaveBeenCalledWith("keywords", 1);
  });

  it("keeps the newest search when an older one answers later", async () => {
    const older = Promise.withResolvers<{ ideas: KeywordIdea[] }>();
    const { store, events, controller } = setup({
      expandKeywords: ({ seedKeyword }) =>
        seedKeyword === "old" ? older.promise : Promise.resolve({ ideas: [idea("new idea")] }),
    });
    store.setQuery("old");
    const first = controller.search(catalog);
    store.setQuery("new");
    await controller.search(catalog);
    older.resolve({ ideas: [idea("old idea")] });
    await first;

    expect(store.expansion?.seedKeyword).toBe("new");
    expect(events.onExpanded).toHaveBeenCalledTimes(1);
  });

  it("keeps the newest keyword when an older one answers later", async () => {
    const older = Promise.withResolvers<{ results: SerpResult[] }>();
    const { store, controller } = setup({
      inspectSerp: ({ keyword }) =>
        keyword === first!.keyword ? older.promise : Promise.resolve({ results: [resultB!] }),
    });
    const loading = controller.showKeyword(catalog, first!);
    await controller.showKeyword(catalog, second!);
    older.resolve({ results: [resultA!] });
    await loading;

    expect(store.activeId).toBe(second!.id);
    expect(store.serpResults(catalog, true)).toEqual([resultB]);
  });

  it("uses the catalog's search results without a request", async () => {
    const { store, api, controller } = setup();
    await controller.showKeyword(
      { ...catalog, serpByKeywordId: { [first!.id]: [resultB!] } },
      first!,
    );
    expect(api!.inspectSerp).not.toHaveBeenCalled();
    expect(store.activeId).toBe(first!.id);
  });

  it("reports failures and stops loading", async () => {
    const offline = new Error("offline");
    const { store, events, controller } = setup({
      expandKeywords: () => Promise.reject(offline),
      inspectSerp: () => Promise.reject(offline),
      trackRanks: () => Promise.reject(offline),
    });
    store.setQuery("seed");
    await controller.search(catalog);
    expect(events.onExpandFailed).toHaveBeenCalledWith(offline);
    expect(store.isExpanding).toBe(false);

    await controller.showKeyword(catalog, first!);
    expect(events.onSerpFailed).toHaveBeenCalledWith(offline);
    expect(store.isLoadingSerp).toBe(false);

    store.toggleSelected(first!.id, true);
    await controller.saveSelected(catalog, "ranks");
    expect(events.onSaveFailed).toHaveBeenCalledWith("ranks", offline);
    expect(store.isSaving).toBe(false);
    expect(store.selected).toEqual([first!.id]);
  });

  it("saves ideas with the query they came from", async () => {
    const { store, api, events, controller } = setup();
    store.setQuery("seed");
    await controller.search(catalog);
    store.toggleSelected("idea", true);
    const saving = controller.saveSelected(catalog, "keywords");
    expect(store.isSaving).toBe(true);
    await saving;

    expect(api!.saveKeywords).toHaveBeenCalledWith({
      marketId: catalog.market.id,
      seedKeyword: "seed",
      capturedAt: "2026-01-01",
      keywords: [expect.objectContaining({ keyword: "idea" })],
    });
    expect(store.expansion).toBeNull();
    expect(events.onSaved).toHaveBeenCalledWith("keywords", 1);
  });

  it("drops answers after a reset, and reports nothing", async () => {
    const answer = Promise.withResolvers<{ ideas: KeywordIdea[] }>();
    const { store, events, controller } = setup({ expandKeywords: () => answer.promise });
    store.setQuery("seed");
    const searching = controller.search(catalog);
    controller.reset();
    expect(store.isExpanding).toBe(false);
    answer.reject(new Error("aborted"));
    await searching;

    expect(store.expansion).toBeNull();
    expect(events.onExpandFailed).not.toHaveBeenCalled();
  });
});
