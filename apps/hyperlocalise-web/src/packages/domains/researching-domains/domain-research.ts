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
/** An AI assistant that is asked about the brand. */
export type AiEngine = "chatgpt" | "claude" | "gemini" | "perplexity";

export type BrandCompetitor = {
  id: string;
  name: string;
  mentions: number;
  sentiment: "positive" | "mixed" | "negative";
};

export type PromptAnswer = {
  engine: AiEngine;
  mentioned: boolean;
  excerpt: string;
};

/** What a domain ranks for in one market. */
export type DomainRankings = {
  topKeywords: readonly {
    keyword: string;
    position?: number;
    volume: number;
    /** Estimated visits. */
    etv: number;
  }[];
  topPages: readonly { page: string; keywordCount: number; etv: number }[];
};
