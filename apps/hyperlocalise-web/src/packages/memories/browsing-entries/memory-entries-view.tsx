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
import { contentLang } from "@/lib/i18n/content-language";
import { useState, type ReactNode, type RefObject } from "react";
import {
  ArrowCounterClockwiseIcon,
  CheckCircleIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  TrashIcon,
  XCircleIcon,
} from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, FormattedNumber, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import type { SelectionResultState } from "@/components/ui/selection-result";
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
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useRangeSelection } from "@/hooks/use-range-selection";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import { DeleteMemoryEntryDialog } from "@/packages/memories/deleting-entries/delete-memory-entry-dialog";
import type {
  MemoryEntry,
  MemoryEntryReviewStatus,
  MemoryEntryUsage,
} from "@/packages/memories/describing-entries/memory-entry";
import { MemoryEntryOrigin } from "@/packages/memories/describing-entries/memory-entry-origin";
import { MemoryEntryReviewBadge } from "@/packages/memories/describing-entries/memory-entry-review";
import { MessageText } from "@/packages/strings/showing-messages/message-text";

import { memoryEntriesViewMessages as messages } from "./memory-entries-view.messages";
import type { MemoryEntryFilters } from "./memory-entry-filters";
import { selectedMemoryEntries, type MemoryEntrySelection } from "./memory-entry-selection";

/**
 * The one locale pair every visible entry shares, so the column headers can name
 * it and the rows can leave it out. Null when the page mixes pairs.
 */
function sharedLocalePair(
  filters: Pick<MemoryEntryFilters, "sourceLocale" | "targetLocale">,
  entries: readonly MemoryEntry[],
): { sourceLocale: string; targetLocale: string } | null {
  const sourceLocale = filters.sourceLocale ?? entries[0]?.sourceLocale;
  const targetLocale = filters.targetLocale ?? entries[0]?.targetLocale;
  if (!sourceLocale || !targetLocale) {
    return null;
  }
  const shared = entries.every(
    (entry) => entry.sourceLocale === sourceLocale && entry.targetLocale === targetLocale,
  );
  return shared ? { sourceLocale, targetLocale } : null;
}

const entryKey = (entry: MemoryEntry) => entry.id;

const REVIEW_RUNNING_MESSAGES = {
  approved: messages.bulkApproving,
  rejected: messages.bulkRejecting,
  pending: messages.bulkReturningToDraft,
} satisfies Record<MemoryEntryReviewStatus, unknown>;

/** How loading the entries goes. */
export type MemoryEntriesQuery = {
  isLoading: boolean;
  isFetching: boolean;
  isSuccess: boolean;
  /** Why the entries didn't load. */
  error: string | null;
  onRetry: () => void;
};

export type MemoryEntriesPaging = {
  hasNext: boolean;
  hasPrevious: boolean;
  /** Whether this is a later page, also when the way back is not known. */
  isPastFirst: boolean;
  onNext: () => void;
  onPrevious: () => void;
};

/** A review of many entries that is going on. */
export type MemoryEntriesReviewRun = {
  reviewStatus: MemoryEntryReviewStatus;
  /** How many entries were selected when it started. */
  count: number;
  completed?: number;
  /** Left out when nobody can tell how many entries will change. */
  total?: number;
  onStop?: () => void;
  isStopping: boolean;
};

/** The entries of a translation memory: one page of them, and what people do with the selected. */
export const MemoryEntriesView = observer(function MemoryEntriesView({
  controls,
  query,
  entries,
  total,
  entryCount,
  usage,
  filters,
  isFiltered,
  onFiltersChange,
  pageKey,
  paging,
  notice,
  listRef,
  openEntryId,
  onOpenEntry,
  canEdit,
  canReview = false,
  canDelete = false,
  canExport = false,
  selection,
  busy,
  reviewRun,
  failure,
  onClearFailure,
  result,
  onReview,
  onExport,
  onDelete,
  onDeleteEntry,
  onEntryDeleted,
  emptyActions,
}: {
  /** The saved views, search and filters above the entries. */
  controls: ReactNode;
  query: MemoryEntriesQuery;
  entries: readonly MemoryEntry[];
  /** Every entry that matches the filters. */
  total: number;
  /** Every entry in the memory, for "N matches of M entries". */
  entryCount?: number | null;
  /** Left out while nobody counts suggestions. */
  usage?: MemoryEntryUsage;
  filters: Pick<MemoryEntryFilters, "sourceLocale" | "targetLocale">;
  /** Whether a search, a review view or a filter narrows the list. */
  isFiltered: boolean;
  onFiltersChange: (patch: Partial<MemoryEntryFilters>) => void;
  /** Names the filters and page on screen. */
  pageKey: string;
  paging: MemoryEntriesPaging;
  /** Something about the list people should know, such as that it starts again. */
  notice: string | null;
  /** The part that scrolls, so the app can bring people back to where they were. */
  listRef?: RefObject<HTMLDivElement | null>;
  openEntryId?: string;
  onOpenEntry: (entry: MemoryEntry, options?: { edit?: boolean }) => void;
  canEdit: boolean;
  canReview?: boolean;
  canDelete?: boolean;
  canExport?: boolean;
  selection: MemoryEntrySelection;
  /** Whether something is happening to the selected entries. */
  busy: boolean;
  reviewRun: MemoryEntriesReviewRun | null;
  /** Why the last action on many entries failed. */
  failure: ReactNode;
  onClearFailure: () => void;
  /** What the last action on many entries did. */
  result: SelectionResultState;
  onReview: (reviewStatus: MemoryEntryReviewStatus) => void;
  onExport: () => void;
  /** Asks before it deletes the selected entries. */
  onDelete: () => void;
  /** Rejects with the reason, which the confirmation then shows. */
  onDeleteEntry: (entry: MemoryEntry) => Promise<unknown>;
  /** Fetches the list again. The row says that it is deleted for a moment first. */
  onEntryDeleted: () => void;
  emptyActions?: ReactNode;
}) {
  const intl = useIntl();
  const [entryToDelete, setEntryToDelete] = useState<MemoryEntry | null>(null);
  const deletedRow = useRemovedRow(entries, entryKey, pageKey);
  const openEntry = entries.find((entry) => entry.id === openEntryId) ?? null;
  const visibleEntryIds = entries.map(entryKey);
  const chosen = selectedMemoryEntries(selection, entries, total);
  const someVisibleSelected = chosen.entries.length > 0 && !chosen.isPageSelected;
  const canSelectEntries = canReview || canDelete || canExport;
  const localePair = sharedLocalePair(filters, entries);

  const select = useRangeSelection({
    ids: visibleEntryIds,
    selectedCount: chosen.count,
    onSelect: (entryIds, selected) => {
      if (chosen.isEveryMatch) {
        selection.setVisibleSelection(visibleEntryIds, true);
      }
      for (const entryId of entryIds) selection.toggleEntryId(entryId, selected);
    },
  });

  const statusMessage = query.isFetching
    ? intl.formatMessage(messages.statusLoading)
    : (notice ?? intl.formatMessage(messages.statusCount, { total }));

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
            {query.isSuccess ? (
              isFiltered && entryCount != null ? (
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

      {controls}

      <VisuallyHidden tagName="div" role="status" aria-live="polite">
        {statusMessage}
      </VisuallyHidden>
      {notice ? (
        <TypographyP size="small" tone="subtle">
          {notice}
        </TypographyP>
      ) : null}
      {/* An action that stops half way ends the selection, and with it the bar that shows this. */}
      {chosen.count === 0 ? failure : null}

      {query.isLoading ? (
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

      {query.error !== null ? <LoadError title={query.error} onRetry={query.onRetry} /> : null}

      {query.isSuccess && deletedRow.rows.length === 0 ? (
        <Empty frame="outline">
          <EmptyHeader>
            <EmptyDescription>
              <FormattedMessage {...(isFiltered ? messages.empty : messages.emptyNoFilters)} />
            </EmptyDescription>
          </EmptyHeader>
          {!isFiltered && emptyActions ? (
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

      {query.isSuccess && deletedRow.rows.length > 0 ? (
        <Rows spacing="1u">
          {canSelectEntries ? (
            <Box display="flex" alignY="center" spacing="1u" paddingX="1.5u" hideAbove="medium">
              <Checkbox
                checked={
                  chosen.isPageSelected ? true : someVisibleSelected ? "indeterminate" : false
                }
                disabled={busy}
                onCheckedChange={(checked) => {
                  selection.setVisibleSelection(visibleEntryIds, checked === true);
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
            busy={query.isFetching}
            aria-label={intl.formatMessage(messages.entriesTable)}
          >
            <TableHeader>
              <TableRow>
                {canSelectEntries ? (
                  <TableHead width="icon">
                    <Checkbox
                      checked={
                        chosen.isPageSelected ? true : someVisibleSelected ? "indeterminate" : false
                      }
                      disabled={busy}
                      onCheckedChange={(checked) => {
                        selection.setVisibleSelection(visibleEntryIds, checked === true);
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
                const isSelected = entry.id === openEntryId;
                const isChecked =
                  !isDeleted &&
                  (chosen.isEveryMatch || selection.selectedEntryIds.includes(entry.id));
                return (
                  // A bigger target for the pointer. The keyboard opens the entry with its source text.
                  <TableRow
                    key={entry.id}
                    selected={isSelected || isChecked}
                    onClick={isDeleted ? undefined : () => onOpenEntry(entry)}
                  >
                    {canSelectEntries ? (
                      <TableCell stackAtStart onClick={(event) => event.stopPropagation()}>
                        <Checkbox
                          checked={isChecked}
                          disabled={busy || isDeleted}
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
                          onOpenEntry(entry);
                        }}
                      >
                        <Text
                          tagName="span"
                          size="inherit"
                          dir="auto"
                          lang={contentLang(entry.sourceLocale)}
                        >
                          <MessageText text={entry.sourceText} />
                        </Text>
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
                      <Text size="inherit" dir="auto" lang={contentLang(entry.targetLocale)}>
                        <MessageText text={entry.targetText} />
                      </Text>
                    </TableCell>
                    <TableCell>
                      {deletedMark ?? (
                        <Rows spacing="0.25u" alignX="start">
                          <MemoryEntryReviewBadge status={entry.reviewStatus} />
                          <Text tagName="span" size="xsmall">
                            <MemoryEntryOrigin origin={entry.provenance} />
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
                            <DropdownMenuItem onClick={() => onOpenEntry(entry, { edit: true })}>
                              <FormattedMessage {...messages.editEntry} />
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() => setEntryToDelete(entry)}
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

      {query.isSuccess && entries.length > 0 ? (
        <Row
          spacing="1u"
          alignX="spaceBetween"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
          <TypographyP size="xsmall" tone="subtle">
            {query.isFetching ? (
              statusMessage
            ) : (
              <FormattedMessage
                {...messages.showingCount}
                values={{ shown: entries.length, total }}
              />
            )}
          </TypographyP>
          {paging.hasNext || paging.isPastFirst ? (
            <Row spacing="1u" width="auto">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!paging.hasPrevious || query.isFetching}
                onClick={paging.onPrevious}
              >
                <FormattedMessage {...messages.previousPage} />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!paging.hasNext || query.isFetching}
                onClick={paging.onNext}
              >
                <FormattedMessage {...messages.nextPage} />
              </Button>
            </Row>
          ) : null}
        </Row>
      ) : null}

      {canSelectEntries ? (
        <SelectionBar
          count={reviewRun ? reviewRun.count : chosen.count}
          total={total}
          onSelectAll={() => {
            selection.setVisibleSelection(visibleEntryIds, true);
            if (total > entries.length) selection.selectAllMatching();
          }}
          onClear={() => {
            selection.clearSelection();
            onClearFailure();
          }}
          busy={busy}
          failure={failure}
          result={result}
          progress={
            reviewRun
              ? {
                  label: intl.formatMessage(REVIEW_RUNNING_MESSAGES[reviewRun.reviewStatus]),
                  completed: reviewRun.completed,
                  total: reviewRun.total,
                  onStop: reviewRun.onStop,
                  isStopping: reviewRun.isStopping,
                }
              : null
          }
        >
          {canReview ? (
            <>
              <SelectionBarAction
                icon={<CheckCircleIcon />}
                tone="success"
                onClick={() => onReview("approved")}
              >
                <FormattedMessage {...messages.approveSelected} />
              </SelectionBarAction>
              <SelectionBarAction
                icon={<XCircleIcon />}
                tone="critical"
                onClick={() => onReview("rejected")}
              >
                <FormattedMessage {...messages.rejectSelected} />
              </SelectionBarAction>
              <SelectionBarAction
                icon={<ArrowCounterClockwiseIcon />}
                tone="warning"
                onClick={() => onReview("pending")}
              >
                <FormattedMessage {...messages.returnSelectedToDraft} />
              </SelectionBarAction>
            </>
          ) : null}
          {canExport ? (
            <SelectionBarAction icon={<DownloadSimpleIcon />} onClick={onExport}>
              <FormattedMessage {...messages.exportSelected} />
            </SelectionBarAction>
          ) : null}
          {canDelete ? (
            <SelectionBarAction icon={<TrashIcon />} destructive onClick={onDelete}>
              <FormattedMessage {...messages.deleteSelected} />
            </SelectionBarAction>
          ) : null}
        </SelectionBar>
      ) : null}

      <DeleteMemoryEntryDialog
        entry={entryToDelete}
        onDelete={onDeleteEntry}
        onDeleted={(deleted) => {
          const entry = entries.find(({ id }) => id === deleted.id);
          if (entry) deletedRow.remove(entry, intl.formatMessage(doneMarkMessages.deleted));
          onEntryDeleted();
        }}
        onClose={() => setEntryToDelete(null)}
      />

      {openEntry && (openEntry.createdByUserId || openEntry.importBatchId) ? (
        <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
          {openEntry.createdByUserId ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() =>
                onFiltersChange({ createdByUserId: openEntry.createdByUserId ?? undefined })
              }
            >
              <FormattedMessage {...messages.filterByCreator} />
            </Button>
          ) : null}
          {openEntry.importBatchId ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() =>
                onFiltersChange({ importBatchId: openEntry.importBatchId ?? undefined })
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
