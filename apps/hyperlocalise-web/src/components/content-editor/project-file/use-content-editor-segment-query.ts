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
import type { ContentEditorProjectSource } from "@/components/content-editor/shared/content-editor-native-project";
import { canUseGoSvcCat } from "@/components/content-editor/shared/content-editor-native-project";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { isCatDeferredToApp, isSearchPatternTooSlow } from "@/lib/go-svc/go-svc-error";
import { CAT_QUEUE_GC_TIME, installEditorCacheBudget } from "./content-editor-cache-budget";
import {
  hashKey,
  useInfiniteQuery,
  useQueryClient,
  type QueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { reaction } from "mobx";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useIntl } from "react-intl";

import type { ProjectFileCatTargetRow } from "@/api/routes/project/project.schema";
import type { ProjectFileContentEditorQueueFilter } from "@/lib/projects/content-editor/queue-filter-schema";
import type { ProjectFileContentEditorResponse } from "@/api/routes/project/project.schema";

import {
  isServerQueueFilter,
  type ContentEditorQueueFilter,
  type ContentEditorQueueSort,
} from "@/packages/content-editor/filtering-strings/queue-filter";
import { isSearchPattern } from "@/packages/content-editor/filtering-strings/search-pattern";
import type { NextUntranslatedLookup } from "@/components/content-editor/workspace/controllers/content-editor-navigation-controller";
import { mergeContentEditorQueuePages } from "@/components/content-editor/queue/merge-content-editor-queue-pages";
import {
  clampContentEditorSearch,
  parseCatWorkspaceQueueAdvancedParam,
  parseCatWorkspaceQueueFilterParam,
  parseCatWorkspaceQueueFilterQualifierParam,
  parseCatWorkspaceQueueSortParam,
  parseCatWorkspaceSearchParam,
} from "@/lib/projects/content-editor/content-editor-workspace-query-params";
import {
  advancedQueueTimeZoneParam,
  advancedQueueFilterRequestParam,
  type ContentEditorAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";

import {
  canReuseCatQueuePlaceholderData,
  defaultCatPageLimit,
  fetchProjectFileContentEditorQueuePage,
  projectFileCatBaseQueryKey,
  projectFileCatQueryKey,
  type ProjectFileContentEditorQueuePage,
  type ProjectFileContentEditorQueuePageParam,
} from "./project-file-content-editor-api";
import { livePollInterval, useProjectStatusChanges } from "@/lib/harmonia/use-project-status";
import {
  isSourceFileIngestInProgress,
  sourceFileIngestPollIntervalMs,
} from "@/lib/projects/files/source-file-ingest-state";
import { useContentEditorLiveReads } from "./live-sync/use-content-editor-live-reads";
import {
  canKeepRowsAfterError,
  useContentEditorSavedQueue,
} from "./live-sync/use-content-editor-saved-queue";
import {
  ContentEditorQueueSync,
  registerContentEditorQueueSync,
} from "./queue-sync/content-editor-queue-sync";

type ContentEditorFilePagination = NonNullable<
  ProjectFileContentEditorResponse["contentEditorFile"]["pagination"]
>;

/** Asks again as usual, except for a search that took too long: it only keeps the service busy. */
function retryUnlessTooSlow(queryClient: QueryClient) {
  return (failureCount: number, error: Error) => {
    if (isSearchPatternTooSlow(error)) return false;
    const usual = queryClient.getDefaultOptions().queries?.retry ?? 3;
    if (typeof usual === "function") return usual(failureCount, error);
    return typeof usual === "number" ? failureCount < usual : usual;
  };
}

/** How often a list that could not be read is asked for again while its rows stay on screen. */
const KEPT_ROWS_RETRY_MS = 30_000;

function useDebouncedValue<T>(value: T, delayMs: number) {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedValue(value), delayMs);
    return () => window.clearTimeout(timeout);
  }, [delayMs, value]);

  return debouncedValue;
}

/**
 * The search the list is read with. A half-typed regular expression is often no valid one, and the
 * list then stays as the last valid search left it.
 */
function useLastValidSearch(search: string, regex: boolean) {
  const isValid = useMemo(() => !regex || isSearchPattern(search), [regex, search]);
  const [last, setLast] = useState({ search: "", regex: false });
  if (isValid && (last.search !== search || last.regex !== regex)) {
    setLast({ search, regex });
  }
  return isValid ? { search, regex, isValid } : { ...last, isValid };
}

function toServerQueueFilter(
  filter: ContentEditorQueueFilter,
): ProjectFileContentEditorQueueFilter {
  return isServerQueueFilter(filter) ? filter : "all";
}

function queueStateFromInitials(input: {
  initialQueueFilter?: ContentEditorQueueFilter;
  initialQueueSort?: ContentEditorQueueSort;
  initialSearch?: string;
  initialQueueFilterQualifier?: string;
  initialQueueAdvanced?: ContentEditorAdvancedQueueFilter;
}) {
  return {
    search: input.initialSearch ?? "",
    queueFilter: input.initialQueueFilter ?? "all",
    queueSort: input.initialQueueSort ?? "file_order",
    queueFilterQualifier: input.initialQueueFilterQualifier,
    queueAdvanced: input.initialQueueAdvanced,
  } as const;
}

function queueStateFromLocationSearch(search: string) {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return {
    search: parseCatWorkspaceSearchParam(params.get("search")),
    queueFilter: parseCatWorkspaceQueueFilterParam(params.get("queueFilter")) ?? "all",
    queueSort: parseCatWorkspaceQueueSortParam(params.get("queueSort")) ?? "file_order",
    queueFilterQualifier: parseCatWorkspaceQueueFilterQualifierParam(
      params.get("queueFilterQualifier"),
    ),
    queueAdvanced: parseCatWorkspaceQueueAdvancedParam(params.get("queueAdvanced")),
  } as const;
}

function queueStateForNavigation(
  input: {
    initialQueueFilter?: ContentEditorQueueFilter;
    initialQueueSort?: ContentEditorQueueSort;
    initialSearch?: string;
    initialQueueFilterQualifier?: string;
    initialQueueAdvanced?: ContentEditorAdvancedQueueFilter;
  },
  locationSearch: string,
) {
  const initial = queueStateFromInitials(input);
  const fromUrl = queueStateFromLocationSearch(locationSearch);
  return {
    ...initial,
    queueFilterQualifier: fromUrl.queueFilterQualifier ?? initial.queueFilterQualifier,
    queueAdvanced: fromUrl.queueAdvanced ?? initial.queueAdvanced,
  };
}

export function useContentEditorSegmentQuery(input: {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
  targetLocale: string;
  enabled?: boolean;
  initialQueueFilter?: ContentEditorQueueFilter;
  initialQueueSort?: ContentEditorQueueSort;
  initialSearch?: string;
  initialQueueFilterQualifier?: string;
  initialQueueAdvanced?: ContentEditorAdvancedQueueFilter;
  pageLimit?: number;
  sourcePaths?: string | null;
  /** Native only: one row per identical source string. */
  grouped?: boolean;
  branch?: string | null;
  goSvcClient?: GoSvcClient;
  /** Receives the translations a go-svc page carries; asking for them needs this set. */
  onQueueTargets?: (targets: readonly ProjectFileCatTargetRow[]) => void;
  projectSource?: ContentEditorProjectSource | null;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const locationSearch = useSearchParams()?.toString() ?? "";
  installEditorCacheBudget(queryClient);
  const providerFallback = useRef(new Set<string>());
  const restoredQueue = queueStateForNavigation(input, locationSearch);
  const [search, setSearch] = useState(restoredQueue.search);
  const [queueFilter, setQueueFilter] = useState<ContentEditorQueueFilter>(
    restoredQueue.queueFilter,
  );
  const [queueSort, setQueueSort] = useState<ContentEditorQueueSort>(restoredQueue.queueSort);
  const [queueFilterQualifier, setQueueFilterQualifier] = useState<string | undefined>(
    restoredQueue.queueFilterQualifier,
  );
  const [queueAdvanced, setQueueAdvanced] = useState<ContentEditorAdvancedQueueFilter | undefined>(
    restoredQueue.queueAdvanced,
  );
  const useGoSvcCat = canUseGoSvcCat({
    projectId: input.projectId,
    projectSource: input.projectSource,
    externalResourceId: input.externalResourceId,
  });
  const fileIdentity = `${input.projectId}\0${input.sourcePath}`;
  const [appliedFileIdentity, setAppliedFileIdentity] = useState(fileIdentity);
  if (appliedFileIdentity !== fileIdentity) {
    setAppliedFileIdentity(fileIdentity);
    setSearch(restoredQueue.search);
    setQueueFilter(restoredQueue.queueFilter);
    setQueueSort(restoredQueue.queueSort);
    setQueueFilterQualifier(restoredQueue.queueFilterQualifier);
    setQueueAdvanced(restoredQueue.queueAdvanced);
  }
  const limit = input.pageLimit ?? defaultCatPageLimit;
  const settledSearch = useDebouncedValue(search, 300);
  const isSearchPending = search !== settledSearch;
  const {
    search: debouncedSearch,
    regex: listRegex,
    isValid: isSearchValid,
  } = useLastValidSearch(settledSearch, Boolean(queueAdvanced?.regex));
  // What the list is read with. It differs from what is typed only while that is no valid pattern.
  const listAdvanced = useMemo(
    () => (isSearchValid ? queueAdvanced : { ...queueAdvanced, regex: listRegex || undefined }),
    [isSearchValid, listRegex, queueAdvanced],
  );
  const serverQueueFilter = toServerQueueFilter(queueFilter);
  const discoveredExternalResourceIdRef = useRef<string | null>(input.externalResourceId ?? null);

  useEffect(() => {
    const applyRestoredQueue = () => {
      const restored = queueStateFromLocationSearch(window.location.search);
      setSearch(restored.search);
      setQueueFilter(restored.queueFilter);
      setQueueSort(restored.queueSort);
      setQueueFilterQualifier(restored.queueFilterQualifier);
      setQueueAdvanced(restored.queueAdvanced);
    };
    window.addEventListener("popstate", applyRestoredQueue);
    return () => window.removeEventListener("popstate", applyRestoredQueue);
  }, []);

  if (input.externalResourceId) {
    discoveredExternalResourceIdRef.current = input.externalResourceId;
  }

  const resolveExternalResourceId = useCallback(() => {
    return input.externalResourceId ?? discoveredExternalResourceIdRef.current;
  }, [input.externalResourceId]);

  const serializedQueueAdvanced = advancedQueueFilterRequestParam(listAdvanced);
  const baseQueryKey = useMemo(
    () =>
      projectFileCatBaseQueryKey({
        organizationSlug: input.organizationSlug,
        projectId: input.projectId,
        sourcePath: input.sourcePath,
        externalResourceId: input.externalResourceId,
        resourceType: input.resourceType,
        targetLocale: input.targetLocale,
        search: debouncedSearch,
        queueFilter: serverQueueFilter,
        queueSort,
        queueFilterQualifier,
        queueAdvanced: serializedQueueAdvanced,
        limit,
        sourcePaths: input.sourcePaths,
        grouped: input.grouped,
        branch: input.branch,
      }),
    [
      input.branch,
      input.grouped,
      debouncedSearch,
      input.organizationSlug,
      input.projectId,
      input.sourcePath,
      input.externalResourceId,
      input.resourceType,
      input.targetLocale,
      input.sourcePaths,
      limit,
      serverQueueFilter,
      queueSort,
      queueFilterQualifier,
      serializedQueueAdvanced,
    ],
  );

  /** The queue's go-svc parameters, for the page or the lookup that starts at `offset`. */
  const queueQueryAt = useCallback(
    (offset: number) => ({
      sourcePath: input.sourcePath,
      targetLocale: input.targetLocale,
      // A search longer than the server accepts would fail the read; send the part it takes.
      search: clampContentEditorSearch(debouncedSearch),
      queueFilter: serverQueueFilter,
      queueSort,
      ...(queueFilterQualifier ? { queueFilterQualifier } : {}),
      ...(serializedQueueAdvanced ? { queueAdvanced: serializedQueueAdvanced } : {}),
      // go-svc counts the filter's days in this zone, as the download does.
      ...advancedQueueTimeZoneParam(serializedQueueAdvanced),
      limit,
      offset,
      ...(input.sourcePaths ? { sourcePaths: input.sourcePaths } : {}),
      ...(input.grouped ? { grouped: "true" as const } : {}),
      ...(input.branch ? { branch: input.branch } : {}),
    }),
    [
      debouncedSearch,
      input.branch,
      input.grouped,
      input.sourcePath,
      input.sourcePaths,
      input.targetLocale,
      limit,
      queueFilterQualifier,
      queueSort,
      serializedQueueAdvanced,
      serverQueueFilter,
    ],
  );

  const queueHash = useMemo(() => hashKey(baseQueryKey), [baseQueryKey]);
  const liveRef = useRef<ReturnType<typeof useContentEditorLiveReads>>(null);
  const fetchQueuePage = useCallback(
    async (
      pageParam: ProjectFileContentEditorQueuePageParam,
      signal?: AbortSignal,
      options?: { withoutTargets?: boolean },
    ): Promise<ProjectFileContentEditorQueuePage> => {
      const query = {
        ...queueQueryAt(pageParam.offset),
        ...(pageParam.afterId ? { afterId: pageParam.afterId } : {}),
      };
      if (input.goSvcClient && useGoSvcCat && !providerFallback.current.has(input.projectId)) {
        try {
          // A page read only to find a linked string skips the translations and QA read.
          const onQueueTargets = options?.withoutTargets ? undefined : input.onQueueTargets;
          const { contentEditorQueue } = await input.goSvcClient.cat.queue(
            input.organizationSlug,
            input.projectId,
            onQueueTargets ? { ...query, includeTargets: "true" as const } : query,
            { signal },
          );
          signal?.throwIfAborted();
          // The page cache keeps the rows only; their translations live in each row's query.
          const { targets, ...page } = contentEditorQueue;
          if (targets && onQueueTargets) {
            const { sync, savedQueues } = liveRef.current ?? {};
            if (sync) sync.acceptQueueTargets(targets);
            else onQueueTargets(targets);
            if (query.offset === 0) void savedQueues?.save(queueHash, { page, targets });
          }
          return page;
        } catch (error) {
          if (!isCatDeferredToApp(error)) throw error;
          providerFallback.current.add(input.projectId);
        }
      }
      return fetchProjectFileContentEditorQueuePage({
        organizationSlug: input.organizationSlug,
        projectId: input.projectId,
        sourcePath: input.sourcePath,
        externalResourceId: resolveExternalResourceId(),
        resourceType: input.resourceType,
        targetLocale: input.targetLocale,
        search: debouncedSearch,
        queueFilter: serverQueueFilter,
        queueSort,
        queueFilterQualifier,
        queueAdvanced: serializedQueueAdvanced,
        limit,
        signal,
        offset: pageParam.offset,
        phraseScanPage: pageParam.phraseScanPage,
        phraseScanSkip: pageParam.phraseScanSkip,
        sortBucket: pageParam.sortBucket,
        sortBucketOffset: pageParam.sortBucketOffset,
        sourcePaths: input.sourcePaths,
        branch: input.branch,
        intl,
      });
    },
    [
      debouncedSearch,
      input.branch,
      input.goSvcClient,
      input.onQueueTargets,
      input.organizationSlug,
      input.projectId,
      input.resourceType,
      input.sourcePath,
      input.sourcePaths,
      input.targetLocale,
      intl,
      limit,
      queueFilterQualifier,
      queueHash,
      queueQueryAt,
      queueSort,
      resolveExternalResourceId,
      serializedQueueAdvanced,
      serverQueueFilter,
      useGoSvcCat,
    ],
  );

  // Edits never refetch the list: ContentEditorQueueSync writes them to the loaded pages and
  // reads again only the pages whose rows the server must recompute.
  const [queueSync] = useState(() => new ContentEditorQueueSync(queryClient));
  useEffect(() => {
    queueSync.start();
    const unregister = registerContentEditorQueueSync(queryClient, queueSync);
    return () => {
      unregister();
      queueSync.dispose();
    };
  }, [queryClient, queueSync]);
  // A filtered, sorted or searched list decides which rows it holds, and where, from their
  // content: a row that changes can leave it or move in it.
  const rowsCanMove =
    serverQueueFilter !== "all" ||
    queueSort !== "file_order" ||
    debouncedSearch.trim().length > 0 ||
    Boolean(serializedQueueAdvanced);
  const grouped = Boolean(input.grouped);
  useEffect(() => {
    queueSync.configure({
      scope: { organizationSlug: input.organizationSlug, projectId: input.projectId },
      queryKey: baseQueryKey,
      fetchPage: fetchQueuePage,
      rowsCanMove,
      grouped,
    });
  }, [
    baseQueryKey,
    fetchQueuePage,
    grouped,
    input.organizationSlug,
    input.projectId,
    queueSync,
    rowsCanMove,
  ]);

  const live = useContentEditorLiveReads({ queueSync, enabled: useGoSvcCat });
  const liveSync = live?.sync ?? null;
  useLayoutEffect(() => {
    liveRef.current = live;
  }, [live]);
  const savedQueues = live?.savedQueues;
  useContentEditorSavedQueue({
    queryKey: baseQueryKey,
    enabled: input.enabled !== false && Boolean(input.targetLocale) && Boolean(input.sourcePath),
    savedQueues,
    liveSync,
  });

  const [isImportLive, setIsImportLive] = useState(false);
  // The offset of the next page when it is read to find a linked string, not to be shown.
  const seekPageOffsetRef = useRef<number | null>(null);
  const contentEditorQuery = useInfiniteQuery<
    ProjectFileContentEditorQueuePage,
    Error,
    InfiniteData<ProjectFileContentEditorQueuePage, ProjectFileContentEditorQueuePageParam>,
    ReturnType<typeof projectFileCatBaseQueryKey>,
    ProjectFileContentEditorQueuePageParam
  >({
    queryKey: baseQueryKey,
    enabled: input.enabled !== false && Boolean(input.targetLocale) && Boolean(input.sourcePath),
    retry: retryUnlessTooSlow(queryClient),
    placeholderData: (previousData, previousQuery) => {
      if (
        previousData === undefined ||
        previousQuery === undefined ||
        !canReuseCatQueuePlaceholderData(previousQuery.queryKey, baseQueryKey)
      ) {
        return undefined;
      }

      return previousData;
    },
    refetchInterval: (query) => {
      const page = query.state.data?.pages[0];
      if (!page) {
        return false;
      }
      if (liveRef.current && canKeepRowsAfterError(query.state.error)) {
        return KEPT_ROWS_RETRY_MS;
      }
      return isSourceFileIngestInProgress(page.ingestState)
        ? livePollInterval(isImportLive, query, sourceFileIngestPollIntervalMs)
        : false;
    },
    // Infinite scroll keeps every page it has loaded: scrolling back up never
    // refetches. No maxPages and no backward paging.
    gcTime: CAT_QUEUE_GC_TIME,
    initialPageParam: { offset: 0 },
    getNextPageParam: (lastPage) => {
      const pagePagination = lastPage.pagination;
      if (!pagePagination?.hasMore) {
        return undefined;
      }

      return {
        offset: pagePagination.offset + pagePagination.returnedCount,
        afterId: lastPage.segments.at(-1)?.externalStringId,
        phraseScanPage: pagePagination.nextPhraseScanPage,
        phraseScanSkip: pagePagination.nextPhraseScanSkip,
        sortBucket: pagePagination.nextSortBucket,
        sortBucketOffset: pagePagination.nextSortBucketOffset,
      };
    },
    queryFn: async ({ pageParam, signal, queryKey }) => {
      const withoutTargets = pageParam.offset > 0 && pageParam.offset === seekPageOffsetRef.current;
      if (withoutTargets) seekPageOffsetRef.current = null;
      // Rows that left a filtered list move every later row up: start the next page earlier.
      const prepared = queueSync.prepareFetch(queryKey, pageParam);
      const page = await fetchQueuePage(prepared.param, signal, { withoutTargets });
      prepared.commit();
      return page;
    },
  });

  useProjectStatusChanges({
    projectId: input.projectId,
    kind: "imports",
    enabled: isSourceFileIngestInProgress(contentEditorQuery.data?.pages[0]?.ingestState),
    onChange: () => void queryClient.invalidateQueries({ queryKey: baseQueryKey }),
    onLive: setIsImportLive,
    minIntervalMs: sourceFileIngestPollIntervalMs,
  });

  // Edits waiting on the server are shown on top of the rows the server last sent.
  const subscribeToPendingRows = useCallback(
    (onChange: () => void) => reaction(() => queueSync.pending.entries, onChange),
    [queueSync],
  );
  const readPendingRows = useCallback(() => queueSync.pending.entries, [queueSync]);
  const pendingRowMutations = useSyncExternalStore(
    subscribeToPendingRows,
    readPendingRows,
    readPendingRows,
  );
  const contentEditorFile = useMemo(() => {
    const merged = mergeContentEditorQueuePages(contentEditorQuery.data?.pages ?? []);
    if (!merged || pendingRowMutations.length === 0) {
      return merged;
    }
    const segments = queueSync.pending.applyTo(merged.segments);
    return segments === merged.segments ? merged : { ...merged, segments: [...segments] };
  }, [contentEditorQuery.data?.pages, pendingRowMutations, queueSync]);

  useEffect(() => {
    const discoveredId = contentEditorFile?.provider?.externalResourceId;
    if (discoveredId) {
      discoveredExternalResourceIdRef.current = discoveredId;
    }
  }, [contentEditorFile?.provider?.externalResourceId]);

  const pagination: ContentEditorFilePagination | null = contentEditorFile?.pagination ?? null;

  // Paging waits only for another page fetch. A background refetch (ingest polling)
  // re-reads every loaded page one after another, so waiting on `isFetching` left the
  // reader stuck at the end of the list. fetchNextPage cancels that refetch instead.
  const isFetchingPage = contentEditorQuery.isFetchingNextPage;

  // With live reads, the rows on screen stay when the list cannot be read again: the feed keeps
  // them current, and a save from an old text is refused.
  const keepsRows =
    contentEditorQuery.isError &&
    liveSync !== null &&
    contentEditorQuery.data !== undefined &&
    canKeepRowsAfterError(contentEditorQuery.error);
  // Scrolling would ask for a failed page over and over. The next read of the list clears this.
  const nextPageFailed = keepsRows && contentEditorQuery.isFetchNextPageError;

  /** Returns whether a fetch started, so callers can retry a request that was skipped. */
  const loadNextPage = useCallback((): boolean => {
    if (!contentEditorQuery.hasNextPage || isFetchingPage || isSearchPending || nextPageFailed) {
      return false;
    }

    void contentEditorQuery.fetchNextPage({ cancelRefetch: true });
    return true;
  }, [contentEditorQuery, isFetchingPage, isSearchPending, nextPageFailed]);

  /**
   * Reads the next page to find a linked string: without its translations and QA, which the
   * rows the person then sees read for themselves.
   */
  const loadNextSeekPage = useCallback((): boolean => {
    const last = contentEditorQuery.data?.pages.at(-1)?.pagination;
    const previous = seekPageOffsetRef.current;
    seekPageOffsetRef.current = last ? last.offset + last.returnedCount : null;
    const started = loadNextPage();
    if (!started) seekPageOffsetRef.current = previous;
    return started;
  }, [contentEditorQuery.data?.pages, loadNextPage]);

  /**
   * Asks go-svc where the next untranslated string below the loaded rows is, so Next
   * untranslated need not read every page to find out. Undefined for a connected TMS, whose
   * queue go-svc does not hold, and while the rows shown are still the previous list's: their
   * count is not a place in the new one.
   */
  const { goSvcClient, organizationSlug, projectId } = input;
  const showsPreviousList = contentEditorQuery.isPlaceholderData;
  const lastPagination = contentEditorQuery.data?.pages.at(-1)?.pagination;
  const nextOffset = lastPagination ? lastPagination.offset + lastPagination.returnedCount : null;
  const findNextUntranslated = useCallback(():
    | Promise<NextUntranslatedLookup | null>
    | undefined => {
    if (
      !goSvcClient ||
      !useGoSvcCat ||
      nextOffset === null ||
      showsPreviousList ||
      providerFallback.current.has(projectId)
    ) {
      return undefined;
    }
    if (!isServerQueueFilter(queueFilter)) {
      // Unsaved and skipped strings are known to this browser alone, and all are loaded.
      return Promise.resolve(null);
    }
    // Start where the next page would, given rows that left the list since it loaded.
    const { offset } = queueSync.prepareFetch(baseQueryKey, { offset: nextOffset }).param;
    return goSvcClient.cat
      .nextUntranslated(organizationSlug, projectId, queueQueryAt(offset))
      .then(({ nextUntranslated }) =>
        nextUntranslated
          ? {
              segmentId: nextUntranslated.externalStringId,
              rowsAhead: nextUntranslated.position - offset + 1,
            }
          : null,
      );
  }, [
    baseQueryKey,
    goSvcClient,
    nextOffset,
    organizationSlug,
    projectId,
    queueFilter,
    queueQueryAt,
    queueSync,
    showsPreviousList,
    useGoSvcCat,
  ]);

  const queryKey = useMemo(
    () =>
      projectFileCatQueryKey({
        organizationSlug: input.organizationSlug,
        projectId: input.projectId,
        sourcePath: input.sourcePath,
        externalResourceId: input.externalResourceId,
        resourceType: input.resourceType,
        targetLocale: input.targetLocale,
        search: debouncedSearch,
        queueFilter: serverQueueFilter,
        queueSort,
        queueFilterQualifier,
        queueAdvanced: serializedQueueAdvanced,
        limit,
        offset: 0,
        sourcePaths: input.sourcePaths,
        grouped: input.grouped,
        branch: input.branch,
      }),
    [
      input.branch,
      input.grouped,
      debouncedSearch,
      input.organizationSlug,
      input.projectId,
      input.sourcePath,
      input.externalResourceId,
      input.resourceType,
      input.targetLocale,
      input.sourcePaths,
      limit,
      serverQueueFilter,
      queueSort,
      queueFilterQualifier,
      serializedQueueAdvanced,
    ],
  );

  return {
    contentEditorQuery,
    /** The list could not be read, but the rows loaded before stay on screen. */
    keepsRows,
    contentEditorFile,
    search,
    setSearch,
    queueFilter,
    setQueueFilter,
    queueSort,
    setQueueSort,
    queueFilterQualifier,
    setQueueFilterQualifier,
    queueAdvanced,
    setQueueAdvanced,
    listAdvanced,
    debouncedSearch,
    isSearchPending,
    pagination,
    loadNextPage,
    loadNextSeekPage,
    findNextUntranslated,
    queueIdentity: queueHash,
    isFetchingPage,
    queueSync,
    liveSync,
    rowsCanMove,
    queryKey,
    baseQueryKey,
    isFetchingNextPage: contentEditorQuery.isFetchingNextPage,
  };
}
