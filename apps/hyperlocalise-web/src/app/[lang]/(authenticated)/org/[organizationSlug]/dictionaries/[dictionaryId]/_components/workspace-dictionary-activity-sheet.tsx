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
import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  DICTIONARY_ACTIVITY_EVENTS,
  DictionaryActivitySheet,
  type DictionaryActivityFilter,
} from "@/packages/dictionaries/editing-dictionaries/dictionary-activity-sheet";
import { dictionaryActivityMessages as messages } from "@/packages/dictionaries/editing-dictionaries/dictionary-activity-sheet.messages";

const PAGE_SIZE = 30;

/** Loads a dictionary's activity while the sheet is open. */
export function WorkspaceDictionaryActivitySheet({
  open,
  onOpenChange,
  organizationSlug,
  dictionaryId,
  dictionaryName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  dictionaryId: string;
  dictionaryName: string;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const [filter, setFilter] = useState<DictionaryActivityFilter>("all");

  const activity = useInfiniteQuery({
    queryKey: ["dictionary-activity", organizationSlug, dictionaryId, filter],
    enabled: open,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      try {
        return await client.activityLog.list(organizationSlug, {
          targetKind: "dictionary",
          targetId: dictionaryId,
          eventTypes: DICTIONARY_ACTIVITY_EVENTS[filter],
          limit: PAGE_SIZE,
          ...(pageParam ? { cursor: pageParam } : {}),
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)), {
          cause: error,
        });
      }
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

  const hiddenAfter = activityHiddenAfterDays(activity.data?.pages);

  return (
    <DictionaryActivitySheet
      open={open}
      onOpenChange={onOpenChange}
      dictionaryName={dictionaryName}
      filter={filter}
      onFilterChange={setFilter}
      events={activity.data?.pages.flatMap((page) => page.activityLogs) ?? []}
      isLoading={activity.isLoading}
      loadError={
        activity.isError
          ? { message: activity.error.message, onRetry: () => void activity.refetch() }
          : null
      }
      hasMore={activity.hasNextPage}
      isLoadingMore={activity.isFetchingNextPage}
      onLoadMore={() => void activity.fetchNextPage()}
      olderNotice={
        hiddenAfter === null ? undefined : (
          <PlanHistoryLimit organizationSlug={organizationSlug} days={hiddenAfter} />
        )
      }
    />
  );
}
