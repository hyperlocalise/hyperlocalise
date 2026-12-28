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
import { useExternalTmsEnabled } from "@/components/app-shell/store/app-shell-store-context";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";

import type { MemoryEntryRecord, MemoryProjectRecord } from "@/api/routes/memory/memory.schema";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { useSelectionResult } from "@/components/ui/selection-result";
import type { SelectionResultState } from "@/components/ui/selection-result";
import type { MemoryEntryBulkReviewStatus } from "@/lib/go-svc/go-svc-memory-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { translationMemoryQueryKey } from "@/lib/memory/translation-memory-query";
import { externalTmsProviderKinds } from "@/lib/providers/contracts/external-tms-provider-kind";
import { MemoryEntriesView } from "@/packages/memories/browsing-entries/memory-entries-view";
import { selectedMemoryEntries } from "@/packages/memories/browsing-entries/memory-entry-selection";
import { MemoryEntryToolbar } from "@/packages/memories/browsing-entries/memory-entry-toolbar";
import {
  DeleteMemoryEntriesDialog,
  MEMORY_ENTRY_DELETE_PREVIEW_LIMIT,
} from "@/packages/memories/deleting-entries/delete-memory-entries-dialog";
import type { MemoryEntry } from "@/packages/memories/describing-entries/memory-entry";
import { memoryLocaleOptions } from "@/packages/memories/describing-entries/memory-locale-options";

import { TM_ENTRY_DETAIL_QUERY_KEY } from "./tm-entry-detail";
import { TmEntrySavedViews } from "./tm-entry-saved-views";
import {
  canGoToPreviousTmEntryPage,
  hasTmEntryListFilters,
  readTmEntryScrollOffset,
  tmEntryCursorStackStorageKey,
  tmEntryListFilterKey,
  tmEntryListStateToApiQuery,
  tmEntryListStateToBulkFilters,
  tmEntryScrollStorageKey,
  writeTmEntryScrollOffset,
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
import { exportSelectedEntriesDialogMessages as exportMessages } from "@/packages/memories/exporting-entries/export-selected-entries-dialog.messages";
import {
  WorkspaceExportSelectedEntriesDialog,
  type MemoryExportSelection,
} from "./workspace-export-selected-entries-dialog";
import { useTmEntryListUrlState } from "./use-tm-entry-list-url-state";
import { workspaceMemoryEntriesMessages as messages } from "./workspace-memory-entries.messages";
import { WorkspaceMemoryEntrySheet } from "./workspace-memory-entry-sheet";
import { TranslationMemoryDetailStore } from "../store/translation-memory-detail-store";
import { useOptionalTranslationMemoryDetailStore } from "../store/translation-memory-detail-store-context";

const NO_ENTRIES: MemoryEntryRecord[] = [];

const REVIEW_DONE_MESSAGES = {
  approved: messages.bulkApproved,
  rejected: messages.bulkRejected,
  pending: messages.bulkReturnedToDraft,
} satisfies Record<MemoryEntryBulkReviewStatus, unknown>;

type TmEntryReviewRun = {
  reviewStatus: MemoryEntryBulkReviewStatus;
  target: TmEntryBulkTarget;
  count: number;
  totalKnown: boolean;
};

/** Loads a memory's entries, by the filters in the address, and saves what people do with them. */
export const WorkspaceMemoryEntries = observer(function WorkspaceMemoryEntries({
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
  /** Says what the last action on many entries did, when the page around the list also has one. */
  result?: SelectionResultState;
  emptyActions?: ReactNode;
}) {
  const intl = useIntl();
  const externalTmsEnabled = useExternalTmsEnabled();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const { state, searchDraft, setSearchDraft, updateState, clearFilters, openView } =
    useTmEntryListUrlState();
  const pageStore = useOptionalTranslationMemoryDetailStore();
  const ownResult = useSelectionResult();
  const result = pageResult ?? ownResult;
  const bulkFailure = useFailureNotice();
  const deleteFailure = useFailureNotice();
  const [exportSelection, setExportSelection] = useState<MemoryExportSelection | null>(null);
  // Progress of a "select all matching" action, which runs one batch per request.
  const [bulkDone, setBulkDone] = useState(0);
  const [bulkStopping, setBulkStopping] = useState(false);
  // The same count for the message afterwards, which runs outside the render that started the action.
  const bulkDoneRef = useRef(0);
  const bulkAbortRef = useRef<AbortController | null>(null);
  const [localStore] = useState(() => new TranslationMemoryDetailStore());
  const store = pageStore ?? localStore;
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
    () => memoryLocaleOptions([...localeCoverage, state.sourceLocale, state.targetLocale]),
    [localeCoverage, state.sourceLocale, state.targetLocale],
  );
  const membersQuery = useQuery({
    queryKey: ["org-members", organizationSlug, "tm-entry-creators"],
    queryFn: () => goSvcClient.member.list(organizationSlug),
    staleTime: 60_000,
    retry: false,
  });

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
  const usage = entriesQuery.data?.usage;
  const total = entriesQuery.data?.total ?? 0;
  const hasMore = entriesQuery.data?.pagination.hasMore ?? Boolean(entriesQuery.data?.nextCursor);
  const chosen = selectedMemoryEntries(store, entries, total);
  const bulkTarget: TmEntryBulkTarget = chosen.isEveryMatch
    ? { kind: "matching", filters: tmEntryListStateToBulkFilters(state) }
    : {
        kind: "entries",
        entries: chosen.entries.map((entry) => ({ id: entry.id, version: entry.version })),
      };

  const persistScroll = () => {
    if (listRef.current) {
      writeTmEntryScrollOffset(tmEntryScrollStorageKey(memoryId), listRef.current.scrollTop);
    }
  };

  const openEntry = (entry: MemoryEntry, options?: { edit?: boolean }) => {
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
          : { title: intl.formatMessage(REVIEW_DONE_MESSAGES[reviewStatus], { count }) },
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
      if (
        state.entry &&
        (chosen.isEveryMatch || chosen.entries.some(({ id }) => id === state.entry))
      ) {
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

  const deleteDialogCount = cleanupRequest ? cleanupRequest.count : chosen.count;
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
        { ...cleanupRequest?.filters, limit: MEMORY_ENTRY_DELETE_PREVIEW_LIMIT },
        { signal },
      ),
  });
  const deleteTarget: TmEntryBulkTarget = cleanupRequest
    ? { kind: "matching", filters: cleanupRequest.filters }
    : bulkTarget;
  const deletePreview = cleanupRequest
    ? (cleanupPreviewQuery.data?.memoryEntries ?? [])
    : chosen.entries;
  const openExport = (target: TmEntryBulkTarget, count: number) => {
    const pairs = new Set(
      chosen.entries.map((entry) => `${entry.sourceLocale} ${entry.targetLocale}`),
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
  const bulkDeleteBatched = cleanupRequest !== null || chosen.isEveryMatch;
  // What a review runs on is fixed when it starts: the filters can change while it is going.
  const reviewRun = bulkReview.isPending ? bulkReview.variables : null;
  const startReview = (reviewStatus: TmEntryReviewRun["reviewStatus"]) =>
    bulkReview.mutate({
      reviewStatus,
      target: bulkTarget,
      count: chosen.count,
      // Entries that already have the new status are left out, so the whole list is the total only
      // when it is filtered to another status.
      totalKnown: state.reviewStatus !== undefined && state.reviewStatus !== reviewStatus,
    });

  const deleteFilters = deleteTarget.kind === "matching" ? deleteTarget.filters : null;
  const isBatchedReview = reviewRun?.target.kind === "matching";

  return (
    <>
      <MemoryEntriesView
        controls={
          <>
            <TmEntrySavedViews
              organizationSlug={organizationSlug}
              memoryId={memoryId}
              state={state}
              onOpen={openView}
            />
            <MemoryEntryToolbar
              state={state}
              searchDraft={searchDraft}
              localeOptions={localeOptions}
              providers={
                externalTmsEnabled
                  ? externalTmsProviderKinds
                  : // A saved view can still ask for one, and shows what it asks for.
                    state.provider
                    ? [state.provider]
                    : []
              }
              members={(membersQuery.data?.members ?? []).filter(
                (member) => member.status === "active",
              )}
              membersLoading={membersQuery.isLoading}
              onSearchDraftChange={setSearchDraft}
              onStateChange={updateState}
              onClearFilters={() => clearFilters()}
              reviewCounts={{
                pending: reviewSummaryQuery.data?.pending ?? 0,
                rejected: reviewSummaryQuery.data?.rejected ?? 0,
              }}
              usage={usage}
            />
          </>
        }
        query={{
          isLoading: entriesQuery.isLoading,
          isFetching: entriesQuery.isFetching,
          isSuccess: entriesQuery.isSuccess,
          // The list starts again by itself when its page is no longer valid.
          error:
            entriesQuery.isError && !isInvalidCursorError(entriesQuery.error)
              ? entriesQuery.error.message
              : null,
          onRetry: () => void entriesQuery.refetch(),
        }}
        entries={entries}
        total={total}
        entryCount={entryCount}
        usage={usage}
        filters={state}
        isFiltered={hasTmEntryListFilters(state)}
        nothingFound={{
          query: state.search,
          isFiltered: hasTmEntryListFilters({ ...state, search: "" }),
          onClearSearch: () => setSearchDraft(""),
          onClearFilters: () => clearFilters({ keepSearch: true }),
        }}
        onFiltersChange={updateState}
        pageKey={`${filterKey} ${state.cursor ?? ""}`}
        paging={{
          hasNext: hasMore,
          hasPrevious: canGoPrevious,
          isPastFirst: Boolean(state.cursor),
          onNext: goNext,
          onPrevious: goPrevious,
        }}
        notice={cursorNotice}
        listRef={listRef}
        openEntryId={state.entry}
        onOpenEntry={openEntry}
        canEdit={canEdit}
        canReview={canReview}
        canDelete={canBulkDelete}
        canExport={canExport}
        selection={store}
        busy={bulkBusy}
        reviewRun={
          reviewRun
            ? {
                reviewStatus: reviewRun.reviewStatus,
                count: reviewRun.count,
                completed: isBatchedReview ? bulkDone : undefined,
                total: isBatchedReview && reviewRun.totalKnown ? reviewRun.count : undefined,
                onStop:
                  isBatchedReview && reviewRun.count > TM_ENTRY_BULK_BATCH_SIZE
                    ? stopBulk
                    : undefined,
                isStopping: bulkStopping,
              }
            : null
        }
        failure={bulkFailure.notice}
        onClearFailure={bulkFailure.clear}
        result={result}
        onReview={startReview}
        onExport={() => openExport(bulkTarget, chosen.count)}
        onDelete={() => store.setConfirmBulkDeleteOpen(true)}
        onDeleteEntry={async (entry) => onDeleteEntry?.(entry.id)}
        onEntryDeleted={() => void refreshMemoryEntries()}
        emptyActions={emptyActions}
      />

      <DeleteMemoryEntriesDialog
        // The export opens over this dialog, which comes back when it closes.
        open={(confirmBulkDeleteOpen || cleanupRequest !== null) && exportSelection === null}
        reason={cleanupRequest?.kind ?? (chosen.isEveryMatch ? "matching" : "selected")}
        count={deleteDialogCount}
        total={cleanupRequest ? (entryCount ?? deleteDialogCount) : total}
        entries={deletePreview}
        filters={deleteFilters}
        pending={bulkDelete.isPending}
        progress={
          bulkDelete.isPending && bulkDeleteBatched
            ? { completed: bulkDone, isStopping: bulkStopping, onStop: stopBulk }
            : null
        }
        failure={deleteFailure.notice}
        onExport={canExport ? () => openExport(deleteTarget, deleteDialogCount) : undefined}
        onDelete={() => bulkDelete.mutate(deleteTarget)}
        onClose={() => {
          store.setConfirmBulkDeleteOpen(false);
          store.clearCleanupRequest();
          deleteFailure.clear();
        }}
      />

      {exportSelection ? (
        <WorkspaceExportSelectedEntriesDialog
          organizationSlug={organizationSlug}
          memoryId={memoryId}
          selection={exportSelection}
          onExported={(count) =>
            result.show({ title: intl.formatMessage(exportMessages.done, { count }) })
          }
          onClose={() => setExportSelection(null)}
        />
      ) : null}

      <WorkspaceMemoryEntrySheet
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
    </>
  );
});
