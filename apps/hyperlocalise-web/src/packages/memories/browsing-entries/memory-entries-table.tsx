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
import type { ReactNode, RefObject } from "react";
import { DotsThreeIcon } from "@phosphor-icons/react";
import { FormattedMessage, FormattedNumber, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { RelativeTime } from "@/components/ui/relative-time";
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
import {
  TableColumnHead,
  TableColumnWidths,
  useTableColumnControls,
  type TableControlledColumn,
} from "@/components/ui/table-column-head";
import {
  TABLE_COLUMN_REM,
  tableColumnWidths,
  type TableSort,
} from "@/components/ui/table-column-layout";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { useIsPhone } from "@/components/ui/use-is-phone";
import {
  TableRowSizeProvider,
  useTableLayout,
  useTableRowSize,
} from "@/components/ui/use-table-layout";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { contentLang } from "@/lib/i18n/content-language";
import type { MemoryEntry } from "@/packages/memories/describing-entries/memory-entry";
import { MemoryEntryOrigin } from "@/packages/memories/describing-entries/memory-entry-origin";
import { MemoryEntryReviewBadge } from "@/packages/memories/describing-entries/memory-entry-review";
import { MessageText } from "@/packages/strings/showing-messages/message-text";

import { memoryEntriesViewMessages as messages } from "./memory-entries-view.messages";
import {
  DEFAULT_MEMORY_ENTRY_SORT,
  type MemoryEntryFilters,
  type MemoryEntryOrder,
} from "./memory-entry-filters";

/** The languages that every entry on show shares, or null when they differ. */
export type MemoryEntryLocalePair = { sourceLocale: string; targetLocale: string };

type EntryColumnId = "source" | "target" | "review" | "origin" | "used" | "updated" | "actions";

type EntryColumn = TableControlledColumn & {
  id: EntryColumnId;
  width: keyof typeof TABLE_COLUMN_REM;
};

/** What the service sorts by for each heading. The others don't sort. */
const COLUMN_SORTS: Partial<Record<EntryColumnId, MemoryEntryFilters["sort"]>> = {
  source: "source_text",
  target: "target_text",
  review: "review_status",
  used: "suggested_count",
  updated: "updated_at",
};

function columnSort({ sort, sortDir }: MemoryEntryOrder): TableSort | null {
  const column = Object.entries(COLUMN_SORTS).find(([, value]) => value === sort);
  return column ? { columnId: column[0], descending: sortDir === "desc" } : null;
}

function entryOrder(sort: TableSort | null): MemoryEntryOrder {
  const by = sort && COLUMN_SORTS[sort.columnId as EntryColumnId];
  return by ? { sort: by, sortDir: sort.descending ? "desc" : "asc" } : DEFAULT_MEMORY_ENTRY_SORT;
}

/** The person's own columns. Saved views of entries keep them too. */
export const MEMORY_ENTRIES_TABLE_ID = "memory-entries";

export const useMemoryEntriesLayout = () => useTableLayout(MEMORY_ENTRIES_TABLE_ID);

/** The columns of the entries, for the table and for the menu above it. */
export function useMemoryEntryColumns({
  localePair,
  showUsed,
}: {
  localePair: MemoryEntryLocalePair | null;
  /** Off while nobody counts suggestions. */
  showUsed: boolean;
}): EntryColumn[] {
  const intl = useIntl();
  const source = intl.formatMessage(messages.sourceColumn);
  const target = intl.formatMessage(messages.targetColumn);
  const columns: EntryColumn[] = [
    {
      id: "source",
      primary: true,
      width: "fill",
      name: source,
      label: localePair ? (
        <FormattedMessage
          {...messages.sourceColumnWithLocale}
          values={{ locale: <Language locale={localePair.sourceLocale} show="code" /> }}
        />
      ) : (
        source
      ),
    },
    {
      id: "target",
      width: "text",
      minRem: 12,
      maxRem: 60,
      name: target,
      label: localePair ? (
        <FormattedMessage
          {...messages.targetColumnWithLocale}
          values={{ locale: <Language locale={localePair.targetLocale} show="code" /> }}
        />
      ) : (
        target
      ),
    },
    {
      id: "review",
      kind: "status",
      width: "compact",
      minRem: 7,
      label: intl.formatMessage(messages.reviewColumn),
    },
    { id: "origin", width: "compact", minRem: 7, label: intl.formatMessage(messages.originColumn) },
    {
      id: "used",
      kind: "number",
      numeric: true,
      width: "narrow",
      label: intl.formatMessage(messages.usedColumn),
    },
    {
      id: "updated",
      kind: "date",
      width: "compact",
      minRem: 7,
      label: intl.formatMessage(messages.updatedColumn),
    },
    {
      id: "actions",
      actions: true,
      width: "icon",
      label: intl.formatMessage(messages.actionsColumn),
    },
  ];
  return columns.filter(({ id }) => showUsed || id !== "used");
}

/** One or two lines of a text, as tall as the rows are. On a phone and on hover all of it shows. */
function EntryText({ text, locale }: { text: string; locale: string }) {
  const rowSize = useTableRowSize();
  const isPhone = useIsPhone();
  return (
    <Tooltip whenTruncated>
      <TooltipTrigger
        render={
          <Text
            tagName="span"
            size="inherit"
            display="block"
            breakBehavior="anywhere"
            lineClamp={isPhone ? undefined : rowSize === "compact" ? 1 : 2}
            dir="auto"
            lang={contentLang(locale)}
          />
        }
      >
        <MessageText text={text} />
      </TooltipTrigger>
      <TooltipContent>
        <Text tagName="span" size="inherit" dir="auto" lang={contentLang(locale)}>
          {text}
        </Text>
      </TooltipContent>
    </Tooltip>
  );
}

/** One page of entries. People can sort by the headings, and resize, move and hide the columns. */
export function MemoryEntriesTable({
  entries,
  isLoading = false,
  isFetching,
  localePair,
  showUsed,
  order,
  onOrderChange,
  listRef,
  openEntryId,
  onOpenEntry,
  onDeleteEntry,
  canEdit,
  deletedMarkAt,
  selection,
}: {
  entries: readonly MemoryEntry[];
  isLoading?: boolean;
  isFetching: boolean;
  localePair: MemoryEntryLocalePair | null;
  showUsed: boolean;
  order: MemoryEntryOrder;
  onOrderChange: (order: MemoryEntryOrder) => void;
  /** The part that scrolls. */
  listRef?: RefObject<HTMLDivElement | null>;
  openEntryId?: string;
  onOpenEntry: (entry: MemoryEntry, options?: { edit?: boolean }) => void;
  /** Asks before it deletes the entry. */
  onDeleteEntry: (entry: MemoryEntry) => void;
  canEdit: boolean;
  /** Says "Deleted" for a moment in the row of an entry that is gone. */
  deletedMarkAt: (entryId: string) => ReactNode;
  /** Leave out for people who can do nothing with several entries. */
  selection?: {
    isSelected: (entryId: string) => boolean;
    /** The checkbox in the heading, for every entry on show. */
    all: boolean | "indeterminate";
    onSelectAll: (selected: boolean) => void;
    onSelect: (entryId: string, selected: boolean, shiftKey: boolean) => void;
    disabled: boolean;
  };
}) {
  const intl = useIntl();
  const table = useMemoryEntriesLayout();
  const controls = useTableColumnControls({
    columns: useMemoryEntryColumns({ localePair, showUsed }),
    layout: table.layout,
    onLayoutChange: table.onLayoutChange,
    sort: columnSort(order),
    onSortChange: (sort) => onOrderChange(entryOrder(sort)),
  });
  const { shown } = controls;
  const hasCheckbox = selection !== undefined;
  const widths = tableColumnWidths(shown, table.layout.widths, { hasCheckbox });

  return (
    <TableRowSizeProvider value={table.rowSize}>
      <Box ref={controls.root}>
        <Table
          scrollRef={listRef}
          frame="card"
          layout="fixed"
          density={table.rowSize === "compact" ? "one-line" : "two-lines"}
          minWidth={{ rem: widths.total }}
          maxHeight="large"
          stickyHeader
          stickyFirstColumn={hasCheckbox ? "after-checkbox" : true}
          stickyOn="above-phones"
          stickyLastColumn
          stackBelow="small"
          rowHover
          busy={isLoading || isFetching}
          aria-label={intl.formatMessage(isLoading ? messages.loadingAria : messages.entriesTable)}
        >
          <TableColumnWidths widths={widths} hasCheckbox={hasCheckbox} stacks />
          <TableHeader background="muted">
            <TableRow>
              {selection ? (
                <TableHead alignY="middle">
                  <Checkbox
                    checked={selection.all}
                    disabled={selection.disabled}
                    onCheckedChange={(checked) => selection.onSelectAll(checked === true)}
                    aria-label={intl.formatMessage(messages.selectAllAria)}
                  />
                </TableHead>
              ) : null}
              {shown.map((column) =>
                column.actions ? (
                  <TableHead key={column.id} hideLabel>
                    {column.label}
                  </TableHead>
                ) : (
                  <TableColumnHead
                    key={column.id}
                    column={column}
                    controls={controls}
                    sortable={COLUMN_SORTS[column.id] !== undefined}
                  />
                ),
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableLoadingRows columns={shown.length + (hasCheckbox ? 1 : 0)} rows={10} />
            ) : null}
            {entries.map((entry) => {
              const deletedMark = deletedMarkAt(entry.id);
              const isDeleted = deletedMark !== null;
              const isOpen = entry.id === openEntryId;
              const isChecked = !isDeleted && (selection?.isSelected(entry.id) ?? false);
              const cells: Record<Exclude<EntryColumnId, "source" | "actions">, ReactNode> = {
                target: (
                  <EntryWithLanguage locale={localePair ? null : entry.targetLocale}>
                    <EntryText text={entry.targetText} locale={entry.targetLocale} />
                  </EntryWithLanguage>
                ),
                review: deletedMark ?? <MemoryEntryReviewBadge status={entry.reviewStatus} />,
                origin: <MemoryEntryOrigin origin={entry.provenance} />,
                used: <FormattedNumber value={entry.suggestedCount ?? 0} />,
                updated: <RelativeTime value={entry.updatedAt} />,
              };
              return (
                // A bigger target for the pointer. The keyboard opens the entry with its source text.
                <TableRow
                  key={entry.id}
                  selected={isOpen || isChecked}
                  onClick={isDeleted ? undefined : () => onOpenEntry(entry)}
                >
                  {selection ? (
                    <TableCell stackAtStart onClick={(event) => event.stopPropagation()}>
                      <Checkbox
                        checked={isChecked}
                        disabled={selection.disabled || isDeleted}
                        onCheckedChange={(checked, { shiftKey }) =>
                          selection.onSelect(entry.id, checked === true, shiftKey)
                        }
                        aria-label={intl.formatMessage(messages.selectEntryAria, {
                          sourceText: entry.sourceText,
                        })}
                      />
                    </TableCell>
                  ) : null}
                  {shown.map((column) =>
                    column.id === "source" ? (
                      <TableRowHeader key={column.id}>
                        <Box data-column-content={column.id} minWidth="0">
                          <EntryWithLanguage locale={localePair ? null : entry.sourceLocale}>
                            <Button
                              type="button"
                              variant="link"
                              align="start"
                              width="shrink"
                              height="content"
                              tone="content"
                              data-entry-id={entry.id}
                              disabled={isDeleted}
                              aria-current={isOpen ? "true" : undefined}
                              onClick={(event) => {
                                event.stopPropagation();
                                onOpenEntry(entry);
                              }}
                            >
                              <EntryText text={entry.sourceText} locale={entry.sourceLocale} />
                            </Button>
                          </EntryWithLanguage>
                        </Box>
                      </TableRowHeader>
                    ) : column.id === "actions" ? (
                      <TableCell
                        key={column.id}
                        align="end"
                        onClick={(event) => event.stopPropagation()}
                      >
                        {canEdit && !isDeleted ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger
                              render={
                                <Button
                                  type="button"
                                  size="icon-xs"
                                  variant="ghost"
                                  aria-label={intl.formatMessage(messages.entryActionsAria, {
                                    sourceText: entry.sourceText,
                                  })}
                                />
                              }
                            >
                              <DotsThreeIcon />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" minWidth="3xs">
                              <DropdownMenuItem onClick={() => onOpenEntry(entry, { edit: true })}>
                                <FormattedMessage {...messages.editEntry} />
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                variant="destructive"
                                onClick={() => onDeleteEntry(entry)}
                              >
                                <FormattedMessage {...messages.deleteEntry} />
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : null}
                      </TableCell>
                    ) : (
                      <TableCell
                        key={column.id}
                        numeric={column.numeric}
                        label={column.id === "target" ? undefined : column.label}
                      >
                        <Box data-column-content={column.id} minWidth="0">
                          {cells[column.id]}
                        </Box>
                      </TableCell>
                    ),
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        <VisuallyHidden aria-live="polite">{controls.announcement}</VisuallyHidden>
      </Box>
    </TableRowSizeProvider>
  );
}

/** Names the language of a text when the entries on show have different ones. */
function EntryWithLanguage({ locale, children }: { locale: string | null; children: ReactNode }) {
  if (!locale) return children;
  return (
    <Row spacing="1u" alignY="baseline" minWidth="0" constrainChildren={false}>
      <Box flexSize="fixed">
        <Text tagName="span" size="xsmall" tone="subtle">
          <Language locale={locale} show="code" />
        </Text>
      </Box>
      <Box minWidth="0">{children}</Box>
    </Row>
  );
}
