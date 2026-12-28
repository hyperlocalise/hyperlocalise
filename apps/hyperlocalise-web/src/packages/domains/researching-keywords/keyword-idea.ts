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
export type KeywordIntent = "informational" | "commercial" | "transactional" | "navigational";

export type KeywordIdea = {
  id: string;
  keyword: string;
  /** Average monthly searches. */
  volume: number;
  /** How hard it is to rank for, from 0 to 100. */
  kd: number;
  cpc: number;
  intent: KeywordIntent;
  /** Competition for ads, from 0 to 1. */
  competition?: number;
  monthlySearches?: { month: string; volume: number }[];
  capturedAt?: string;
};

export type SerpResult = {
  position: number;
  title: string;
  url: string;
  snippet: string;
  /** The result is the researched domain itself. */
  isOwn?: boolean;
};

/** What is known about a domain's keywords in one market. */
export type KeywordCatalog = {
  domain: { domainKey: string };
  market: { id: string };
  keywords: KeywordIdea[];
  serpByKeywordId: Record<string, SerpResult[]>;
  cpcCurrency: string;
};
