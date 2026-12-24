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
import { Empty, EmptyContent, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { LoadError } from "@/components/ui/load-error";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { DotsThreeIcon, TrashIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";
import { toast } from "sonner";

import type { MemoryEntryRecord } from "@/api/routes/memory/memory.schema";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { OperationProgress } from "@/components/ui/operation-progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP, Title } from "@/components/ui/typography";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import { translationMemoryQueryKey } from "@/lib/memory/translation-memory-query";
import { cn } from "@/lib/primitives/cn";

import { tmEntryExplorerMessages as messages } from "./tm-entry-explorer.messages";
import { TM_ENTRY_DETAIL_QUERY_KEY } from "./tm-entry-detail";
import { TmEntryDetailSheet } from "./tm-entry-detail-sheet";
import { TmEntryListToolbar } from "./tm-entry-list-toolbar";
import {
  buildTmEntryLocaleOptions,
  canGoToPreviousTmEntryPage,
  getActiveTmEntryFilterChips,
  readTmEntryScrollOffset,
  tmEntryCursorStackStorageKey,
  tmEntryListFilterKey,
  tmEntryListStateToApiQuery,
  tmEntryListStateToBulkFilters,
  tmEntryScrollStorageKey,
  writeTmEntryScrollOffset,
  type TmEntryListUrlState,
} from "../store/tm-entry-list-state";
import {
  fetchTmEntrySearchPage,
  isAbortError,
  isInvalidCursorError,
  shouldApplyTmEntrySearchResult,
  TM_ENTRY_SEARCH_QUERY_KEY,
  tmEntrySearchQueryKey,
} from "./tm-entry-search";
import {
  bulkDeleteTmEntries,
  bulkReviewTmEntries,
  TM_ENTRY_BULK_BATCH_SIZE,
  fetchTmEntryReviewSummary,
  tmEntryReviewSummaryQueryKey,
  type TmEntryBulkTarget,
} from "./tm-entry-review";
import { useTmEntryListUrlState } from "./use-tm-entry-list-url-state";
import { TranslationMemoryDetailStore } from "../store/translation-memory-detail-store";
import { useOptionalTranslationMemoryDetailStore } from "../store/translation-memory-detail-store-context";

// How many selected entries the delete dialog lists before summarising the rest.
const DELETE_PREVIEW_LIMIT = 3;

function reviewBadge(intl: IntlShape, status: MemoryEntryRecord["reviewStatus"]) {
  switch (status) {
    case "approved":
      return (
        <Badge intent="success" appearance="muted">
          {intl.formatMessage(messages.reviewApproved)}
        </Badge>
      );
    case "rejected":
      return (
        <Badge intent="destructive" appearance="muted">
          {intl.formatMessage(messages.reviewRejected)}
        </Badge>
      );
    default:
      return (
        <Badge intent="neutral" appearance="muted">
          {intl.formatMessage(messages.reviewPending)}
        </Badge>
      );
  }
}

function originLabel(intl: IntlShape, provenance: MemoryEntryRecord["provenance"]) {
  switch (provenance) {
    case "file_job":
      return intl.formatMessage(messages.originFileJob);
    case "approved_job":
      return intl.formatMessage(messages.originApprovedJob);
    case "import":
      return intl.formatMessage(messages.originImport);
    case "sync":
      return intl.formatMessage(messages.originSync);
    default:
      return intl.formatMessage(messages.originManual);
  }
}

/**
 * The one locale pair every visible entry shares, so the column headers can name
 * it and the rows can leave it out. Null when the page mixes pairs.
 */
function sharedLocalePair(
  state: TmEntryListUrlState,
  entries: MemoryEntryRecord[],
): { sourceLocale: string; targetLocale: string } | null {
  const sourceLocale = state.sourceLocale ?? entries[0]?.sourceLocale;
  const targetLocale = state.targetLocale ?? entries[0]?.targetLocale;
  if (!sourceLocale || !targetLocale) {
    return null;
  }
  const shared = entries.every(
    (entry) => entry.sourceLocale === sourceLocale && entry.targetLocale === targetLocale,
  );
  return shared ? { sourceLocale, targetLocale } : null;
}

type TmEntryReviewRun = {
  reviewStatus: "approved" | "rejected";
  target: TmEntryBulkTarget;
  count: number;
  totalKnown: boolean;
};

export const TmEntryExplorer = observer(function TmEntryExplorer({
  organizationSlug,
  memoryId,
  localeCoverage,
  entryCount,
  canEdit,
  canReview = false,
  canBulkDelete = false,
  canManageMemories = false,
  onDeleteEntry,
  isDeleting = false,
  emptyActions,
}: {
  organizationSlug: string;
  memoryId: string;
  localeCoverage: string[];
  /** Every entry in the memory, for "N matches of M entries". */
  entryCount?: number | null;
  canEdit: boolean;
  canReview?: boolean;
  canBulkDelete?: boolean;
  canManageMemories?: boolean;
  onDeleteEntry?: (entryId: string) => void;
  isDeleting?: boolean;
  emptyActions?: ReactNode;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const { state, searchDraft, setSearchDraft, updateState, clearFilters } =
    useTmEntryListUrlState();
  const pageStore = useOptionalTranslationMemoryDetailStore();
  const [entryToDelete, setEntryToDelete] = useState<string | null>(null);
  // Progress of a "select all matching" action, which runs one batch per request.
  const [bulkDone, setBulkDone] = useState(0);
  const [bulkStopping, setBulkStopping] = useState(false);
  // The same count for the toast, which runs outside the render that started the action.
  const bulkDoneRef = useRef(0);
  const bulkAbortRef = useRef<AbortController | null>(null);
  const [localStore] = useState(() => new TranslationMemoryDetailStore());
  const store = pageStore ?? localStore;
  const selectedEntryIds = store.selectedEntryIds;
  const allMatchingSelected = store.allMatchingSelected;
  const confirmBulkDeleteOpen = store.confirmBulkDeleteOpen;
  const cleanupRequest = store.cleanupRequest;
  const cursorNotice = store.cursorNotice;
  const startInEditMode = store.startInEditMode;
  const cursorStack = store.cursorStack;
  const listRef = useRef<HTMLDivElement>(null);
  const requestIdRef = useRef(0);
  const apiQuery = tmEntryListStateToApiQuery(state);
  const cursorStackKey = tmEntryCursorStackStorageKey(memoryId, state);
  const filterKey = tmEntryListFilterKey(state);

  useEffect(() => {
    store.loadCursorStack(cursorStackKey);
  }, [cursorStackKey, store]);

  // A selection belongs to the filters it was made under.
  useEffect(() => {
    store.clearSelection();
  }, [filterKey, store]);

  const localeOptions = useMemo(
    () =>
      buildTmEntryLocaleOptions({
        localeCoverage: [...localeCoverage, state.sourceLocale, state.targetLocale].filter(
          (locale): locale is string => Boolean(locale),
        ),
      }),
    [localeCoverage, state.sourceLocale, state.targetLocale],
  );

  const entriesQuery = useQuery({
    queryKey: tmEntrySearchQueryKey(organizationSlug, memoryId, apiQuery),
    queryFn: async ({ signal }) => {
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;
      try {
        const page = await fetchTmEntrySearchPage({
          client: goSvcClient,
          organizationSlug,
          memoryId,
          state,
          cursor: state.cursor,
          signal,
          fallbackMessage: intl.formatMessage(messages.error),
        });
        if (
          !shouldApplyTmEntrySearchResult({
            requestId,
            latestRequestId: requestIdRef.current,
            aborted: signal.aborted,
          })
        ) {
          throw new DOMException("Aborted", "AbortError");
        }
        return page;
      } catch (error) {
        if (isAbortError(error) || signal.aborted) {
          throw error;
        }
        if (
          !shouldApplyTmEntrySearchResult({
            requestId,
            latestRequestId: requestIdRef.current,
          })
        ) {
          throw new DOMException("Aborted", "AbortError");
        }
        throw error;
      }
    },
  });

  const reviewSummaryQuery = useQuery({
    queryKey: tmEntryReviewSummaryQueryKey(organizationSlug, memoryId),
    queryFn: ({ signal }) =>
      fetchTmEntryReviewSummary({
        client: goSvcClient,
        organizationSlug,
        memoryId,
        signal,
        fallbackMessage: intl.formatMessage(messages.error),
      }),
  });

  useEffect(() => {
    if (!entriesQuery.isError || !isInvalidCursorError(entriesQuery.error) || !state.cursor) {
      return;
    }
    store.setCursorNotice(intl.formatMessage(messages.invalidCursor));
    store.resetCursorStack(cursorStackKey);
    updateState({ cursor: undefined });
  }, [
    cursorStackKey,
    entriesQuery.error,
    entriesQuery.isError,
    intl,
    state.cursor,
    store,
    updateState,
  ]);

  useEffect(() => {
    const stored = readTmEntryScrollOffset(tmEntryScrollStorageKey(memoryId));
    if (stored === null || !listRef.current) {
      return;
    }
    listRef.current.scrollTop = stored;
  }, [memoryId, entriesQuery.dataUpdatedAt]);

  const entries = entriesQuery.data?.memoryEntries ?? [];
  const total = entriesQuery.data?.total ?? 0;
  const hasMore = entriesQuery.data?.pagination.hasMore ?? Boolean(entriesQuery.data?.nextCursor);
  const selectedEntry = entries.find((entry) => entry.id === state.entry) ?? null;
  const hasFilters = getActiveTmEntryFilterChips(state).length > 0;
  const visibleEntryIds = entries.map((entry) => entry.id);
  const selectedVisibleEntries = entries.filter((entry) => selectedEntryIds.includes(entry.id));
  const selectedVisibleIds = selectedVisibleEntries.map((entry) => entry.id);
  const allVisibleSelected =
    visibleEntryIds.length > 0 && selectedVisibleIds.length === visibleEntryIds.length;
  const someVisibleSelected = selectedVisibleIds.length > 0 && !allVisibleSelected;
  const matchingScope = allMatchingSelected && allVisibleSelected;
  const selectionCount = matchingScope ? total : selectedVisibleIds.length;
  const canSelectAllMatching = allVisibleSelected && !matchingScope && total > entries.length;
  const pendingDraftCount = reviewSummaryQuery.data?.pending ?? 0;
  const rejectedCount = reviewSummaryQuery.data?.rejected ?? 0;
  const canSelectEntries = canReview || canBulkDelete;
  const localePair = sharedLocalePair(state, entries);
  const bulkTarget: TmEntryBulkTarget = matchingScope
    ? { kind: "matching", filters: tmEntryListStateToBulkFilters(state) }
    : {
        kind: "entries",
        entries: selectedVisibleEntries.map((entry) => ({ id: entry.id, version: entry.version })),
      };

  const persistScroll = () => {
    if (listRef.current) {
      writeTmEntryScrollOffset(tmEntryScrollStorageKey(memoryId), listRef.current.scrollTop);
    }
  };

  const openEntry = (entry: MemoryEntryRecord, options?: { edit?: boolean }) => {
    persistScroll();
    store.openEntry(options);
    updateState({ entry: entry.id });
    listRef.current?.querySelector<HTMLElement>(`[data-entry-id="${entry.id}"]`)?.focus();
  };

  const closeEntry = () => {
    store.closeEntry();
    updateState({ entry: undefined });
    const stored = readTmEntryScrollOffset(tmEntryScrollStorageKey(memoryId));
    if (stored !== null && listRef.current) {
      listRef.current.scrollTop = stored;
    }
  };

  const invalidateMemoryEntries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: [TM_ENTRY_SEARCH_QUERY_KEY, organizationSlug, memoryId],
      }),
      queryClient.invalidateQueries({
        queryKey: tmEntryReviewSummaryQueryKey(organizationSlug, memoryId),
      }),
      queryClient.invalidateQueries({
        queryKey: [TM_ENTRY_DETAIL_QUERY_KEY, organizationSlug, memoryId],
      }),
      // The header's entry count and locales change too.
      queryClient.invalidateQueries({
        queryKey: translationMemoryQueryKey(organizationSlug, memoryId),
      }),
    ]);
    store.clearSelection();
  };

  const recordBulkDone = (done: number) => {
    bulkDoneRef.current = done;
    setBulkDone(done);
  };

  const beginBulk = () => {
    const controller = new AbortController();
    bulkAbortRef.current = controller;
    recordBulkDone(0);
    setBulkStopping(false);
    return controller.signal;
  };

  const stopBulk = () => {
    setBulkStopping(true);
    bulkAbortRef.current?.abort();
  };

  const bulkReview = useMutation({
    mutationFn: ({ reviewStatus, target }: TmEntryReviewRun) =>
      bulkReviewTmEntries({
        client: goSvcClient,
        organizationSlug,
        memoryId,
        target,
        reviewStatus,
        fallbackMessage: intl.formatMessage(messages.bulkReviewFailed),
        onProgress: recordBulkDone,
        signal: beginBulk(),
      }),
    onSuccess: async (result, { reviewStatus }) => {
      await invalidateMemoryEntries();
      toast.success(
        intl.formatMessage(
          result.stopped
            ? messages.bulkReviewStopped
            : reviewStatus === "approved"
              ? messages.bulkApproved
              : messages.bulkRejected,
          {
            count: result.updated,
          },
        ),
      );
    },
    onError: async (error) => {
      const count = bulkDoneRef.current;
      if (count === 0) {
        toast.error(error.message);
        return;
      }
      // Batches that finished before the error stay reviewed, so refresh the list.
      await invalidateMemoryEntries();
      toast.error(
        intl.formatMessage(messages.bulkReviewInterrupted, { count, reason: error.message }),
      );
    },
    onSettled: () => {
      bulkAbortRef.current = null;
    },
  });

  const bulkDelete = useMutation({
    mutationFn: (target: TmEntryBulkTarget) =>
      bulkDeleteTmEntries({
        client: goSvcClient,
        organizationSlug,
        memoryId,
        target,
        fallbackMessage: intl.formatMessage(messages.bulkDeleteFailed),
        onProgress: recordBulkDone,
        signal: beginBulk(),
      }),
    onSuccess: async (result) => {
      if (state.entry && (matchingScope || selectedVisibleIds.includes(state.entry))) {
        closeEntry();
      }
      await invalidateMemoryEntries();
      store.setConfirmBulkDeleteOpen(false);
      store.clearCleanupRequest();
      toast.success(
        intl.formatMessage(result.stopped ? messages.bulkDeleteStopped : messages.bulkDeleted, {
          count: result.deleted,
        }),
      );
    },
    onError: async (error) => {
      // Batches that finished before the error stay deleted, so refresh the list.
      await invalidateMemoryEntries();
      store.setConfirmBulkDeleteOpen(false);
      store.clearCleanupRequest();
      const count = bulkDoneRef.current;
      toast.error(
        count > 0
          ? intl.formatMessage(messages.bulkDeleteInterrupted, { count, reason: error.message })
          : error.message,
      );
    },
    onSettled: () => {
      bulkAbortRef.current = null;
    },
  });

  const bulkBusy = bulkReview.isPending || bulkDelete.isPending;

  const goNext = () => {
    const nextCursor = entriesQuery.data?.nextCursor;
    if (!nextCursor) {
      return;
    }
    persistScroll();
    store.pushCursor(cursorStackKey, state.cursor ?? "");
    updateState({ cursor: nextCursor });
  };

  const canGoPrevious = canGoToPreviousTmEntryPage({
    cursor: state.cursor,
    cursorStack,
  });

  const goPrevious = () => {
    if (!canGoPrevious) {
      return;
    }
    persistScroll();
    const previous = store.popCursor(cursorStackKey);
    updateState({ cursor: previous || undefined });
  };

  const statusMessage = entriesQuery.isFetching
    ? intl.formatMessage(messages.statusLoading)
    : (cursorNotice ??
      intl.formatMessage(messages.statusCount, {
        total,
      }));

  const deleteDialogCount = cleanupRequest ? cleanupRequest.count : selectionCount;
  const deletePreview = cleanupRequest || matchingScope ? [] : selectedVisibleEntries;
  // Matching deletes run in batches, so they show progress and can stop between batches.
  const bulkDeleteBatched = cleanupRequest !== null || matchingScope;
  // What a review runs on is fixed when it starts: the filters can change while it is going.
  const reviewRun = bulkReview.isPending ? bulkReview.variables : null;
  const startReview = (reviewStatus: TmEntryReviewRun["reviewStatus"]) =>
    bulkReview.mutate({
      reviewStatus,
      target: bulkTarget,
      count: selectionCount,
      // Entries that already have the new status are left out, so the whole list is the total only
      // when it is filtered to another status.
      totalKnown: state.reviewStatus !== undefined && state.reviewStatus !== reviewStatus,
    });

  return (
    <Box tagName="section" display="grid" spacing="2u" aria-labelledby="tm-entries-heading">
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="end"
        wrap="wrap"
        constrainChildren={false}
        width="auto"
      >
        <Box display="grid" spacing="0.25u">
          <Title id="tm-entries-heading" tagName="h2" typographyRole="section-title">
            <FormattedMessage {...messages.sectionTitle} />
          </Title>
          <TypographyP size="small" tone="subtle">
            {entriesQuery.isSuccess ? (
              hasFilters && entryCount != null ? (
                <FormattedMessage {...messages.sectionMatchCount} values={{ total, entryCount }} />
              ) : (
                <FormattedMessage {...messages.sectionEntryCount} values={{ total }} />
              )
            ) : (
              <FormattedMessage {...messages.statusLoading} />
            )}
          </TypographyP>
        </Box>
      </Row>

      <TmEntryListToolbar
        state={state}
        searchDraft={searchDraft}
        localeOptions={localeOptions}
        onSearchDraftChange={setSearchDraft}
        onStateChange={updateState}
        onClearFilters={clearFilters}
        reviewCounts={{ pending: pendingDraftCount, rejected: rejectedCount }}
      />

      {canSelectEntries && (selectionCount > 0 || reviewRun) ? (
        <Box
          display="flex"
          flexWrap="wrap"
          alignY="center"
          spacing="1u"
          borderRadius="medium"
          border="standard"
          borderTone="primary"
          background="primary"
          paddingX="1.5u"
          paddingY="1u"
          role="region"
          aria-label={intl.formatMessage(messages.selectionBarLabel)}
        >
          <TypographyP size="small" weight="medium" aria-live="polite">
            {reviewRun ? (
              <FormattedMessage
                {...(reviewRun.target.kind === "matching"
                  ? messages.allMatchingSelected
                  : messages.selectedCount)}
                values={{ count: reviewRun.count }}
              />
            ) : matchingScope ? (
              <FormattedMessage {...messages.allMatchingSelected} values={{ count: total }} />
            ) : allVisibleSelected && canSelectAllMatching ? (
              <FormattedMessage
                {...messages.allVisibleSelected}
                values={{ count: selectedVisibleIds.length }}
              />
            ) : (
              <FormattedMessage
                {...messages.selectedCount}
                values={{ count: selectedVisibleIds.length }}
              />
            )}
          </TypographyP>
          {canSelectAllMatching ? (
            <Button
              type="button"
              size="sm"
              variant="link"

              disabled={bulkBusy}
              onClick={() => store.selectAllMatching()}
            >
              <FormattedMessage {...messages.selectAllMatching} values={{ count: total }} />
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="link"
            tone="muted"
            disabled={bulkBusy}
            onClick={() => store.clearSelection()}
          >
            <FormattedMessage {...messages.clearSelection} />
          </Button>
          {reviewRun ? (
            <OperationProgress
              layout="inline"
              label={intl.formatMessage(
                reviewRun.reviewStatus === "approved"
                  ? messages.bulkApproving
                  : messages.bulkRejecting,
              )}
              completed={reviewRun.target.kind === "matching" ? bulkDone : undefined}
              total={
                reviewRun.target.kind === "matching" && reviewRun.totalKnown
                  ? reviewRun.count
                  : undefined
              }
              onStop={
                reviewRun.target.kind === "matching" && reviewRun.count > TM_ENTRY_BULK_BATCH_SIZE
                  ? stopBulk
                  : undefined
              }
              isStopping={bulkStopping}
            />
          ) : null}
          <Row
            spacing="1u"
            pushToEnd
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
            width="auto"
          >
            {canReview ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={bulkBusy}
                  onClick={() => startReview("approved")}
                >
                  <FormattedMessage {...messages.approveSelected} />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={bulkBusy}
                  onClick={() => startReview("rejected")}
                >
                  <FormattedMessage {...messages.rejectSelected} />
                </Button>
              </>
            ) : null}
            {canBulkDelete ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                tone="critical"
                className="border-destructive-border hover:bg-destructive-muted"
                disabled={bulkBusy}
                onClick={() => store.setConfirmBulkDeleteOpen(true)}
              >
                <FormattedMessage
                  {...messages.deleteSelectedCount}
                  values={{ count: selectionCount }}
                />
              </Button>
            ) : null}
          </Row>
        </Box>
      ) : null}

      <VisuallyHidden tagName="div" role="status" aria-live="polite">
        {statusMessage}
      </VisuallyHidden>
      {cursorNotice ? (
        <TypographyP size="small" tone="subtle">
          {cursorNotice}
        </TypographyP>
      ) : null}

      {entriesQuery.isLoading ? (
        <Box
          role="group"
          overflow="hidden"
          borderRadius="medium"
          border="standard"
          aria-busy="true"
          aria-label={intl.formatMessage(messages.loadingAria)}
        >
          {Array.from({ length: 5 }).map((_, index) => (
            <div
              key={index}
              className="grid gap-2 border-b border-border px-4 py-3 last:border-b-0 md:grid-cols-[1fr_1fr_auto]"
            >
              <Skeleton height={5} width="3/4" />
              <Skeleton height={5} width="2/3" />
              <Skeleton height={8} width={24} />
            </div>
          ))}
        </Box>
      ) : null}

      {entriesQuery.isError && !isInvalidCursorError(entriesQuery.error) ? (
        <LoadError
          title={
            entriesQuery.error instanceof Error
              ? entriesQuery.error.message
              : intl.formatMessage(messages.error)
          }
          onRetry={() => void entriesQuery.refetch()}
        />
      ) : null}

      {entriesQuery.isSuccess && entries.length === 0 ? (
        <Empty frame="outline">
          <EmptyHeader>
            <EmptyDescription>
              <FormattedMessage {...(hasFilters ? messages.empty : messages.emptyNoFilters)} />
            </EmptyDescription>
          </EmptyHeader>
          {!hasFilters && emptyActions ? (
            <EmptyContent>
              <Row
                spacing="1u"
                alignX="center"
                alignY="center"
                wrap="wrap"
                constrainChildren={false}
                width="auto"
              >
                {emptyActions}
              </Row>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : null}

      {entriesQuery.isSuccess && entries.length > 0 ? (
        <div
          ref={listRef}
          className="max-h-[40rem] overflow-auto rounded-lg border border-border"
          aria-busy={entriesQuery.isFetching}
        >
          <div
            className={cn(
              "sticky top-0 z-10 hidden items-center gap-4 border-b border-border bg-muted-opaque px-4 py-2 text-xs font-medium text-muted-foreground md:grid",
              canSelectEntries
                ? "md:grid-cols-[1rem_minmax(0,1fr)_minmax(0,1fr)_7rem_2rem]"
                : "md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_7rem_2rem]",
            )}
          >
            {canSelectEntries ? (
              <Checkbox
                checked={allVisibleSelected ? true : someVisibleSelected ? "indeterminate" : false}
                disabled={bulkBusy}
                onCheckedChange={(checked) => {
                  store.setVisibleSelection(visibleEntryIds, checked === true);
                }}
                aria-label={intl.formatMessage(messages.selectAllAria)}
              />
            ) : null}
            <Text tagName="span" size="inherit">
              {localePair ? (
                <FormattedMessage
                  {...messages.sourceColumnWithLocale}
                  values={{ locale: localePair.sourceLocale }}
                />
              ) : (
                <FormattedMessage {...messages.sourceColumn} />
              )}
            </Text>
            <Text tagName="span" size="inherit">
              {localePair ? (
                <FormattedMessage
                  {...messages.targetColumnWithLocale}
                  values={{ locale: localePair.targetLocale }}
                />
              ) : (
                <FormattedMessage {...messages.targetColumn} />
              )}
            </Text>
            <Text tagName="span" size="inherit">
              <FormattedMessage {...messages.reviewColumn} />
            </Text>
            <VisuallyHidden>
              <FormattedMessage {...messages.actionsColumn} />
            </VisuallyHidden>
          </div>
          {canSelectEntries ? (
            <Box
              display="flex"
              alignY="center"
              spacing="1u"
              border="bottom"
              paddingX="2u"
              paddingY="1u"
              hideAbove="medium"
            >
              <Checkbox
                checked={allVisibleSelected ? true : someVisibleSelected ? "indeterminate" : false}
                disabled={bulkBusy}
                onCheckedChange={(checked) => {
                  store.setVisibleSelection(visibleEntryIds, checked === true);
                }}
                aria-label={intl.formatMessage(messages.selectAllAria)}
              />
              <TypographyP size="xsmall" tone="subtle">
                <FormattedMessage {...messages.selectAllAria} />
              </TypographyP>
            </Box>
          ) : null}
          {entries.map((entry) => {
            const isSelected = entry.id === state.entry;
            const isChecked = matchingScope || selectedEntryIds.includes(entry.id);
            return (
              <div
                key={entry.id}
                // A bigger target for the pointer. The keyboard opens the entry with its source text.
                role="presentation"
                className={cn(
                  "grid cursor-pointer gap-x-4 gap-y-1 border-b border-border px-4 py-3 last:border-b-0 hover:bg-accent-muted md:items-center",
                  canSelectEntries
                    ? "grid-cols-[1rem_minmax(0,1fr)] md:grid-cols-[1rem_minmax(0,1fr)_minmax(0,1fr)_7rem_2rem]"
                    : "md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_7rem_2rem]",
                  (isSelected || isChecked) && "bg-primary-muted/60",
                )}
                onClick={() => openEntry(entry)}
              >
                {canSelectEntries ? (
                  <div
                    className="flex items-center md:row-auto"
                    onClick={(event) => event.stopPropagation()}
                    onKeyDown={(event) => event.stopPropagation()}
                  >
                    <Checkbox
                      checked={isChecked}
                      disabled={bulkBusy}
                      onCheckedChange={(checked) => {
                        if (matchingScope) {
                          store.setVisibleSelection(visibleEntryIds, true);
                        }
                        store.toggleEntryId(entry.id, checked === true);
                      }}
                      aria-label={intl.formatMessage(messages.selectEntryAria, {
                        sourceText: entry.sourceText,
                      })}
                    />
                  </div>
                ) : null}
                <Box minWidth="0">
                  <Button
                    type="button"
                    variant="link"
                    align="start"
                    className="max-w-full wrap-break-word whitespace-normal text-foreground"
                    data-entry-id={entry.id}
                    aria-current={isSelected ? "true" : undefined}
                    onClick={(event) => {
                      event.stopPropagation();
                      openEntry(entry);
                    }}
                  >
                    {entry.sourceText}
                  </Button>
                  {localePair ? null : (
                    <TypographyP size="xsmall" tone="subtle">
                      <FormattedMessage
                        {...messages.localePair}
                        values={{
                          sourceLocale: formatLocaleOptionLabel(intl, entry.sourceLocale),
                          targetLocale: formatLocaleOptionLabel(intl, entry.targetLocale),
                        }}
                      />
                    </TypographyP>
                  )}
                </Box>
                <TypographyP
                  size="small"
                  className={cn(
                    "min-w-0 break-words",
                    canSelectEntries && "col-start-2 md:col-auto",
                  )}
                >
                  {entry.targetText}
                </TypographyP>
                <div
                  className={cn(
                    "flex flex-wrap items-center gap-1.5 md:flex-col md:items-start md:gap-0.5",
                    canSelectEntries && "col-start-2 md:col-auto",
                  )}
                >
                  {reviewBadge(intl, entry.reviewStatus)}
                  <TypographyP size="xsmall" tone="subtle">
                    {originLabel(intl, entry.provenance)}
                  </TypographyP>
                </div>
                <div
                  className={cn("flex justify-end", canSelectEntries && "col-start-2 md:col-auto")}
                  onClick={(event) => event.stopPropagation()}
                  onKeyDown={(event) => event.stopPropagation()}
                >
                  {canEdit ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            aria-label={intl.formatMessage(messages.entryActionsAria, {
                              sourceText: entry.sourceText,
                            })}
                          />
                        }
                      >
                        <DotsThreeIcon className="size-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" minWidth="3xs">
                        <DropdownMenuItem onClick={() => openEntry(entry, { edit: true })}>
                          <FormattedMessage {...messages.editEntry} />
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          variant="destructive"
                          disabled={isDeleting}
                          onClick={() => setEntryToDelete(entry.id)}
                        >
                          <FormattedMessage {...messages.deleteEntry} />
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {entriesQuery.isSuccess && entries.length > 0 ? (
        <Row
          spacing="1u"
          alignX="spaceBetween"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
          <TypographyP size="xsmall" tone="subtle">
            {entriesQuery.isFetching ? (
              statusMessage
            ) : (
              <FormattedMessage
                {...messages.showingCount}
                values={{ shown: entries.length, total }}
              />
            )}
          </TypographyP>
          {hasMore || Boolean(state.cursor) ? (
            <Row spacing="1u" width="auto">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!canGoPrevious || entriesQuery.isFetching}
                onClick={goPrevious}
              >
                <FormattedMessage {...messages.previousPage} />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!hasMore || entriesQuery.isFetching}
                onClick={goNext}
              >
                <FormattedMessage {...messages.nextPage} />
              </Button>
            </Row>
          ) : null}
        </Row>
      ) : null}

      <ConfirmDialog
        open={entryToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setEntryToDelete(null);
        }}
        title={<FormattedMessage {...messages.confirmEntryDeleteTitle} />}
        description={<FormattedMessage {...messages.confirmEntryDeleteBody} />}
        cancelLabel={<FormattedMessage {...messages.cancelBulkDelete} />}
        confirmLabel={<FormattedMessage {...messages.confirmEntryDeleteAction} />}
        icon={TrashIcon}
        destructive
        pending={isDeleting}
        onConfirm={() => {
          if (entryToDelete) onDeleteEntry?.(entryToDelete);
          setEntryToDelete(null);
        }}
      />

      <AlertDialog
        open={confirmBulkDeleteOpen || cleanupRequest !== null}
        onOpenChange={(nextOpen) => {
          if (bulkDelete.isPending || nextOpen) {
            return;
          }
          store.setConfirmBulkDeleteOpen(false);
          store.clearCleanupRequest();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage
                {...messages.confirmBulkDeleteTitle}
                values={{ count: deleteDialogCount }}
              />
            </AlertDialogTitle>
            <AlertDialogDescription>
              {cleanupRequest?.kind === "rejected" ? (
                <FormattedMessage
                  {...messages.confirmCleanupRejectedBody}
                  values={{ count: deleteDialogCount }}
                />
              ) : cleanupRequest?.kind === "sameAsSource" ? (
                <FormattedMessage
                  {...messages.confirmCleanupSameAsSourceBody}
                  values={{ count: deleteDialogCount }}
                />
              ) : matchingScope ? (
                <FormattedMessage
                  {...messages.confirmBulkDeleteMatchingBody}
                  values={{ count: deleteDialogCount }}
                />
              ) : (
                <FormattedMessage
                  {...messages.confirmBulkDeleteBody}
                  values={{ count: deleteDialogCount }}
                />
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deletePreview.length > 0 ? (
            <Box
              display="grid"
              spacing="0.75u"
              borderRadius="medium"
              border="standard"
              background="faint"
              paddingX="1.5u"
              paddingY="1.25u"
            >
              {deletePreview.slice(0, DELETE_PREVIEW_LIMIT).map((entry) => (
                <TypographyP key={entry.id} size="small" className="truncate">
                  <FormattedMessage
                    {...messages.deletePreviewPair}
                    values={{
                      sourceText: (
                        <Text tagName="span" weight="medium" size="inherit">
                          {entry.sourceText}
                        </Text>
                      ),
                      targetText: entry.targetText,
                    }}
                  />
                </TypographyP>
              ))}
              {deletePreview.length > DELETE_PREVIEW_LIMIT ? (
                <TypographyP size="xsmall" tone="subtle">
                  <FormattedMessage
                    {...messages.deletePreviewMore}
                    values={{ count: deletePreview.length - DELETE_PREVIEW_LIMIT }}
                  />
                </TypographyP>
              ) : null}
            </Box>
          ) : null}
          {bulkDelete.isPending && bulkDeleteBatched ? (
            <Box display="grid" spacing="1u">
              <OperationProgress
                label={intl.formatMessage(messages.bulkDeletingLabel)}
                completed={bulkDone}
                total={deleteDialogCount}
                onStop={stopBulk}
                isStopping={bulkStopping}
              />
              <TypographyP size="xsmall" tone="subtle">
                <FormattedMessage {...messages.bulkDeletingHint} />
              </TypographyP>
            </Box>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkDelete.isPending}>
              <FormattedMessage {...messages.cancelBulkDelete} />
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              variant="destructive"
              pending={bulkDelete.isPending}
              pendingLabel={
                <FormattedMessage
                  {...messages.bulkDeleting}
                  values={{ count: deleteDialogCount }}
                />
              }
              disabled={deleteDialogCount === 0}
              onClick={() =>
                bulkDelete.mutate(
                  cleanupRequest
                    ? { kind: "matching", filters: cleanupRequest.filters }
                    : bulkTarget,
                )
              }
            >
              <TrashIcon data-icon="inline-start" />
              <FormattedMessage
                {...messages.confirmBulkDeleteAction}
                values={{ count: deleteDialogCount }}
              />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <TmEntryDetailSheet
        organizationSlug={organizationSlug}
        memoryId={memoryId}
        entryId={state.entry ?? null}
        localeCoverage={localeCoverage}
        canManageMemories={canManageMemories}
        open={Boolean(state.entry)}
        startInEditMode={startInEditMode}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            closeEntry();
          }
        }}
        onOpenVariant={(variantId) => {
          store.setStartInEditMode(false);
          persistScroll();
          updateState({ entry: variantId });
        }}
      />

      {selectedEntry && (selectedEntry.createdByUserId || selectedEntry.importBatchId) ? (
        <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
          {selectedEntry.createdByUserId ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() =>
                updateState({ createdByUserId: selectedEntry.createdByUserId ?? undefined })
              }
            >
              <FormattedMessage {...messages.filterByCreator} />
            </Button>
          ) : null}
          {selectedEntry.importBatchId ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() =>
                updateState({ importBatchId: selectedEntry.importBatchId ?? undefined })
              }
            >
              <FormattedMessage {...messages.filterByBatch} />
            </Button>
          ) : null}
        </Row>
      ) : null}
    </Box>
  );
});
