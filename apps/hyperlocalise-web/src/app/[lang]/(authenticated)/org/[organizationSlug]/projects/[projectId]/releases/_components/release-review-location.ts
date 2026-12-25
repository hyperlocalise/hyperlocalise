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
import {
  ALL_REVIEW_LOCALES,
  REVIEW_CHANGE_FILTERS,
  type ReviewChangeFilter,
  type ReviewFilters,
} from "@/packages/releases/reviewing-releases/release-review";

/** Search params that keep the open review and its filters across a trip to the Content Editor. */
export const REVIEW_SEARCH_PARAMS = {
  distribution: "review",
  locale: "reviewLocale",
  change: "reviewChange",
  query: "reviewQuery",
} as const;

export function parseReviewChangeFilter(value: string | null): ReviewChangeFilter {
  return REVIEW_CHANGE_FILTERS.find((filter) => filter === value) ?? "all";
}

export function readReviewState(params: URLSearchParams): {
  distributionId: string | null;
  filters: ReviewFilters;
} {
  return {
    distributionId: params.get(REVIEW_SEARCH_PARAMS.distribution) || null,
    filters: {
      locale: params.get(REVIEW_SEARCH_PARAMS.locale) || ALL_REVIEW_LOCALES,
      change: parseReviewChangeFilter(params.get(REVIEW_SEARCH_PARAMS.change)),
      query: params.get(REVIEW_SEARCH_PARAMS.query) ?? "",
    },
  };
}

/** Writes the review state into `params`; a closed review clears every review param. */
export function writeReviewState(
  params: URLSearchParams,
  distributionId: string | null,
  filters: ReviewFilters,
) {
  for (const name of Object.values(REVIEW_SEARCH_PARAMS)) {
    params.delete(name);
  }
  if (!distributionId) {
    return;
  }
  params.set(REVIEW_SEARCH_PARAMS.distribution, distributionId);
  if (filters.locale !== ALL_REVIEW_LOCALES) {
    params.set(REVIEW_SEARCH_PARAMS.locale, filters.locale);
  }
  if (filters.change !== "all") {
    params.set(REVIEW_SEARCH_PARAMS.change, filters.change);
  }
  if (filters.query.trim() !== "") {
    params.set(REVIEW_SEARCH_PARAMS.query, filters.query);
  }
}
