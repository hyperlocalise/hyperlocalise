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
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { DotsThreeIcon, EraserIcon, TrashIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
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
import { TmFindReplace } from "./tm-find-replace";
import { serializeCsvRows } from "@/lib/csv/serialize-csv-rows";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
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
  tmEntryListStateToApiQuery,
  tmEntryScrollStorageKey,
  writeTmEntryScrollOffset,
} from "./tm-entry-list-state";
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
  fetchTmEntryReviewSummary,
  tmEntryReviewSummaryQueryKey,
} from "./tm-entry-review";
import { useTmEntryListUrlState } from "./use-tm-entry-list-url-state";
import { TranslationMemoryDetailStore } from "../store/translation-memory-detail-store";
import { useOptionalTranslationMemoryDetailStore } from "../store/translation-memory-detail-store-context";

export const TmEntryExplorer = observer(function TmEntryExplorer({
  organizationSlug,
  memoryId,
  localeCoverage,
  canEdit,
  canExport = false,
  canReview = false,
  canBulkDelete = false,
  canManageMemories = false,
  onDeleteEntry,
  isDeleting = false,
  toolbarActions,
  emptyActions,
}: {
  organizationSlug: string;
  memoryId: string;
  localeCoverage: string[];
  canEdit: boolean;
  canExport?: boolean;
  canReview?: boolean;
  canBulkDelete?: boolean;
  canManageMemories?: boolean;
  onDeleteEntry?: (entryId: string) => void;
  isDeleting?: boolean;
  toolbarActions?: ReactNode;
  emptyActions?: ReactNode;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const { state, searchDraft, setSearchDraft, updateState, clearFilters } =
    useTmEntryListUrlState();
  const pageStore = useOptionalTranslationMemoryDetailStore();
  const [replaceEntries, setReplaceEntries] = useState<MemoryEntryRecord[] | null>(null);
  const [entryToDelete, setEntryToDelete] = useState<string | null>(null);
  const localStore = useMemo(
    () => new TranslationMemoryDetailStore(organizationSlug, memoryId),
    [organizationSlug, memoryId],
  );
  const store = pageStore ?? localStore;
  const selectedEntryIds = store.selectedEntryIds;
  const confirmBulkDeleteOpen = store.confirmBulkDeleteOpen;
  const cursorNotice = store.cursorNotice;
  const startInEditMode = store.startInEditMode;
  const cursorStack = store.cursorStack;
  const listRef = useRef<HTMLDivElement>(null);
  const requestIdRef = useRef(0);
  const apiQuery = tmEntryListStateToApiQuery(state);
  const cursorStackKey = tmEntryCursorStackStorageKey(memoryId, state);

  useEffect(() => {
    setExpandedKey(null);
    store.loadCursorStack(cursorStackKey);
  }, [cursorStackKey, store]);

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

  // The service allows up to 100 entries in one atomic review or deletion.
  const selectionLimit = 100;
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const expandSelection = useMutation({
    mutationFn: async () => {
      const query = tmEntryListStateToApiQuery(state, { cursor: null, limit: selectionLimit });
      const result = await goSvcClient.memory.entries.list(organizationSlug, memoryId, {
        ...query,
        limit: selectionLimit,
      });
      if (result.total !== result.memoryEntries.length || result.total > selectionLimit)
        throw new Error("Selection changed");
      return { key: cursorStackKey, entries: result.memoryEntries as MemoryEntryRecord[] };
    },
    onSuccess: (result) => {
      if (result.key !== cursorStackKey) return;
      setExpandedKey(result.key);
      store.setVisibleSelection(
        result.entries.map((item) => item.id),
        true,
      );
    },
    onError: () => toast.error(intl.formatMessage(messages.error)),
  });
  const expanded = expandedKey === cursorStackKey && expandSelection.data?.key === cursorStackKey;
  const entries =
    expanded && expandSelection.data
      ? expandSelection.data.entries
      : (entriesQuery.data?.memoryEntries ?? []);
  const total = entriesQuery.data?.total ?? 0;
  const hasMore =
    !expanded && (entriesQuery.data?.pagination.hasMore ?? Boolean(entriesQuery.data?.nextCursor));
  const selectedEntry = entries.find((entry) => entry.id === state.entry) ?? null;
  const hasFilters = getActiveTmEntryFilterChips(state).length > 0;
  const visibleEntryIds = entries.map((entry) => entry.id);
  const selectedVisibleEntries = entries.filter((entry) => selectedEntryIds.includes(entry.id));
  const selectedVisibleIds = selectedVisibleEntries.map((entry) => entry.id);
  const allVisibleSelected =
    visibleEntryIds.length > 0 && selectedVisibleIds.length === visibleEntryIds.length;
  const someVisibleSelected = selectedVisibleIds.length > 0 && !allVisibleSelected;
  const pendingDraftCount = reviewSummaryQuery.data?.pending ?? 0;
  const showReviewQueue =
    pendingDraftCount > 0 && state.reviewStatus !== "pending" && !state.sameAsSource;
  const canSelectEntries = canReview || canBulkDelete || canExport;
  const exportSelected = () => {
    const csv = serializeCsvRows([
      ["source_locale", "target_locale", "source_text", "target_text", "review_status"],
      ...selectedVisibleEntries.map((entry) =>
        [
          entry.sourceLocale,
          entry.targetLocale,
          entry.sourceText,
          entry.targetText,
          entry.reviewStatus,
        ].map((value) => (/^\s*[=+@-]/.test(value) ? "'" + value : value)),
      ),
    ]);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "translation-units.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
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
        queryKey: ["translation-memory", organizationSlug, memoryId],
      }),
      queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] }),
      queryClient.invalidateQueries({
        queryKey: [TM_ENTRY_SEARCH_QUERY_KEY, organizationSlug, memoryId],
      }),
      queryClient.invalidateQueries({
        queryKey: tmEntryReviewSummaryQueryKey(organizationSlug, memoryId),
      }),
      queryClient.invalidateQueries({
        queryKey: [TM_ENTRY_DETAIL_QUERY_KEY, organizationSlug, memoryId],
      }),
    ]);
    setExpandedKey(null);
    store.clearSelection();
  };

  const rowLayout = cn(
    "grid gap-3 px-4 md:items-center",
    canSelectEntries
      ? "md:grid-cols-[1.25rem_minmax(0,1fr)_minmax(0,1fr)_7rem_7rem_2rem]"
      : "md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_7rem_7rem_2rem]",
  );
  const bulkReview = useMutation({
    mutationFn: (reviewStatus: "approved" | "rejected") =>
      bulkReviewTmEntries({
        client: goSvcClient,
        organizationSlug,
        memoryId,
        entries: selectedVisibleEntries.map((entry) => ({
          id: entry.id,
          version: entry.version,
        })),
        reviewStatus,
        fallbackMessage: intl.formatMessage(messages.bulkReviewFailed),
      }),
    onSuccess: async (result, reviewStatus) => {
      await invalidateMemoryEntries();
      toast.success(
        intl.formatMessage(
          reviewStatus === "approved" ? messages.bulkApproved : messages.bulkRejected,
          {
            count: result.updated,
          },
        ),
      );
    },
    onError: (error) => toast.error(error.message),
  });

  const bulkDelete = useMutation({
    mutationFn: () =>
      bulkDeleteTmEntries({
        client: goSvcClient,
        organizationSlug,
        memoryId,
        entryIds: selectedVisibleIds,
        fallbackMessage: intl.formatMessage(messages.bulkDeleteFailed),
      }),
    onSuccess: async (result) => {
      if (state.entry && selectedVisibleIds.includes(state.entry)) {
        closeEntry();
      }
      await invalidateMemoryEntries();
      store.setConfirmBulkDeleteOpen(false);
      toast.success(intl.formatMessage(messages.bulkDeleted, { count: result.deleted }));
    },
    onError: (error) => toast.error(error.message),
  });

  const goNext = () => {
    const nextCursor = entriesQuery.data?.nextCursor;
    if (!nextCursor) {
      return;
    }
    persistScroll();
    store.pushCursor(cursorStackKey, state.cursor ?? "");
    updateState({ cursor: nextCursor });
  };

  const canGoPrevious =
    !expanded &&
    canGoToPreviousTmEntryPage({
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

  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-semibold">
          <FormattedMessage
            defaultMessage="Translation units"
            id="/friMiLqqA"
            description="Units table heading"
          />
        </h2>
        {entriesQuery.isSuccess && (
          <span className="text-sm text-muted-foreground">{statusMessage}</span>
        )}
        <div className="ms-auto flex flex-wrap gap-1">
          {([undefined, "pending", "rejected"] as const).map((status) => (
            <button
              type="button"
              key={status ?? "all"}
              className="rounded-lg px-3 py-2 text-[13px] hover:bg-muted aria-pressed:bg-primary/10 aria-pressed:font-semibold aria-pressed:text-primary"
              aria-pressed={state.reviewStatus === status}
              onClick={() => updateState({ reviewStatus: status, sameAsSource: undefined })}
            >
              {status ? (
                <>
                  <FormattedMessage
                    {...(status === "pending" ? messages.cleanupDrafts : messages.cleanupRejected)}
                  />
                  {reviewSummaryQuery.data &&
                    ` · ${intl.formatNumber(reviewSummaryQuery.data[status])}`}
                </>
              ) : (
                <FormattedMessage
                  defaultMessage="All units"
                  id="cCyxnt7Yf/"
                  description="Clear review filter"
                />
              )}
            </button>
          ))}
        </div>
      </div>
      <TmEntryListToolbar
        state={state}
        searchDraft={searchDraft}
        localeOptions={localeOptions}
        onSearchDraftChange={setSearchDraft}
        onStateChange={updateState}
        onClearFilters={clearFilters}
        actions={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button type="button" variant="outline" size="sm" className="gap-1.5" />}
              >
                <EraserIcon className="size-3.5" />
                <FormattedMessage {...messages.cleanupLabel} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-48">
                <DropdownMenuItem
                  onClick={() => updateState({ reviewStatus: "pending", sameAsSource: undefined })}
                >
                  <FormattedMessage {...messages.cleanupDrafts} />
                  {pendingDraftCount > 0 ? ` (${pendingDraftCount})` : ""}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    updateState({
                      reviewStatus: "rejected",
                      sameAsSource: undefined,
                    })
                  }
                >
                  <FormattedMessage {...messages.cleanupRejected} />
                  {reviewSummaryQuery.data?.rejected
                    ? ` (${reviewSummaryQuery.data.rejected})`
                    : ""}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    updateState({
                      sameAsSource: true,
                      reviewStatus: undefined,
                    })
                  }
                >
                  <FormattedMessage {...messages.cleanupSameAsSource} />
                  {reviewSummaryQuery.data?.sameAsSource
                    ? ` (${reviewSummaryQuery.data.sameAsSource})`
                    : ""}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    updateState({
                      origin: "file_job",
                      sameAsSource: undefined,
                    })
                  }
                >
                  <FormattedMessage {...messages.cleanupJobOrigin} />
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {canEdit && canReview && (
              <Button
                variant="outline"
                size="sm"
                disabled={!entries.length}
                onClick={() => setReplaceEntries(entries)}
              >
                <FormattedMessage
                  defaultMessage="Find and replace…"
                  id="so2OjHW3X0"
                  description="Open replacement preview"
                />
              </Button>
            )}
            {toolbarActions}
          </>
        }
      />

      {replaceEntries && (
        <TmFindReplace
          entries={replaceEntries}
          organizationSlug={organizationSlug}
          memoryId={memoryId}
          onSaved={invalidateMemoryEntries}
          onClose={() => setReplaceEntries(null)}
        />
      )}
      {showReviewQueue ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3">
          <div className="grid gap-1">
            <TypographyP size="small" weight="medium">
              <FormattedMessage
                {...messages.reviewQueueTitle}
                values={{ count: pendingDraftCount }}
              />
            </TypographyP>
            <TypographyP size="xsmall" tone="subtle">
              <FormattedMessage {...messages.reviewQueueBody} />
            </TypographyP>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => updateState({ reviewStatus: "pending", sameAsSource: undefined })}
          >
            <FormattedMessage {...messages.reviewDrafts} />
          </Button>
        </div>
      ) : null}

      {canSelectEntries && selectedVisibleIds.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-4 py-3">
          <TypographyP size="small" weight="medium" aria-live="polite">
            <FormattedMessage
              {...messages.selectedScope}
              values={{ selected: selectedVisibleIds.length, total }}
            />
          </TypographyP>
          {allVisibleSelected && total > entries.length && total <= selectionLimit && (
            <Button
              variant="link"
              size="sm"
              disabled={expandSelection.isPending}
              onClick={() => expandSelection.mutate()}
            >
              <FormattedMessage
                defaultMessage="Select all {count, number} matches"
                id="ywMdZD5XpH"
                values={{ count: total }}
                description="Expand to every matching unit"
              />
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setExpandedKey(null);
              store.clearSelection();
            }}
          >
            <FormattedMessage {...messages.clearSelection} />
          </Button>
          {canReview ? (
            <>
              <Button
                type="button"
                size="sm"
                disabled={expandSelection.isPending || bulkReview.isPending || bulkDelete.isPending}
                onClick={() => bulkReview.mutate("approved")}
              >
                <FormattedMessage {...messages.approveSelected} />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={expandSelection.isPending || bulkReview.isPending || bulkDelete.isPending}
                onClick={() => bulkReview.mutate("rejected")}
              >
                <FormattedMessage {...messages.rejectSelected} />
              </Button>
            </>
          ) : null}
          {canExport && (
            <Button size="sm" variant="outline" onClick={exportSelected}>
              <FormattedMessage
                defaultMessage="Export selected"
                id="1W14/mqDia"
                description="Download selected units as CSV"
              />
            </Button>
          )}
          {canBulkDelete ? (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={expandSelection.isPending || bulkReview.isPending || bulkDelete.isPending}
              onClick={() => store.setConfirmBulkDeleteOpen(true)}
            >
              <FormattedMessage {...messages.deleteSelected} />
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="sr-only" role="status" aria-live="polite">
        {statusMessage}
      </div>
      {cursorNotice ? (
        <TypographyP size="small" tone="subtle">
          {cursorNotice}
        </TypographyP>
      ) : null}

      {selectedEntry ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
          <TypographyP size="small" weight="medium">
            <FormattedMessage {...messages.selectedEntry} />
          </TypographyP>
          <Button type="button" size="sm" variant="outline" onClick={closeEntry}>
            <FormattedMessage {...messages.closeEntry} />
          </Button>
        </div>
      ) : null}

      {entriesQuery.isLoading ? (
        <div
          className="overflow-hidden rounded-lg border border-border"
          aria-busy="true"
          aria-label={intl.formatMessage(messages.loadingAria)}
        >
          {Array.from({ length: 5 }).map((_, index) => (
            <div
              key={index}
              className="grid gap-2 border-b border-border px-4 py-3 last:border-b-0 md:grid-cols-[1fr_1fr_auto]"
            >
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-8 w-24" />
            </div>
          ))}
        </div>
      ) : null}

      {entriesQuery.isError && !isInvalidCursorError(entriesQuery.error) ? (
        <div className="grid gap-3 rounded-lg border border-border px-4 py-10 text-center">
          <TypographyP size="small" tone="subtle">
            {entriesQuery.error instanceof Error
              ? entriesQuery.error.message
              : intl.formatMessage(messages.error)}
          </TypographyP>
          <div>
            <Button type="button" variant="outline" onClick={() => entriesQuery.refetch()}>
              <FormattedMessage {...messages.retry} />
            </Button>
          </div>
        </div>
      ) : null}

      {entriesQuery.isSuccess && entries.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-lg border border-border px-4 py-10 text-center">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...(hasFilters ? messages.empty : messages.emptyNoFilters)} />
          </TypographyP>
          {!hasFilters && emptyActions ? (
            <div className="flex flex-wrap items-center justify-center gap-2">{emptyActions}</div>
          ) : null}
        </div>
      ) : null}

      {entriesQuery.isSuccess && entries.length > 0 ? (
        <div
          ref={listRef}
          className="max-h-[40rem] overflow-auto rounded-lg border border-border"
          aria-busy={entriesQuery.isFetching}
        >
          <div
            className={cn(
              rowLayout,
              "border-b bg-muted/50 py-3 text-xs font-semibold text-muted-foreground",
            )}
          >
            {canSelectEntries && (
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={
                    allVisibleSelected ? true : someVisibleSelected ? "indeterminate" : false
                  }
                  onCheckedChange={(checked) =>
                    store.setVisibleSelection(visibleEntryIds, checked === true)
                  }
                  aria-label={intl.formatMessage(messages.selectAllAria)}
                />
                <span className="md:hidden">
                  <FormattedMessage {...messages.selectAllAria} />
                </span>
              </label>
            )}
            <span className="hidden md:inline">
              <FormattedMessage
                defaultMessage="Source"
                id="IfXjNav+cu"
                description="Unit source column"
              />
              {state.sourceLocale && ` · ${state.sourceLocale}`}
            </span>
            <span className="hidden md:inline">
              <FormattedMessage
                defaultMessage="Translation"
                id="JndzSJHZXi"
                description="Unit translation column"
              />
              {state.targetLocale && ` · ${state.targetLocale}`}
            </span>
            <span className="hidden md:inline">
              <FormattedMessage
                defaultMessage="Review"
                id="TKI4IvKWef"
                description="Unit status column"
              />
            </span>
            <span className="hidden md:inline">
              <FormattedMessage
                defaultMessage="Origin"
                id="CWrf0Ig0lK"
                description="Unit origin column"
              />
            </span>
          </div>
          {entries.map((entry) => {
            const isSelected = entry.id === state.entry;
            const isChecked = selectedEntryIds.includes(entry.id);
            const reviewLabel =
              entry.reviewStatus === "approved"
                ? intl.formatMessage(messages.reviewApproved)
                : entry.reviewStatus === "rejected"
                  ? intl.formatMessage(messages.reviewRejected)
                  : intl.formatMessage(messages.reviewPending);
            const originLabel =
              entry.provenance === "file_job"
                ? intl.formatMessage(messages.originFileJob)
                : entry.provenance === "approved_job"
                  ? intl.formatMessage(messages.originApprovedJob)
                  : entry.provenance === "import"
                    ? intl.formatMessage(messages.originImport)
                    : entry.provenance === "sync"
                      ? intl.formatMessage(messages.originSync)
                      : intl.formatMessage(messages.originManual);
            return (
              <div
                key={entry.id}
                data-entry-id={entry.id}
                role="button"
                tabIndex={0}
                aria-current={isSelected ? "true" : undefined}
                aria-label={intl.formatMessage(messages.openEntryAria, {
                  sourceText: entry.sourceText,
                })}
                className={cn(
                  rowLayout,
                  "cursor-pointer border-b py-3.5 wrap-anywhere last:border-b-0 hover:bg-muted/40",
                  (isChecked || isSelected) && "bg-primary/5",
                )}
                onClick={() => openEntry(entry)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    openEntry(entry);
                  }
                }}
              >
                {canSelectEntries ? (
                  <div
                    onClick={(event) => event.stopPropagation()}
                    onKeyDown={(event) => event.stopPropagation()}
                  >
                    <Checkbox
                      checked={isChecked}
                      onCheckedChange={(checked) => {
                        store.toggleEntryId(entry.id, checked === true);
                      }}
                      aria-label={intl.formatMessage(messages.selectEntryAria, {
                        sourceText: entry.sourceText,
                      })}
                    />
                  </div>
                ) : null}
                <div>
                  <TypographyP size="small" weight="medium">
                    {entry.sourceText}
                  </TypographyP>
                  <TypographyP size="xsmall" tone="subtle">
                    <FormattedMessage
                      {...messages.localePair}
                      values={{
                        sourceLocale: formatLocaleOptionLabel(intl, entry.sourceLocale),
                        targetLocale: formatLocaleOptionLabel(intl, entry.targetLocale),
                      }}
                    />
                  </TypographyP>
                </div>
                <p className="text-sm" lang={entry.targetLocale}>
                  {entry.targetText}
                </p>
                <Badge
                  variant="secondary"
                  className={cn(
                    "rounded-full px-2.5 py-1",
                    entry.reviewStatus === "approved"
                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : entry.reviewStatus === "rejected"
                        ? "bg-destructive/10 text-destructive"
                        : "bg-amber-500/10 text-amber-800 dark:text-amber-300",
                  )}
                >
                  {reviewLabel}
                </Badge>
                <span className="text-[13px] text-muted-foreground">{originLabel}</span>
                {canEdit && (
                  <div
                    onClick={(event) => event.stopPropagation()}
                    onKeyDown={(event) => event.stopPropagation()}
                  >
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            aria-label={intl.formatMessage(
                              {
                                defaultMessage: "Actions for {source}",
                                id: "rNObrYDB1j",
                                description: "Entry actions",
                              },
                              { source: entry.sourceText },
                            )}
                          />
                        }
                      >
                        <DotsThreeIcon weight="bold" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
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
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : null}

      <AlertDialog
        open={entryToDelete !== null}
        onOpenChange={(open) => {
          if (!isDeleting && !open) setEntryToDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage {...messages.confirmEntryDeleteTitle} />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage {...messages.confirmEntryDeleteBody} />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>
              <FormattedMessage {...messages.cancelBulkDelete} />
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              variant="destructive"
              disabled={isDeleting || !entryToDelete}
              onClick={() => {
                if (entryToDelete) onDeleteEntry?.(entryToDelete);
                setEntryToDelete(null);
              }}
            >
              <TrashIcon data-icon="inline-start" />
              <FormattedMessage {...messages.confirmEntryDeleteAction} />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={confirmBulkDeleteOpen}
        onOpenChange={(nextOpen) => {
          if (bulkDelete.isPending) {
            return;
          }
          store.setConfirmBulkDeleteOpen(nextOpen);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage {...messages.confirmBulkDeleteTitle} />
            </AlertDialogTitle>
            <AlertDialogDescription>
              {intl.formatMessage(messages.confirmBulkDeleteBody, {
                count: selectedVisibleIds.length,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="max-h-48 divide-y overflow-auto rounded-lg border text-sm">
            {selectedVisibleEntries.map((entry) => (
              <li className="grid grid-cols-[1fr_auto_1fr] gap-3 p-3 wrap-anywhere" key={entry.id}>
                <span>{entry.sourceText}</span>→<span>{entry.targetText}</span>
              </li>
            ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkDelete.isPending}>
              <FormattedMessage {...messages.cancelBulkDelete} />
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              variant="destructive"
              disabled={bulkDelete.isPending}
              onClick={() => bulkDelete.mutate()}
            >
              <TrashIcon data-icon="inline-start" />
              <FormattedMessage {...messages.confirmBulkDeleteAction} />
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
        <div className="flex flex-wrap gap-2">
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
        </div>
      ) : null}

      {entriesQuery.isSuccess && (hasMore || Boolean(state.cursor)) ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TypographyP size="xsmall" tone="subtle">
            {statusMessage}
          </TypographyP>
          <div className="flex gap-2">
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
          </div>
        </div>
      ) : null}
    </div>
  );
});
