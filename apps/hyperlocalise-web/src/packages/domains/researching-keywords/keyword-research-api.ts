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
import type { KeywordIdea, SerpResult } from "./keyword-idea";

type KeywordsToSave = {
  marketId: string;
  seedKeyword?: string;
  capturedAt?: string;
  keywords: Omit<KeywordIdea, "id" | "marketId">[];
};

/** The requests of a linked domain. A preview domain has none. */
export type KeywordResearchApi = {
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
