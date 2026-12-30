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

import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import type { Distribution } from "@/packages/releases/browsing-distributions/distribution";
import {
  ReleaseComparison,
  ReleaseNotFound,
} from "@/packages/releases/comparing-releases/release-comparison";
import type { ReleaseHistoryFilters } from "@/packages/releases/comparing-releases/release-comparisons";
import { releaseHistoryMessages as messages } from "@/packages/releases/comparing-releases/release-history.messages";
import { ReleaseHistory } from "@/packages/releases/comparing-releases/release-history";

import type { DistributionsScope } from "./distributions-api";
import { useReleaseComparisonQuery, useReleaseHistoryQuery } from "./release-history-api";
import { ReleasesLoadState } from "./releases-load-state";

export function WorkspaceReleaseHistory({
  scope,
  distributionId,
  filters,
  onFiltersChange,
  actions,
  onOpenRelease,
}: {
  scope: DistributionsScope;
  distributionId: string;
  /** Held by the caller, so they survive opening a comparison. */
  filters: ReleaseHistoryFilters;
  onFiltersChange: (filters: ReleaseHistoryFilters) => void;
  /** After the filters. */
  actions?: ReactNode;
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
      actions={actions}
      onOpenRelease={onOpenRelease}
    />
  );
}

export function WorkspaceReleaseComparison({
  scope,
  distribution,
  releaseId,
  renderPath,
  onBack,
}: {
  scope: DistributionsScope;
  distribution: Distribution;
  releaseId: string;
  /** Puts the page in the path, by the name of the release once it is known. */
  renderPath: (page: string) => ReactNode;
  onBack: () => void;
}) {
  const intl = useIntl();
  const query = useReleaseComparisonQuery(scope, distribution.id, releaseId);
  const release = query.data?.release;
  return (
    <>
      {renderPath(
        intl.formatMessage(
          release ? messages.releaseName : messages.releasePage,
          release ? { sequence: release.sequence } : undefined,
        ),
      )}
      <ReleaseComparison
        distribution={distribution}
        comparison={query.isError ? undefined : query.data}
        instead={<ReleasesLoadState query={query} notFound={<ReleaseNotFound onBack={onBack} />} />}
      />
    </>
  );
}
