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
import { MessageText } from "@/components/content-editor/message-format/message-text";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { LoadError } from "@/components/ui/load-error";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import {
  ArrowCounterClockwiseIcon,
  CheckCircleIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  TrashIcon,
  XCircleIcon,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, FormattedNumber, useIntl, type IntlShape } from "react-intl";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useSelectionResult } from "@/components/ui/selection-result";
import type { SelectionResultState } from "@/components/ui/selection-result";
import { useRemovedRow } from "@/hooks/use-removed-row";

import type { MemoryEntryRecord, MemoryProjectRecord } from "@/api/routes/memory/memory.schema";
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
import { Rows } from "@/components/ui/layout/rows";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { OperationProgress } from "@/components/ui/operation-progress";
import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import { useRangeSelection } from "@/hooks/use-range-selection";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableLoadingRows,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Text, TypographyP, Title } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { MemoryEntryBulkReviewStatus } from "@/lib/go-svc/go-svc-memory-api";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import { translationMemoryQueryKey } from "@/lib/memory/translation-memory-query";

import { tmEntryExplorerMessages as messages } from "./tm-entry-explorer.messages";
import { TM_ENTRY_DETAIL_QUERY_KEY } from "./tm-entry-detail";
import { TmEntryDetailSheet } from "./tm-entry-detail-sheet";
import { TmEntryListToolbar } from "./tm-entry-list-toolbar";
import { TmEntrySavedViews } from "./tm-entry-saved-views";
import {
  buildTmEntryLocaleOptions,
  canGoToPreviousTmEntryPage,
  hasTmEntryListFilters,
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
import { tmExportSelectionDialogMessages as exportMessages } from "./tm-export-selection-dialog.messages";
import { TmExportSelectionDialog, type TmExportSelection } from "./tm-export-selection-dialog";
import { TmEntryOrigin } from "./tm-entry-origin";
import { TmEntryReviewBadge } from "./tm-entry-review-state";
import { useTmEntryListUrlState } from "./use-tm-entry-list-url-state";
import { TranslationMemoryDetailStore } from "../store/translation-memory-detail-store";
import { useOptionalTranslationMemoryDetailStore } from "../store/translation-memory-detail-store-context";

// How many selected entries the delete dialog lists before summarising the rest.
const DELETE_PREVIEW_LIMIT = 3;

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

const NO_ENTRIES: MemoryEntryRecord[] = [];
const entryKey = (entry: MemoryEntryRecord) => entry.id;

const BULK_REVIEW_MESSAGES = {
  approved: { running: messages.bulkApproving, done: messages.bulkApproved },
  rejected: { running: messages.bulkRejecting, done: messages.bulkRejected },
  pending: { running: messages.bulkReturningToDraft, done: messages.bulkReturnedToDraft },
} satisfies Record<MemoryEntryBulkReviewStatus, unknown>;

/** The locales of the entries a bulk action covers, for the line in the delete dialog. */
function bulkLocalesLabel(
  intl: IntlShape,
  target: TmEntryBulkTarget,
  entries: MemoryEntryRecord[],
): string {
  if (target.kind === "matching") {
    const { sourceLocale, targetLocale } = target.filters;
    if (sourceLocale && targetLocale) {
      return intl.formatMessage(messages.localePair, { sourceLocale, targetLocale });
    }
    if (sourceLocale) {
      return intl.formatMessage(messages.deleteScopeSourceLocale, { locale: sourceLocale });
    }
    return targetLocale
      ? intl.formatMessage(messages.deleteScopeTargetLocale, { locale: targetLocale })
      : intl.formatMessage(messages.deleteScopeAllLocales);
  }
  const pairs = new Set(
    entries.map(({ sourceLocale, targetLocale }) =>
      intl.formatMessage(messages.localePair, { sourceLocale, targetLocale }),
    ),
  );
  return pairs.size === 1
    ? [...pairs][0]!
    : intl.formatMessage(messages.deleteScopeManyPairs, { count: pairs.size });
}

type TmEntryReviewRun = {
  reviewStatus: MemoryEntryBulkReviewStatus;
  target: TmEntryBulkTarget;
  count: number;
  totalKnown: boolean;
};

export const TmEntryExplorer = observer(function TmEntryExplorer({
  organizationSlug,
  memoryId,
  localeCoverage,
  projects,
  entryCount,
  canEdit,
  canReview = false,
  canBulkDelete = false,
  canExport = false,
  onDeleteEntry,
  isDeleting = false,
  result: pageResult,
  emptyActions,
}: {
  organizationSlug: string;
  memoryId: string;
  localeCoverage: string[];
  /** The projects that use the memory, to name the one an entry came from. */
  projects?: MemoryProjectRecord[];
  /** Every entry in the memory, for "N matches of M entries". */
  entryCount?: number | null;
  canEdit: boolean;
  canReview?: boolean;
  canBulkDelete?: boolean;
  canExport?: boolean;
  /** Rejects with the reason, which the confirmation then shows. */
  onDeleteEntry?: (entryId: string) => Promise<unknown>;
  isDeleting?: boolean;
  /** Says what the last action on many entries did, when the page around the list also has one. */
  result?: SelectionResultState;
  emptyActions?: ReactNode;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const { state, searchDraft, setSearchDraft, updateState, clearFilters, openView } =
    useTmEntryListUrlState();
  const pageStore = useOptionalTranslationMemoryDetailStore();
  const ownResult = useSelectionResult();
  const result = pageResult ?? ownResult;
  const bulkFailure = useFailureNotice();
  const deleteFailure = useFailureNotice();
  const [entryDeleteError, setEntryDeleteError] = useState<string | null>(null);
  const [entryToDelete, setEntryToDelete] = useState<string | null>(null);
  const [exportSelection, setExportSelection] = useState<TmExportSelection | null>(null);
  // Progress of a "select all matching" action, which runs one batch per request.
  const [bulkDone, setBulkDone] = useState(0);
  const [bulkStopping, setBulkStopping] = useState(false);
  // The same count for the message afterwards, which runs outside the render that started the action.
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

  const entries = entriesQuery.data?.memoryEntries ?? NO_ENTRIES;
  const deletedRow = useRemovedRow(entries, entryKey, `${filterKey} ${state.cursor ?? ""}`);
  const usage = entriesQuery.data?.usage;
  const total = entriesQuery.data?.total ?? 0;
  const hasMore = entriesQuery.data?.pagination.hasMore ?? Boolean(entriesQuery.data?.nextCursor);
  const selectedEntry = entries.find((entry) => entry.id === state.entry) ?? null;
  const hasFilters = hasTmEntryListFilters(state);
  const visibleEntryIds = entries.map((entry) => entry.id);
  const selectedVisibleEntries = entries.filter((entry) => selectedEntryIds.includes(entry.id));
  const selectedVisibleIds = selectedVisibleEntries.map((entry) => entry.id);
  const allVisibleSelected =
    visibleEntryIds.length > 0 && selectedVisibleIds.length === visibleEntryIds.length;
  const someVisibleSelected = selectedVisibleIds.length > 0 && !allVisibleSelected;
  const matchingScope = allMatchingSelected && allVisibleSelected;
  const selectionCount = matchingScope ? total : selectedVisibleIds.length;
  const pendingDraftCount = reviewSummaryQuery.data?.pending ?? 0;
  const rejectedCount = reviewSummaryQuery.data?.rejected ?? 0;
  const canSelectEntries = canReview || canBulkDelete || canExport;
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

  const refreshMemoryEntries = async () => {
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
  };

  const invalidateMemoryEntries = async () => {
    await refreshMemoryEntries();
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
    onMutate: () => {
      bulkFailure.clear();
      result.clear();
    },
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
    onSuccess: async ({ stopped, updated: count }, { reviewStatus }) => {
      await invalidateMemoryEntries();
      result.show(
        stopped
          ? { reasons: [intl.formatMessage(messages.bulkReviewStopped, { count })] }
          : { title: intl.formatMessage(BULK_REVIEW_MESSAGES[reviewStatus].done, { count }) },
      );
    },
    onError: async (error) => {
      const count = bulkDoneRef.current;
      const title = intl.formatMessage(messages.bulkReviewFailed);
      if (count === 0) {
        bulkFailure.show(title, error);
        return;
      }
      // Batches that finished before the error stay reviewed, so refresh the list.
      await invalidateMemoryEntries();
      bulkFailure.show(
        title,
        intl.formatMessage(messages.bulkReviewInterrupted, { count, reason: error.message }),
      );
    },
    onSettled: () => {
      bulkAbortRef.current = null;
    },
  });

  const bulkDelete = useMutation({
    onMutate: () => {
      bulkFailure.clear();
      deleteFailure.clear();
      result.clear();
    },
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
    onSuccess: async ({ stopped, deleted: count }) => {
      if (state.entry && (matchingScope || selectedVisibleIds.includes(state.entry))) {
        closeEntry();
      }
      await invalidateMemoryEntries();
      store.setConfirmBulkDeleteOpen(false);
      store.clearCleanupRequest();
      result.show(
        stopped
          ? { reasons: [intl.formatMessage(messages.bulkDeleteStopped, { count })] }
          : { title: intl.formatMessage(messages.bulkDeleted, { count }) },
      );
    },
    onError: async (error) => {
      const count = bulkDoneRef.current;
      const title = intl.formatMessage(messages.bulkDeleteFailed);
      if (count === 0) {
        // Another person may have changed these entries, so read them again for the next try.
        await refreshMemoryEntries();
        deleteFailure.show(title, error);
        return;
      }
      // Batches that finished before the error stay deleted, so refresh the list.
      await invalidateMemoryEntries();
      store.setConfirmBulkDeleteOpen(false);
      store.clearCleanupRequest();
      bulkFailure.show(
        title,
        intl.formatMessage(messages.bulkDeleteInterrupted, { count, reason: error.message }),
      );
    },
    onSettled: () => {
      bulkAbortRef.current = null;
    },
  });

  const select = useRangeSelection({
    ids: visibleEntryIds,
    selectedCount: selectionCount,
    onSelect: (entryIds, selected) => {
      if (matchingScope) {
        store.setVisibleSelection(visibleEntryIds, true);
      }
      for (const entryId of entryIds) store.toggleEntryId(entryId, selected);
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
  const cleanupPreviewQuery = useQuery({
    // Under the entries key, so an entry change refreshes it too.
    queryKey: [
      TM_ENTRY_SEARCH_QUERY_KEY,
      organizationSlug,
      memoryId,
      "delete-preview",
      cleanupRequest?.filters ?? null,
    ],
    enabled: cleanupRequest !== null,
    queryFn: ({ signal }) =>
      goSvcClient.memory.entries.list(
        organizationSlug,
        memoryId,
        { ...cleanupRequest?.filters, limit: DELETE_PREVIEW_LIMIT },
        { signal },
      ),
  });
  const deleteTarget: TmEntryBulkTarget = cleanupRequest
    ? { kind: "matching", filters: cleanupRequest.filters }
    : bulkTarget;
  // For a selection across pages, the first entries stand for the rest.
  const deletePreview = cleanupRequest
    ? (cleanupPreviewQuery.data?.memoryEntries ?? [])
    : selectedVisibleEntries;
  const deletePreviewShown = deletePreview.slice(0, DELETE_PREVIEW_LIMIT);
  const deletePreviewMore =
    deletePreviewShown.length > 0 ? deleteDialogCount - deletePreviewShown.length : 0;
  const openExport = (target: TmEntryBulkTarget, count: number) => {
    const pairs = new Set(
      selectedVisibleEntries.map((entry) => `${entry.sourceLocale} ${entry.targetLocale}`),
    );
    setExportSelection({
      target,
      count,
      onePair:
        target.kind === "matching"
          ? Boolean(target.filters.sourceLocale && target.filters.targetLocale)
          : pairs.size === 1,
    });
  };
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
    <Rows tagName="section" spacing="2u" aria-labelledby="tm-entries-heading">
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

      <TmEntrySavedViews
        organizationSlug={organizationSlug}
        memoryId={memoryId}
        state={state}
        onOpen={openView}
      />

      <TmEntryListToolbar
        organizationSlug={organizationSlug}
        state={state}
        searchDraft={searchDraft}
        localeOptions={localeOptions}
        onSearchDraftChange={setSearchDraft}
        onStateChange={updateState}
        onClearFilters={clearFilters}
        reviewCounts={{ pending: pendingDraftCount, rejected: rejectedCount }}
        usage={usage}
      />

      <VisuallyHidden tagName="div" role="status" aria-live="polite">
        {statusMessage}
      </VisuallyHidden>
      {cursorNotice ? (
        <TypographyP size="small" tone="subtle">
          {cursorNotice}
        </TypographyP>
      ) : null}
      {/* An action that stops half way ends the selection, and with it the bar that shows this. */}
      {selectionCount === 0 ? bulkFailure.notice : null}

      {entriesQuery.isLoading ? (
        <Table
          frame="outline"
          stackBelow="medium"
          busy
          aria-label={intl.formatMessage(messages.loadingAria)}
        >
          <TableBody>
            <TableLoadingRows rows={5} columns={[{}, {}, { width: "compact" }]} />
          </TableBody>
        </Table>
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

      {entriesQuery.isSuccess && deletedRow.rows.length === 0 ? (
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

      {entriesQuery.isSuccess && deletedRow.rows.length > 0 ? (
        <Rows spacing="1u">
          {canSelectEntries ? (
            <Box display="flex" alignY="center" spacing="1u" paddingX="1.5u" hideAbove="medium">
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
          <Table
            scrollRef={listRef}
            frame="outline"
            layout="fixed"
            maxHeight="large"
            stickyHeader
            stackBelow="medium"
            rowHover
            busy={entriesQuery.isFetching}
            aria-label={intl.formatMessage(messages.entriesTable)}
          >
            <TableHeader>
              <TableRow>
                {canSelectEntries ? (
                  <TableHead width="icon">
                    <Checkbox
                      checked={
                        allVisibleSelected ? true : someVisibleSelected ? "indeterminate" : false
                      }
                      disabled={bulkBusy}
                      onCheckedChange={(checked) => {
                        store.setVisibleSelection(visibleEntryIds, checked === true);
                      }}
                      aria-label={intl.formatMessage(messages.selectAllAria)}
                    />
                  </TableHead>
                ) : null}
                <TableHead>
                  {" "}
                  {localePair ? (
                    <FormattedMessage
                      {...messages.sourceColumnWithLocale}
                      values={{ locale: <Language locale={localePair.sourceLocale} show="code" /> }}
                    />
                  ) : (
                    <FormattedMessage {...messages.sourceColumn} />
                  )}
                </TableHead>
                <TableHead>
                  {" "}
                  {localePair ? (
                    <FormattedMessage
                      {...messages.targetColumnWithLocale}
                      values={{ locale: <Language locale={localePair.targetLocale} show="code" /> }}
                    />
                  ) : (
                    <FormattedMessage {...messages.targetColumn} />
                  )}
                </TableHead>
                <TableHead width="compact">
                  {" "}
                  <FormattedMessage {...messages.reviewColumn} />
                </TableHead>
                {usage ? (
                  <TableHead width="compact" numeric>
                    <FormattedMessage {...messages.usedColumn} />
                  </TableHead>
                ) : null}
                <TableHead width="icon" hideLabel>
                  <FormattedMessage {...messages.actionsColumn} />
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {deletedRow.rows.map((entry) => {
                const deletedMark = deletedRow.markAt(entry.id);
                const isDeleted = deletedMark !== null;
                const isSelected = entry.id === state.entry;
                const isChecked =
                  !isDeleted && (matchingScope || selectedEntryIds.includes(entry.id));
                return (
                  // A bigger target for the pointer. The keyboard opens the entry with its source text.
                  <TableRow
                    key={entry.id}
                    selected={isSelected || isChecked}
                    onClick={isDeleted ? undefined : () => openEntry(entry)}
                  >
                    {canSelectEntries ? (
                      <TableCell stackAtStart onClick={(event) => event.stopPropagation()}>
                        <Checkbox
                          checked={isChecked}
                          disabled={bulkBusy || isDeleted}
                          onCheckedChange={(checked, { shiftKey }) =>
                            select(entry.id, checked === true, shiftKey)
                          }
                          aria-label={intl.formatMessage(messages.selectEntryAria, {
                            sourceText: entry.sourceText,
                          })}
                        />
                      </TableCell>
                    ) : null}
                    <TableRowHeader overflow="anywhere">
                      <Button
                        type="button"
                        variant="link"
                        align="start"
                        width="shrink"
                        height="content"
                        tone="content"
                        data-entry-id={entry.id}
                        disabled={isDeleted}
                        aria-current={isSelected ? "true" : undefined}
                        onClick={(event) => {
                          event.stopPropagation();
                          openEntry(entry);
                        }}
                      >
                        <MessageText text={entry.sourceText} />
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
                    </TableRowHeader>
                    <TableCell overflow="anywhere">
                      <MessageText text={entry.targetText} />
                    </TableCell>
                    <TableCell>
                      {deletedMark ?? (
                        <Rows spacing="0.25u" alignX="start">
                          <TmEntryReviewBadge status={entry.reviewStatus} />
                          <Text tagName="span" size="xsmall">
                            <TmEntryOrigin origin={entry.provenance} />
                          </Text>
                        </Rows>
                      )}
                    </TableCell>
                    {usage ? (
                      <TableCell numeric>
                        <FormattedNumber value={entry.suggestedCount ?? 0} />
                      </TableCell>
                    ) : null}
                    <TableCell align="end" onClick={(event) => event.stopPropagation()}>
                      {canEdit && !isDeleted ? (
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
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Rows>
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

      {canSelectEntries ? (
        <SelectionBar
          count={reviewRun ? reviewRun.count : selectionCount}
          total={total}
          onSelectAll={() => {
            store.setVisibleSelection(visibleEntryIds, true);
            if (total > entries.length) store.selectAllMatching();
          }}
          onClear={() => {
            store.clearSelection();
            bulkFailure.clear();
          }}
          busy={bulkBusy}
          failure={bulkFailure.notice}
          result={result}
          progress={
            reviewRun
              ? {
                  label: intl.formatMessage(BULK_REVIEW_MESSAGES[reviewRun.reviewStatus].running),
                  completed: reviewRun.target.kind === "matching" ? bulkDone : undefined,
                  total:
                    reviewRun.target.kind === "matching" && reviewRun.totalKnown
                      ? reviewRun.count
                      : undefined,
                  onStop:
                    reviewRun.target.kind === "matching" &&
                    reviewRun.count > TM_ENTRY_BULK_BATCH_SIZE
                      ? stopBulk
                      : undefined,
                  isStopping: bulkStopping,
                }
              : null
          }
        >
          {canReview ? (
            <>
              <SelectionBarAction
                icon={<CheckCircleIcon />}
                tone="success"
                onClick={() => startReview("approved")}
              >
                <FormattedMessage {...messages.approveSelected} />
              </SelectionBarAction>
              <SelectionBarAction
                icon={<XCircleIcon />}
                tone="critical"
                onClick={() => startReview("rejected")}
              >
                <FormattedMessage {...messages.rejectSelected} />
              </SelectionBarAction>
              <SelectionBarAction
                icon={<ArrowCounterClockwiseIcon />}
                tone="warning"
                onClick={() => startReview("pending")}
              >
                <FormattedMessage {...messages.returnSelectedToDraft} />
              </SelectionBarAction>
            </>
          ) : null}
          {canExport ? (
            <SelectionBarAction
              icon={<DownloadSimpleIcon />}
              onClick={() => openExport(bulkTarget, selectionCount)}
            >
              <FormattedMessage {...messages.exportSelected} />
            </SelectionBarAction>
          ) : null}
          {canBulkDelete ? (
            <SelectionBarAction
              icon={<TrashIcon />}
              destructive
              onClick={() => store.setConfirmBulkDeleteOpen(true)}
            >
              <FormattedMessage {...messages.deleteSelected} />
            </SelectionBarAction>
          ) : null}
        </SelectionBar>
      ) : null}

      <ConfirmDialog
        open={entryToDelete !== null}
        onOpenChange={(open) => {
          if (open) return;
          setEntryToDelete(null);
          setEntryDeleteError(null);
        }}
        title={<FormattedMessage {...messages.confirmEntryDeleteTitle} />}
        description={<FormattedMessage {...messages.confirmEntryDeleteBody} />}
        cancelLabel={<FormattedMessage {...messages.cancelBulkDelete} />}
        confirmLabel={<FormattedMessage {...messages.confirmEntryDeleteAction} />}
        icon={TrashIcon}
        destructive
        pending={isDeleting}
        error={entryDeleteError}
        onConfirm={() => {
          if (!entryToDelete || !onDeleteEntry) return;
          setEntryDeleteError(null);
          onDeleteEntry(entryToDelete).then(
            () => {
              const entry = entries.find(({ id }) => id === entryToDelete);
              if (entry) deletedRow.remove(entry, intl.formatMessage(doneMarkMessages.deleted));
              setEntryToDelete(null);
              void refreshMemoryEntries();
            },
            (error: Error) => setEntryDeleteError(error.message),
          );
        }}
      />

      <AlertDialog
        // The export opens over this dialog, which comes back when it closes.
        open={(confirmBulkDeleteOpen || cleanupRequest !== null) && exportSelection === null}
        onOpenChange={(nextOpen) => {
          if (bulkDelete.isPending || nextOpen) {
            return;
          }
          store.setConfirmBulkDeleteOpen(false);
          store.clearCleanupRequest();
          deleteFailure.clear();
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
              spacing="1u"
              borderRadius="medium"
              border="standard"
              background="faint"
              paddingX="1.5u"
              paddingY="1u"
            >
              {deletePreviewShown.map((entry) => (
                <TypographyP lineClamp={1} key={entry.id} size="small">
                  <FormattedMessage
                    {...messages.deletePreviewPair}
                    values={{
                      sourceText: (
                        <Text tagName="span" weight="medium" size="inherit">
                          <MessageText text={entry.sourceText} />
                        </Text>
                      ),
                      targetText: entry.targetText,
                    }}
                  />
                </TypographyP>
              ))}
              {deletePreviewMore > 0 ? (
                <TypographyP size="xsmall" tone="subtle">
                  <FormattedMessage
                    {...messages.deletePreviewMore}
                    values={{ count: deletePreviewMore }}
                  />
                </TypographyP>
              ) : null}
            </Box>
          ) : null}
          <TypographyP size="small" tone="subtle">
            <FormattedMessage
              {...(cleanupRequest ? messages.deleteScopeWholeMemory : messages.deleteScope)}
              values={{
                count: deleteDialogCount,
                total: cleanupRequest ? (entryCount ?? deleteDialogCount) : total,
                locales: bulkLocalesLabel(intl, deleteTarget, selectedVisibleEntries),
              }}
            />
          </TypographyP>
          {canExport && !bulkDelete.isPending ? (
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.deleteExportHint} />
              </TypographyP>
              <Button
                type="button"
                size="sm"
                variant="link"
                onClick={() => openExport(deleteTarget, deleteDialogCount)}
              >
                <FormattedMessage {...messages.exportSelected} />
              </Button>
            </Row>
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
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.bulkDeletingHint} />
              </TypographyP>
            </Box>
          ) : null}
          {deleteFailure.notice}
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
              onClick={() => bulkDelete.mutate(deleteTarget)}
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

      {exportSelection ? (
        <TmExportSelectionDialog
          organizationSlug={organizationSlug}
          memoryId={memoryId}
          selection={exportSelection}
          onExported={(count) =>
            result.show({ title: intl.formatMessage(exportMessages.done, { count }) })
          }
          onClose={() => setExportSelection(null)}
        />
      ) : null}

      <TmEntryDetailSheet
        organizationSlug={organizationSlug}
        memoryId={memoryId}
        entryId={state.entry ?? null}
        localeCoverage={localeCoverage}
        projects={projects}
        canEdit={canEdit}
        canReview={canReview}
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
    </Rows>
  );
});
