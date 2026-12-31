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
import { useEffect, useMemo, useState } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import type { GlossaryHistoryPageResponse } from "@/lib/glossary/glossary-api.schema";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { saveGoSvcDownload } from "@/lib/go-svc/save-go-svc-download";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { GlossaryActivityFeed } from "@/packages/glossaries/tracking-glossary-changes/glossary-activity-feed";
import { glossaryActivityFeedMessages as feedMessages } from "@/packages/glossaries/tracking-glossary-changes/glossary-activity-feed.messages";
import { glossaryActivityMessages as messages } from "@/packages/glossaries/tracking-glossary-changes/glossary-changes.messages";
import { useGlossaryActivityFilters } from "@/packages/glossaries/tracking-glossary-changes/use-glossary-activity-filters";

import {
  isInvalidGlossaryHistoryCursorError,
  isUnavailableGlossaryHistoryError,
  toGlossaryHistoryError,
} from "./glossary-history-error";

const PAGE_SIZE = 50;

/** `GlossaryActivityFeed` with the changes of one glossary. */
export function WorkspaceGlossaryActivityFeed({
  organizationSlug,
  glossaryId,
}: {
  organizationSlug: string;
  glossaryId: string;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const { client: goSvcClient } = useGoSvcClient();
  const activityFilters = useGlossaryActivityFilters();
  const [paginationEpoch, setPaginationEpoch] = useState(0);
  const [restarted, setRestarted] = useState(false);
  const glossaryHref = `/org/${organizationSlug}/glossaries/${glossaryId}`;

  const filters = { topLevel: true, ...activityFilters.query };
  const filterKey = JSON.stringify(filters);

  const historyQuery = useInfiniteQuery({
    queryKey: ["glossary-history", organizationSlug, glossaryId, filterKey, paginationEpoch],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      try {
        return (await goSvcClient.glossary.concepts.history(
          organizationSlug,
          glossaryId,
          { ...filters, limit: PAGE_SIZE, ...(pageParam ? { cursor: pageParam } : {}) },
          { signal },
        )) as unknown as GlossaryHistoryPageResponse;
      } catch (error) {
        throw toGlossaryHistoryError(error, intl.formatMessage(feedMessages.errorTitle));
      }
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

  const actorsQuery = useQuery({
    queryKey: ["glossary-history-actors", organizationSlug, glossaryId],
    queryFn: ({ signal }) =>
      goSvcClient.glossary.concepts.historyActors(organizationSlug, glossaryId, { signal }),
    retry: false,
  });
  const exportLog = useMutation({
    onMutate: failure.clear,
    mutationFn: () =>
      goSvcClient.glossary.concepts.historyExport(organizationSlug, glossaryId, filters),
    onSuccess: (file) => saveGoSvcDownload(file, "glossary-activity.csv"),
    onError: (error) => {
      const title = intl.formatMessage(messages.exportFailed);
      failure.show(title, goSvcErrorMessage(error, title));
    },
  });

  const invalidCursor = isInvalidGlossaryHistoryCursorError(historyQuery.error);
  useEffect(() => {
    if (!invalidCursor) return;
    setRestarted(true);
    setPaginationEpoch((epoch) => epoch + 1);
  }, [invalidCursor]);

  useEffect(() => {
    setRestarted(false);
  }, [filterKey]);

  const events = useMemo(
    () => historyQuery.data?.pages.flatMap((page) => page.events) ?? [],
    [historyQuery.data?.pages],
  );
  const failedStatus = isUnavailableGlossaryHistoryError(historyQuery.error)
    ? "unavailable"
    : "failed";

  return (
    <GlossaryActivityFeed
      filters={activityFilters}
      actors={actorsQuery.data?.actors ?? []}
      actorsLoading={actorsQuery.isPending}
      events={events}
      status={
        historyQuery.isPending || invalidCursor
          ? "loading"
          : historyQuery.isError
            ? failedStatus
            : "ready"
      }
      restarted={restarted}
      onRetry={() => void historyQuery.refetch()}
      hasMore={historyQuery.hasNextPage}
      loadingMore={historyQuery.isFetchingNextPage}
      onLoadMore={() => void historyQuery.fetchNextPage()}
      exporting={exportLog.isPending}
      exportFailure={failure.notice}
      onExport={() => exportLog.mutate()}
      links={{
        importReport: (runId) => (
          <OrgNavLink href={`${glossaryHref}/imports/${encodeURIComponent(runId)}`} />
        ),
        concept: (conceptId) => <OrgNavLink href={`${glossaryHref}/concepts/${conceptId}`} />,
      }}
    />
  );
}
