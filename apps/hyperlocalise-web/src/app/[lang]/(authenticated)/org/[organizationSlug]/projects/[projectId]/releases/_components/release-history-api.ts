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
  keepPreviousData,
  type QueryClient,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import { useIntl } from "react-intl";

import type {
  OtaActivityPage,
  OtaReleaseComparison,
  OtaReleaseHistoryPage,
} from "@/lib/ota/release-history";
import { displayTimeZone } from "@/lib/time-zone/calendar-day";
import { LIST_PAGE_SIZE } from "@/components/ui/list-end";
import { dateRangeWindow } from "@/packages/releases/comparing-releases/date-range";
import type { ReleaseHistoryFilters } from "@/packages/releases/comparing-releases/release-comparisons";
import { releaseHistoryMessages as messages } from "@/packages/releases/comparing-releases/release-history.messages";
import type { ReleaseActivityFilters } from "@/packages/releases/tracking-activity/release-activity";
import { releasesActivityMessages } from "@/packages/releases/tracking-activity/releases-activity.messages";

import { deliveryQueryKey } from "./delivery-api";
import {
  distributionsApi,
  type DistributionsScope,
  isReleasesAccessDenied,
  otaDistributionsQueryKey,
  ReleasesLoadFailure,
} from "./distributions-api";

const ACTIVITY_PAGE_SIZE = 25;

function historyQueryKey(scope: DistributionsScope) {
  return ["ota-release-history", scope.organizationSlug, scope.projectId];
}

function activityQueryKey(scope: DistributionsScope) {
  return ["ota-release-activity", scope.organizationSlug, scope.projectId];
}

/** Everything a publish, move, rotation, revoke or edit changes on the Releases page. */
export async function invalidateReleaseData(queryClient: QueryClient, scope: DistributionsScope) {
  await Promise.all(
    [
      otaDistributionsQueryKey(scope.organizationSlug, scope.projectId),
      historyQueryKey(scope),
      activityQueryKey(scope),
      deliveryQueryKey(scope),
    ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  );
}

/** Access and missing-release answers do not change on a retry. */
function retryLoad(failureCount: number, error: Error) {
  return !isReleasesAccessDenied(error) && !isReleaseNotFound(error) && failureCount < 2;
}

export function isReleaseNotFound(error: unknown) {
  return error instanceof ReleasesLoadFailure && error.status === 404;
}

export function useReleaseHistoryQuery(
  scope: DistributionsScope,
  distributionId: string,
  filters: ReleaseHistoryFilters,
) {
  const intl = useIntl();
  const timeZone = displayTimeZone(intl);
  return useInfiniteQuery({
    queryKey: [...historyQueryKey(scope), distributionId, "list", filters, timeZone],
    retry: retryLoad,
    placeholderData: keepPreviousData,
    initialPageParam: null as number | null,
    getNextPageParam: (page: OtaReleaseHistoryPage) => page.nextCursor,
    queryFn: async ({ pageParam: cursor }): Promise<OtaReleaseHistoryPage> => {
      const response = await distributionsApi()[":distributionId"].releases.$get({
        param: { ...scope, distributionId },
        query: {
          limit: String(LIST_PAGE_SIZE),
          ...(cursor ? { cursor } : {}),
          ...(filters.publishedBy ? { publishedBy: filters.publishedBy } : {}),
          ...dateRangeWindow(filters.dates, timeZone),
        },
      });
      if (!response.ok) {
        throw new ReleasesLoadFailure(
          intl.formatMessage(messages.historyLoadFailed),
          response.status,
        );
      }
      return (await response.json()) as OtaReleaseHistoryPage;
    },
  });
}

/** The only query that makes the server read release files, so it runs when one is opened. */
export function useReleaseComparisonQuery(
  scope: DistributionsScope,
  distributionId: string,
  releaseId: string,
) {
  const intl = useIntl();
  return useQuery({
    queryKey: [...historyQueryKey(scope), distributionId, "comparison", releaseId],
    retry: retryLoad,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<OtaReleaseComparison> => {
      const response = await distributionsApi()[":distributionId"].releases[
        ":releaseId"
      ].comparison.$get({ param: { ...scope, distributionId, releaseId } });
      if (!response.ok) {
        throw new ReleasesLoadFailure(
          intl.formatMessage(messages.comparisonLoadFailed),
          response.status,
        );
      }
      return ((await response.json()) as { comparison: OtaReleaseComparison }).comparison;
    },
  });
}

type ActivityResponse = OtaActivityPage & {
  /** False when this member can't read experiment activity, so no filter offers it. */
  experimentsIncluded: boolean;
};

export function useReleaseActivityQuery(
  scope: DistributionsScope,
  filters: ReleaseActivityFilters,
) {
  const intl = useIntl();
  const timeZone = displayTimeZone(intl);
  return useInfiniteQuery({
    queryKey: [...activityQueryKey(scope), filters, timeZone],
    retry: retryLoad,
    placeholderData: keepPreviousData,
    initialPageParam: null as string | null,
    getNextPageParam: (page: ActivityResponse) => page.nextCursor,
    queryFn: async ({ pageParam }): Promise<ActivityResponse> => {
      const response = await distributionsApi().activity.$get({
        param: scope,
        query: {
          limit: String(ACTIVITY_PAGE_SIZE),
          ...(pageParam ? { cursor: pageParam } : {}),
          ...(filters.category !== "all" ? { category: filters.category } : {}),
          ...(filters.distributionId ? { distributionId: filters.distributionId } : {}),
          ...(filters.actorId ? { actor: filters.actorId } : {}),
          ...dateRangeWindow(filters.dates, timeZone),
        },
      });
      if (!response.ok) {
        throw new ReleasesLoadFailure(
          intl.formatMessage(releasesActivityMessages.activityLoadFailed),
          response.status,
        );
      }
      return (await response.json()) as ActivityResponse;
    },
  });
}
