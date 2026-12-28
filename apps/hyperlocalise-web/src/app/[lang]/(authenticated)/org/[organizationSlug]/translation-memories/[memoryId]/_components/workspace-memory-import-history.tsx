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
import { useEffect, useEffectEvent, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { useInfiniteQuery } from "@tanstack/react-query";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { MemoryImportHistory } from "@/packages/memories/tracking-imports/memory-import-history";
import { isMemoryImportActive } from "@/packages/memories/tracking-imports/memory-import-status";

import {
  MEMORY_HISTORY_PARAM,
  memoryImportAttemptsQueryKey,
  memoryImportReportHref,
} from "./memory-import-attempts";

const PAGE_SIZE = 20;

/** Loads the import and export history of a memory. */
export function WorkspaceMemoryImportHistory({
  organizationSlug,
  memoryId,
  open,
  onOpenChange,
}: {
  organizationSlug: string;
  memoryId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { client, loading } = useGoSvcClient();
  const requested = useSearchParams()?.get(MEMORY_HISTORY_PARAM) === "1";
  const openRequested = useEffectEvent(() => onOpenChange(true));
  useEffect(() => {
    if (!requested) return;
    // Taken out of the address, so a reload or Back does not open the history again.
    const url = new URL(window.location.href);
    url.searchParams.delete(MEMORY_HISTORY_PARAM);
    window.history.replaceState(null, "", url.toString());
    openRequested();
  }, [requested]);
  const attemptsQuery = useInfiniteQuery({
    queryKey: memoryImportAttemptsQueryKey(organizationSlug, memoryId),
    enabled: open && !loading,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      client.memory.importAttempts.list(
        organizationSlug,
        memoryId,
        {
          limit: PAGE_SIZE,
          ...(pageParam ? { cursor: pageParam } : {}),
        },
        { signal },
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    refetchInterval: (query) =>
      query.state.data?.pages.some((page) =>
        page.memoryImportAttempts.some((attempt) => isMemoryImportActive(attempt.status)),
      )
        ? 3_000
        : false,
  });
  const attempts = useMemo(
    () => attemptsQuery.data?.pages.flatMap((page) => page.memoryImportAttempts) ?? null,
    [attemptsQuery.data?.pages],
  );
  const { error } = attemptsQuery;
  const isUnauthorized =
    error instanceof GoSvcClientError &&
    error.status !== null &&
    [401, 403, 404].includes(error.status);

  return (
    <MemoryImportHistory
      open={open}
      attempts={loading ? null : attempts}
      failure={
        loading || !attemptsQuery.isError ? null : isUnauthorized ? "unauthorized" : "failed"
      }
      hasMore={attemptsQuery.hasNextPage}
      isLoadingMore={attemptsQuery.isFetchingNextPage}
      renderReportLink={(attempt) => (
        <OrgNavLink href={memoryImportReportHref(organizationSlug, memoryId, attempt.id)} />
      )}
      onRetry={() => void attemptsQuery.refetch()}
      onLoadMore={() => void attemptsQuery.fetchNextPage()}
      onClose={() => onOpenChange(false)}
    />
  );
}
