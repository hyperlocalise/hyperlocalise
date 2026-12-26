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
import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { MemorySourceTotals } from "@/lib/go-svc/go-svc-client.types";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import type { ExternalTmsProviderKind } from "@/lib/providers/credentials/organization-external-tms-provider-credentials";
import type { TmsProviderLiveTranslationMemory } from "@/lib/providers/jobs/tms-provider-live";

import type { MemoryLibraryFilters } from "@/packages/memories/browsing-memories/memory-list";

import {
  addLiveMemoriesToTotals,
  filterLiveMemories,
  localesNamed,
  memoryLibraryProject,
  storedMemoriesQuery,
} from "./memory-library";
import {
  buildProjectIdByExternalKey,
  mapLiveTmsProviderMemoryToListRow,
  mapMemoryToListRow,
  mapTmsAccountMemoryToListRow,
  type ApiMemory,
} from "./memory-list-rows";
import { translationMemoriesPageContentMessages as messages } from "./translation-memories-page-content.messages";

const MEMORIES_PAGE_SIZE = 100;
const SEARCH_DELAY_MS = 250;
/** Reading the whole TMS account takes many requests to it, so a refocus does not repeat them. */
const TMS_ACCOUNT_STALE_TIME_MS = 60_000;

type Projects = Parameters<typeof memoryLibraryProject>[1] &
  Parameters<typeof buildProjectIdByExternalKey>[0];

/** The text once the person pauses typing. Clearing it counts at once. */
function useSettledSearch(search: string) {
  const [settled, setSettled] = useState(search);
  useEffect(() => {
    const timeout = window.setTimeout(() => setSettled(search), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [search]);
  return search.trim() ? settled : "";
}

/**
 * The memories that match the filters, how many each source has, and the totals of the library.
 *
 * go-svc filters and counts what Hyperlocalise stores. With a `liveProvider`, the memories of the TMS
 * are read from it instead: from its whole account, or from one project when the filters name one.
 */
export function useMemoryLibrary({
  organizationSlug,
  filters: currentFilters,
  projects,
  liveProvider,
  nativeOnly = false,
  ready,
}: {
  organizationSlug: string;
  filters: MemoryLibraryFilters;
  projects: Projects;
  liveProvider: ExternalTmsProviderKind | null;
  /** Leaves what is stored of a TMS out of the totals too, for a workspace without access to one. */
  nativeOnly?: boolean;
  /** False until it is known whether a TMS is read live. */
  ready: boolean;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const searchQuery = useSettledSearch(currentFilters.searchQuery);
  const filters = useMemo(
    () => ({ ...currentFilters, searchQuery }),
    [currentFilters, searchQuery],
  );
  const live = liveProvider !== null;

  const searchLocales = useMemo(
    () => localesNamed(searchQuery, (locale) => formatLocaleDisplayName(intl, locale)),
    [intl, searchQuery],
  );
  const project = useMemo(
    () => memoryLibraryProject(filters, projects, liveProvider),
    [filters, liveProvider, projects],
  );

  /** What go-svc or the TMS answered, or our own words when nothing did. */
  const loadError = (error: unknown, message: typeof messages.loadMemoriesFailed) => {
    const status = error instanceof GoSvcClientError ? (error.status ?? 0) : 0;
    return new Error(goSvcErrorMessage(error, intl.formatMessage(message, { status })), {
      cause: error,
    });
  };

  // A TMS project that no workspace project is linked to can only have memories of the TMS.
  const storedCanMatch = project === null || project.projectId !== null;
  const storedQueryParams = storedMemoriesQuery(filters, {
    projectId: project?.projectId ?? null,
    searchLocales,
    live,
  });
  const storedQuery = useInfiniteQuery({
    queryKey: ["translation-memories", organizationSlug, "library", storedQueryParams],
    enabled: ready && storedCanMatch,
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam, signal }) =>
      goSvcClient.memory
        .list(
          organizationSlug,
          { ...storedQueryParams, limit: MEMORIES_PAGE_SIZE, offset: pageParam },
          { signal },
        )
        .catch((error: unknown) => {
          throw loadError(error, messages.loadMemoriesFailed);
        }),
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((count, page) => count + page.memories.length, 0);
      return lastPage.memories.length > 0 && loaded < lastPage.total ? loaded : undefined;
    },
  });

  const accountQuery = useQuery({
    queryKey: ["tms-account-translation-memories", organizationSlug, liveProvider],
    enabled: live,
    staleTime: TMS_ACCOUNT_STALE_TIME_MS,
    queryFn: async ({ signal }) => {
      try {
        const { memories } = await goSvcClient.tms.listAccountTranslationMemories(
          organizationSlug,
          { signal },
        );
        return memories;
      } catch (error) {
        // Some providers only list the memories of one project.
        if (error instanceof GoSvcClientError && error.code === "tms_provider_unsupported") {
          return null;
        }
        throw loadError(error, messages.loadProviderMemoriesFailed);
      }
    },
  });

  const externalProjectId = project?.externalProjectId ?? null;
  const tmsProjectQuery = useQuery({
    queryKey: ["translation-memories", organizationSlug, "live", externalProjectId, liveProvider],
    enabled: live && externalProjectId !== null,
    queryFn: async ({ signal }) => {
      try {
        const body =
          await goSvcClient.tms.listTranslationMemories<TmsProviderLiveTranslationMemory>(
            organizationSlug,
            externalProjectId!,
            { signal },
          );
        return body.translationMemories;
      } catch (error) {
        throw loadError(error, messages.loadProviderMemoriesFailed);
      }
    },
  });

  const totalsQuery = useQuery({
    queryKey: ["translation-memories", organizationSlug, "totals", live || nativeOnly],
    enabled: ready,
    queryFn: async ({ signal }) => {
      const source = live || nativeOnly ? ({ source: "native" } as const) : {};
      return (await goSvcClient.memory.totals(organizationSlug, source, { signal })).totals;
    },
  });

  const storedRows = useMemo(() => {
    const projectIdByExternalKey = buildProjectIdByExternalKey(projects);
    return (storedQuery.data?.pages ?? []).flatMap((page) =>
      page.memories.map((memory) =>
        mapMemoryToListRow(memory as ApiMemory, projectIdByExternalKey, intl),
      ),
    );
  }, [intl, projects, storedQuery.data?.pages]);

  // Of a project, of the whole account, or of nothing when the chosen project is not in the TMS.
  const liveQuery = !live
    ? null
    : externalProjectId !== null
      ? tmsProjectQuery
      : project === null
        ? accountQuery
        : null;
  const liveRows = useMemo(() => {
    if (!liveProvider) return [];
    const rows =
      externalProjectId !== null
        ? (tmsProjectQuery.data ?? []).map((memory) =>
            mapLiveTmsProviderMemoryToListRow(memory, liveProvider, intl),
          )
        : project === null
          ? (accountQuery.data ?? []).map((memory) =>
              mapTmsAccountMemoryToListRow(memory, liveProvider, intl),
            )
          : [];
    return filterLiveMemories(rows, filters, searchLocales);
  }, [
    accountQuery.data,
    externalProjectId,
    filters,
    intl,
    liveProvider,
    project,
    searchLocales,
    tmsProjectQuery.data,
  ]);

  const showStored = storedCanMatch && !(live && filters.sourceFilter === "external_tms");
  const showLive = liveQuery !== null && filters.sourceFilter !== "native";
  const memories = [...(showStored ? storedRows : []), ...(showLive ? liveRows : [])];

  const storedCounts = storedCanMatch
    ? storedQuery.data?.pages[0]?.sourceTotals
    : { native: 0, external_tms: 0 };
  const liveCount = liveQuery === null ? 0 : liveQuery.isSuccess ? liveRows.length : undefined;
  /** How many memories match in each source, as far as that is known. */
  const sourceCounts: Partial<MemorySourceTotals> = {
    native: storedCounts?.native,
    external_tms: live ? liveCount : storedCounts?.external_tms,
  };

  const storedPending = showStored && (!ready || storedQuery.isPending);
  const livePending = showLive && liveQuery.isPending;
  // The previous rows stay while other filters load, unless there were none to keep.
  const isLoading =
    storedPending ||
    (memories.length === 0 && (livePending || (showStored && storedQuery.isPlaceholderData)));
  const error =
    (showStored ? storedQuery.error : null) ??
    (showLive ? (liveQuery.error as Error | null) : null);

  const totals = !totalsQuery.data
    ? undefined
    : live && accountQuery.data
      ? addLiveMemoriesToTotals(
          totalsQuery.data,
          accountQuery.data.map((memory) => ({ segmentCount: memory.segmentCount ?? null })),
        )
      : totalsQuery.data;

  return {
    memories,
    sourceCounts,
    query: {
      isLoading: isLoading && !error,
      isError: error !== null,
      isSuccess: !isLoading && error === null,
      error,
      refetch: () => {
        if (storedQuery.isError) void storedQuery.refetch();
        if (liveQuery?.isError) void liveQuery.refetch();
      },
    },
    hasMore: (showStored && storedQuery.hasNextPage) || livePending,
    isLoadingMore: storedQuery.isFetchingNextPage || livePending,
    loadMore: () => void storedQuery.fetchNextPage(),
    totals: {
      data: totals,
      isLoading: totalsQuery.isPending || (live && accountQuery.isPending),
      isError: totalsQuery.isError,
      refetch: () => void totalsQuery.refetch(),
      /** The TMS did not list its account, so the totals are those of the workspace only. */
      leavesOutProvider: live && !accountQuery.data,
    },
    /** The TMS lists memories by project only, and none is chosen. */
    needsTmsProject: showLive && liveQuery === accountQuery && accountQuery.data === null,
  };
}

export type MemoryLibrary = ReturnType<typeof useMemoryLibrary>;
