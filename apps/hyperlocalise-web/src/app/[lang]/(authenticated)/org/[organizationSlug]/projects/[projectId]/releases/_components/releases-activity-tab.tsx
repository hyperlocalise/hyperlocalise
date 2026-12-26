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

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useIntl } from "react-intl";

import { buildHyperlabPath, buildProjectPath } from "@/components/app-shell/navigation-config";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { displayTimeZone } from "@/lib/time-zone/calendar-day";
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
export function ReleasesActivityTab({ organizationSlug, projectId }: DistributionsScope) {
  const intl = useIntl();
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
  if (!query.data || (query.isError && !query.isFetchNextPageError)) {
    return <ReleasesLoadState query={query} />;
  }

  const { pages } = query.data;
  return (
    <ReleaseActivity
      entries={pages.flatMap((page) => page.activity)}
      people={pages[0]?.people ?? []}
      distributions={distributions}
      showsExperiments={pages[0]?.experimentsIncluded ?? false}
      filters={filters}
      timeZone={displayTimeZone(intl)}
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
      renderEntryLink={({ entry, className, children }) => (
        <Link href={entryHref(scope, entry)} className={className}>
          {children}
        </Link>
      )}
      onFiltersChange={setFilters}
    />
  );
}
