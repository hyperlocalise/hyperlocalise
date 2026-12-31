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

import { useState, type ReactNode } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useSearchParams } from "next/navigation";

import { buildHyperlabPath, buildProjectPath } from "@/components/app-shell/navigation-config";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import {
  EMPTY_ACTIVITY_FILTERS,
  type ReleaseActivityEntry,
  type ReleaseActivityFilters,
} from "@/packages/releases/tracking-activity/release-activity";
import { ReleaseActivity } from "@/packages/releases/tracking-activity/release-activity-feed";

import { useOtaDistributionsQuery, type DistributionsScope } from "./distributions-api";
import { useReleaseActivityQuery } from "./release-history-api";
import { ReleasesLoadState } from "./releases-load-state";
import {
  ACTIVITY_DISTRIBUTION_SEARCH_PARAM,
  distributionLocationSearch,
} from "./releases-overview-model";

function entryHref(
  { organizationSlug, projectId }: DistributionsScope,
  entry: ReleaseActivityEntry,
) {
  const releasesPath = buildProjectPath(organizationSlug, projectId, "releases");
  switch (entry.category) {
    case "publishing":
      return `${releasesPath}${distributionLocationSearch({
        distributionId: entry.distribution.id,
        view: "history",
        releaseId: entry.release.id,
      })}`;
    case "distributions":
      return `${releasesPath}${distributionLocationSearch({
        distributionId: entry.distribution.id,
        view: "overview",
        releaseId: null,
      })}`;
    case "experiments":
      return buildHyperlabPath(organizationSlug, `experiments/${entry.experiment.id}`);
    default:
      return assertNever(entry);
  }
}

/** What happened to this project's releases, newest first, with links to each thing. */
export function ReleasesActivityTab({
  organizationSlug,
  projectId,
  views,
}: DistributionsScope & { views?: ReactNode }) {
  const searchParams = useSearchParams();
  const [filters, setFilters] = useState<ReleaseActivityFilters>(() => ({
    ...EMPTY_ACTIVITY_FILTERS,
    distributionId: searchParams.get(ACTIVITY_DISTRIBUTION_SEARCH_PARAM) || null,
  }));
  const scope = { organizationSlug, projectId };
  const query = useReleaseActivityQuery(scope, filters);
  // Only for the filter's choices: the feed works without them.
  const distributions = useOtaDistributionsQuery(organizationSlug, projectId).data?.distributions;

  // A failed older page keeps the entries already on screen.
  const isReady = query.data && (!query.isError || query.isFetchNextPageError);
  const pages = query.data?.pages ?? [];
  return (
    <ReleaseActivity
      views={views}
      instead={isReady ? undefined : <ReleasesLoadState query={query} />}
      entries={pages.flatMap((page) => page.activity)}
      people={pages[0]?.people ?? []}
      distributions={distributions}
      showsExperiments={pages[0]?.experimentsIncluded ?? false}
      filters={filters}
      isRefreshing={query.isPlaceholderData}
      older={
        query.hasNextPage
          ? {
              isLoading: query.isFetchingNextPage,
              hasFailed: query.isFetchNextPageError,
              onLoad: () => void query.fetchNextPage(),
            }
          : null
      }
      entryLink={(entry) => <OrgNavLink href={entryHref(scope, entry)} />}
      onFiltersChange={setFilters}
    />
  );
}
