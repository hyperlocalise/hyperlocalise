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
import { useInfiniteQuery } from "@tanstack/react-query";

import { PlanHistoryLimit } from "@/components/billing/plan-button";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { translationQaCheckLabel } from "@/lib/qa/map-finding-to-format-check";
import { CheckHistory } from "@/packages/content-editor/viewing-check-history/check-history-list";

import { qaHistoryQueryKey } from "./content-editor-qa-history-query-key";

const QA_HISTORY_PAGE_SIZE = "20";
const QA_HISTORY_STALE_MS = 60_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only native strings have a translation key id the history endpoint can look up. */
export function canShowQaHistory(segmentId: string) {
  return UUID_PATTERN.test(segmentId);
}

/** The checks of a string in one language, loaded a page at a time. */
export function ContentEditorQaHistory({
  organizationSlug,
  projectId,
  translationKeyId,
  targetLocale,
}: {
  organizationSlug: string;
  projectId: string;
  translationKeyId: string;
  targetLocale: string;
}) {
  const { client: goSvcClient } = useGoSvcClient();
  const historyQuery = useInfiniteQuery({
    queryKey: qaHistoryQueryKey(organizationSlug, projectId, translationKeyId, targetLocale),
    initialPageParam: undefined as string | undefined,
    staleTime: QA_HISTORY_STALE_MS,
    queryFn: async ({ pageParam, signal }) => {
      const { history } = await goSvcClient.qaReport.project.segmentHistory(
        organizationSlug,
        projectId,
        translationKeyId,
        { locale: targetLocale, cursor: pageParam, limit: QA_HISTORY_PAGE_SIZE },
        { signal },
      );
      return history;
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const limitedPage = historyQuery.data?.pages.find((page) => page.olderHidden);

  return (
    <CheckHistory
      history={{
        pages: historyQuery.data?.pages,
        isPending: historyQuery.isPending,
        isError: historyQuery.isError,
        hasMore: historyQuery.hasNextPage,
        isLoadingMore: historyQuery.isFetchingNextPage,
        onLoadMore: () => void historyQuery.fetchNextPage(),
        onRetry: () => void historyQuery.refetch(),
      }}
      olderNotice={
        limitedPage?.historyDays ? (
          <PlanHistoryLimit organizationSlug={organizationSlug} days={limitedPage.historyDays} />
        ) : null
      }
      checkLabel={translationQaCheckLabel}
    />
  );
}
