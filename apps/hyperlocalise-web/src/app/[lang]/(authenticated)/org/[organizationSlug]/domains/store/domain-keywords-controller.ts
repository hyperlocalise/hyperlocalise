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
import type {
  DomainResearchCatalog,
  KeywordIdea,
  SerpResult,
} from "@/lib/domains/research-prototype";

import type { DomainKeywordsStore } from "./domain-keywords-store";

type KeywordsToSave = {
  marketId: string;
  seedKeyword?: string;
  capturedAt?: string;
  keywords: Omit<KeywordIdea, "id" | "marketId">[];
};

/** The requests of a linked domain. A preview domain has none. */
export type DomainKeywordsApi = {
  expandKeywords: (
    input: { seedKeyword: string; marketId: string },
    options: { signal: AbortSignal },
  ) => Promise<{ ideas: KeywordIdea[]; capturedAt?: string }>;
  inspectSerp: (
    input: { keyword: string; marketId: string },
    options: { signal: AbortSignal },
  ) => Promise<{ results: SerpResult[] }>;
  saveKeywords: (input: KeywordsToSave) => Promise<unknown>;
  trackRanks: (input: Pick<KeywordsToSave, "marketId" | "keywords">) => Promise<unknown>;
  /** Loads the domain's research again after a request changed it. */
  reloadResearch: () => Promise<unknown>;
};

export type DomainKeywordsPorts = {
  api: DomainKeywordsApi | null;
  onExpanded: () => void;
  onExpandFailed: (error: unknown) => void;
  onSerpFailed: (error: unknown) => void;
  onSaved: (destination: KeywordDestination, count: number) => void;
  onSaveFailed: (destination: KeywordDestination, error: unknown) => void;
};

export type KeywordDestination = "keywords" | "ranks";

/** Runs the keyword screen's requests. A newer search or keyword replaces the one before it. */
export class DomainKeywordsController {
  private expandRequest: AbortController | null = null;
  private serpRequest: AbortController | null = null;

  constructor(
    private readonly store: DomainKeywordsStore,
    private ports: DomainKeywordsPorts,
  ) {}

  configure(ports: DomainKeywordsPorts) {
    this.ports = ports;
  }

  /** Expands the typed query into ideas. A preview domain filters what it has. */
  async search(catalog: DomainResearchCatalog) {
    const { store } = this;
    const { api } = this.ports;
    const seedKeyword = store.query.trim();
    if (!api || !seedKeyword) {
      store.commitLocalSearch(catalog);
      return;
    }
    this.expandRequest?.abort();
    const { signal } = (this.expandRequest = new AbortController());
    store.startExpanding();
    try {
      const { ideas, capturedAt } = await api.expandKeywords(
        { seedKeyword, marketId: catalog.market.id },
        { signal },
      );
      if (signal.aborted) {
        return;
      }
      store.finishExpanding({ seedKeyword, capturedAt, ideas });
      this.ports.onExpanded();
      if (ideas[0]) {
        await this.showKeyword(catalog, ideas[0]);
      }
    } catch (error) {
      if (!signal.aborted) {
        store.finishExpanding();
        this.ports.onExpandFailed(error);
      }
    }
  }

  /** Shows a keyword, and loads its search results when the catalog has none. */
  async showKeyword(catalog: DomainResearchCatalog, keyword: KeywordIdea) {
    const { store } = this;
    const { api } = this.ports;
    this.serpRequest?.abort();
    if (!api || catalog.serpByKeywordId[keyword.id]?.length) {
      store.showKeyword(keyword.id);
      return;
    }
    const { signal } = (this.serpRequest = new AbortController());
    store.startLoadingSerp(keyword.id);
    try {
      const { results } = await api.inspectSerp(
        { keyword: keyword.keyword, marketId: catalog.market.id },
        { signal },
      );
      if (signal.aborted) {
        return;
      }
      store.finishLoadingSerp(keyword.id, results);
      await api.reloadResearch();
    } catch (error) {
      if (!signal.aborted) {
        store.finishLoadingSerp(keyword.id, null);
        this.ports.onSerpFailed(error);
      }
    }
  }

  /** Saves the selected keywords to the domain, or sends them to rank tracking. */
  async saveSelected(catalog: DomainResearchCatalog, destination: KeywordDestination) {
    const { store } = this;
    const { api } = this.ports;
    if (!api) {
      const { length } = store.selectedRows(catalog, false);
      store.clearSelection();
      this.ports.onSaved(destination, length);
      return;
    }
    const marketId = catalog.market.id;
    const keywords = store.selectedRows(catalog, true).map((row) => ({
      keyword: row.keyword,
      volume: row.volume,
      kd: row.kd,
      cpc: row.cpc,
      competition: row.competition,
      monthlySearches: row.monthlySearches,
      capturedAt: row.capturedAt,
      intent: row.intent,
    }));
    store.startSaving();
    try {
      if (destination === "keywords") {
        await api.saveKeywords({
          marketId,
          seedKeyword: store.expansion?.seedKeyword,
          capturedAt: store.expansion?.capturedAt,
          keywords,
        });
      } else {
        await api.trackRanks({ marketId, keywords });
      }
      store.showSavedKeywords();
      await api.reloadResearch();
      this.ports.onSaved(destination, keywords.length);
    } catch (error) {
      this.ports.onSaveFailed(destination, error);
    } finally {
      store.finishSaving();
    }
  }

  reset() {
    this.dispose();
    this.store.reset();
  }

  /** Drops the answers still on their way. A save goes on, so its result is still reported. */
  dispose() {
    this.expandRequest?.abort();
    this.serpRequest?.abort();
  }
}
