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
export const SEARCH_DATE_RANGES = [
  "last_7_days",
  "last_28_days",
  "last_3_months",
  "last_6_months",
  "last_12_months",
] as const;

export type SearchDateRange = (typeof SEARCH_DATE_RANGES)[number];

export type SearchFigures = {
  clicks: number;
  impressions: number;
  /** The share of impressions that were clicked, from 0 to 1. */
  ctr: number;
  /** The average position, where 1 is the best. */
  position: number;
};

/** What Google Search Console says about a domain, or why it says nothing. */
export type SearchPerformance = {
  status:
    | "ready"
    | "disconnected"
    | "unconfigured"
    | "needs_reauthorization"
    | "no_property"
    | "sample";
  siteUrl: string | null;
  totals: SearchFigures;
  series: readonly (SearchFigures & { date: string })[];
  queries: readonly (SearchFigures & { query: string })[];
  pages: readonly (SearchFigures & { page: string })[];
};

/** What Google knows about one page. */
export type PageInspection = {
  indexStatusResult?: {
    verdict?: string;
    coverageState?: string;
    indexingState?: string;
    lastCrawlTime?: string;
    googleCanonical?: string;
  };
  inspectionResultLink?: string;
};
