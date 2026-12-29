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
"use client";

import type { Distribution } from "@/packages/releases/browsing-distributions/distribution";
import {
  ReleaseComparison,
  ReleaseNotFound,
} from "@/packages/releases/comparing-releases/release-comparison";
import type { ReleaseHistoryFilters } from "@/packages/releases/comparing-releases/release-comparisons";
import { ReleaseHistory } from "@/packages/releases/comparing-releases/release-history";

import type { DistributionsScope } from "./distributions-api";
import { useReleaseComparisonQuery, useReleaseHistoryQuery } from "./release-history-api";
import { ReleasesLoadState } from "./releases-load-state";

export function WorkspaceReleaseHistory({
  scope,
  distributionId,
  filters,
  onFiltersChange,
  onOpenRelease,
}: {
  scope: DistributionsScope;
  distributionId: string;
  /** Held by the caller, so they survive opening a comparison. */
  filters: ReleaseHistoryFilters;
  onFiltersChange: (filters: ReleaseHistoryFilters) => void;
  onOpenRelease: (releaseId: string) => void;
}) {
  const query = useReleaseHistoryQuery(scope, distributionId, filters);
  if ((query.isError && !query.isFetchNextPageError) || !query.data) {
    return <ReleasesLoadState query={query} />;
  }
  const { pages } = query.data;
  const latest = pages.at(-1)!;
  return (
    <ReleaseHistory
      history={{
        releases: pages.flatMap(({ releases }) => releases),
        total: latest.total,
        publishers: latest.publishers,
      }}
      isRefreshing={query.isPlaceholderData}
      filters={filters}
      onFiltersChange={onFiltersChange}
      onShowMore={query.hasNextPage ? () => void query.fetchNextPage() : undefined}
      isLoadingMore={query.isFetchingNextPage}
      onOpenRelease={onOpenRelease}
    />
  );
}

export function WorkspaceReleaseComparison({
  scope,
  distribution,
  releaseId,
  onBack,
}: {
  scope: DistributionsScope;
  distribution: Distribution;
  releaseId: string;
  onBack: () => void;
}) {
  const query = useReleaseComparisonQuery(scope, distribution.id, releaseId);
  return (
    <ReleaseComparison
      distribution={distribution}
      comparison={query.isError ? undefined : query.data}
      instead={<ReleasesLoadState query={query} notFound={<ReleaseNotFound onBack={onBack} />} />}
      onBack={onBack}
    />
  );
}
