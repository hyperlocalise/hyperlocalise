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
import type { ReleaseHistoryPosition } from "@/packages/releases/comparing-releases/release-comparisons";
import { ReleaseHistory } from "@/packages/releases/comparing-releases/release-history";

import type { DistributionsScope } from "./distributions-api";
import { useReleaseComparisonQuery, useReleaseHistoryQuery } from "./release-history-api";
import { ReleasesLoadState } from "./releases-load-state";

export function WorkspaceReleaseHistory({
  scope,
  distributionId,
  position,
  onPositionChange,
  onOpenRelease,
}: {
  scope: DistributionsScope;
  distributionId: string;
  /** Held by the caller, so it survives opening a comparison. */
  position: ReleaseHistoryPosition;
  onPositionChange: (position: ReleaseHistoryPosition) => void;
  onOpenRelease: (releaseId: string) => void;
}) {
  const { filters, cursors } = position;
  const query = useReleaseHistoryQuery(scope, distributionId, filters, cursors.at(-1) ?? null);
  if (query.isError || !query.data) {
    return <ReleasesLoadState query={query} />;
  }
  return (
    <ReleaseHistory
      page={query.data}
      isRefreshing={query.isPlaceholderData}
      position={position}
      onPositionChange={onPositionChange}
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
