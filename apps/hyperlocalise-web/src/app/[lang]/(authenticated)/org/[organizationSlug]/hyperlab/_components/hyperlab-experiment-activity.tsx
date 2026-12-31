"use client";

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
import { PlanHistoryLimit } from "@/components/billing/plan-button";
import { activityHiddenAfterDays } from "@/lib/activity-log/activity-history-limit";
import { useInfiniteQuery } from "@tanstack/react-query";

import { HyperlabExperimentActivity as ExperimentActivity } from "@/packages/hyperlab/editing-experiments/experiment-activity";
import type { ActivityLogItem } from "@/lib/go-svc/go-svc-client.types";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { ExperimentActivityEntry } from "@/packages/hyperlab/editing-experiments/experiment-activity";

import { hyperlabQueryKeys } from "./hyperlab-api";
import { loadedFrom } from "./hyperlab-queries";

const PAGE_SIZE = 25;

function entryOf(item: ActivityLogItem): ExperimentActivityEntry {
  const text = (value: unknown) => (typeof value === "string" ? value : undefined);
  return {
    id: item.id,
    createdAt: item.createdAt,
    eventType: item.eventType,
    actor: item.actor.displayName ? item.actor : null,
    part: text(item.payload.part),
    status: text(item.payload.status),
  };
}

export function HyperlabExperimentActivity({
  organizationSlug,
  experimentId,
}: {
  organizationSlug: string;
  experimentId: string;
}) {
  const { client } = useGoSvcClient();
  const activityQuery = useInfiniteQuery({
    queryKey: hyperlabQueryKeys.activity(organizationSlug, experimentId),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      client.activityLog.list(organizationSlug, {
        targetKind: "hyperlab_experiment",
        targetId: experimentId,
        range: "all",
        limit: PAGE_SIZE,
        cursor: pageParam,
      }),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: (count, error) =>
      !(error instanceof GoSvcClientError && error.status === 403) && count < 2,
  });

  const { error } = activityQuery;
  const hiddenAfter = activityHiddenAfterDays(activityQuery.data?.pages);
  return (
    <ExperimentActivity
      entries={{
        ...loadedFrom(activityQuery),
        data: activityQuery.data?.pages.flatMap((page) => page.activityLogs.map(entryOf)),
      }}
      isForbidden={error instanceof GoSvcClientError && error.status === 403}
      hasMore={activityQuery.hasNextPage}
      isLoadingMore={activityQuery.isFetchingNextPage}
      onLoadMore={() => void activityQuery.fetchNextPage()}
      olderNotice={
        hiddenAfter === null ? undefined : (
          <PlanHistoryLimit organizationSlug={organizationSlug} days={hiddenAfter} />
        )
      }
    />
  );
}
