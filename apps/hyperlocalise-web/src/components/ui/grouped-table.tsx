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
import { createElement, Fragment, useState, type ReactNode } from "react";
import { CaretDownIcon, ArrowRightIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableLoadingRows,
  TableRow,
  TableStateRow,
  type TableAlign,
  type TableColumnWidth,
  type TableLoadingColumn,
} from "@/components/ui/table";
import { cn } from "@/lib/primitives/cn";

import { NoValue } from "./no-value";
import { groupedTableMessages as messages } from "./grouped-table.messages";

export type GroupedTableQuery = {
  isLoading: boolean;
  isError: boolean;
  isSuccess: boolean;
  error: Error | null;
  refetch?: () => void;
};

/** Horizontal alignment shared by a column's header and its cells. */
export type GroupedTableAlign = TableAlign;

/**
 * Column width under the table's fixed layout. `fill` takes the remaining space; the
 * others reserve a fixed share so long values cannot push neighbouring columns.
 */
export type GroupedTableWidth = Extract<
  TableColumnWidth,
  "fill" | "icon" | "narrow" | "compact" | "medium" | "wide"
>;

/** How a cell handles content wider than its column. */
export type GroupedTableOverflow = "truncate" | "wrap";

/**
 * A column owns its heading and its cell renderer, so reordering columns moves both together.
 * A renderer that returns `null`, `undefined`, `false` or an empty string shows the shared
 * missing-value placeholder in that column only.
 */
export type GroupedTableColumn<T> = {
  id: string;
  label: ReactNode;
  /** Keeps the heading for screen readers only, such as over a column of menus. */
  hideLabel?: boolean;
  cell: (item: T) => ReactNode;
  /** Defaults to `end` for numeric columns and `start` otherwise. */
  align?: GroupedTableAlign;
  /** Defaults to `fill`. */
  width?: GroupedTableWidth;
  /** Defaults to `truncate`. */
  overflow?: GroupedTableOverflow;
  /** Uses tabular figures and aligns to the end unless `align` says otherwise. */
  numeric?: boolean;
  /** Marks the column that names the row; it reads in the foreground color. */
  primary?: boolean;
  /** How the cell looks while the rows load. Defaults to a line of text. */
  loadingShape?: TableLoadingColumn["loadingShape"];
};

/** Content for a state row: loading, first-use empty, no results, or a recoverable error. */
export type GroupedTableStateContent = {
  title: string;
  description?: string;
  action?: ReactNode;
};

export type GroupedTableGroup<T> = {
  id: string;
  title: string;
  count: number;
  items: T[];
  query: GroupedTableQuery;
  emptyTitle: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  /**
   * Set while search or filters narrow the list. An empty result then shows `noResults`
   * instead of the first-use empty content.
   */
  isFiltered?: boolean;
  noResults?: GroupedTableStateContent;
  headerActions?: ReactNode;
  /** A decorative mark before the title, such as a logo. Screen readers skip it. */
  icon?: ReactNode;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
};

/** The widths of `Table`'s columns, in rem. */
const COLUMN_REM = {
  icon: 3,
  narrow: 7,
  compact: 9,
  medium: 12,
  wide: 14,
} as const satisfies Record<Exclude<GroupedTableWidth, "fill">, number>;

/**
 * A fixed layout gives a `fill` column only what the others leave, down to nothing. So the table
 * is at least as wide as its fixed columns and readable room for the rest.
 */
function minWidthRem<T>(columns: readonly GroupedTableColumn<T>[]) {
  return columns.reduce((total, { width = "fill", primary }) => {
    return total + (width === "fill" ? (primary ? 12 : 8) : COLUMN_REM[width]);
  }, 0);
}

function isMissingCellValue(value: ReactNode) {
  return value === null || value === undefined || value === false || value === "";
}

/**
 * One table for each group of records, with a heading that opens and closes it. Each group loads,
 * fails, runs empty and loads more on its own, and all of them share their columns. On phones each
 * row stacks its values under its name.
 */
export function GroupedTable<T>({
  ariaLabel,
  columns,
  groups,
  getRowId,
  rowFailure,
  isNewRow,
  showGroupHeaders = true,
  loadingRows,
}: {
  ariaLabel: string;
  columns: readonly GroupedTableColumn<T>[];
  groups: readonly GroupedTableGroup<T>[];
  getRowId: (item: T) => string;
  /** What failed for one row, such as the `notice` of `useFailureNotice`. Shown under that row. */
  rowFailure?: (item: T) => ReactNode;
  /** Tints a row that people just added, while its name says "Added". */
  isNewRow?: (item: T) => boolean;
  showGroupHeaders?: boolean;
  /** Rows to hold while a group loads, from `useLoadingRows`. */
  loadingRows?: number;
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const columnCount = columns.length;

  return (
    <Rows spacing="1.5u">
      {groups.map((group, groupIndex) => {
        const isCollapsed = showGroupHeaders && (collapsed[group.id] ?? false);
        const tableLabel = groupIndex === 0 ? ariaLabel : group.title;
        const hasItems = group.items.length > 0;
        const showRows = hasItems && (group.query.isSuccess || group.query.isError);
        const showEmpty = group.query.isSuccess && !hasItems;
        const emptyContent: GroupedTableStateContent =
          group.isFiltered && group.noResults
            ? group.noResults
            : {
                title: group.emptyTitle,
                description: group.emptyDescription,
                action: group.emptyAction,
              };
        const showLoadMore =
          group.query.isSuccess &&
          !group.query.isLoading &&
          group.hasMore &&
          Boolean(group.onLoadMore);

        return (
          <Box
            tagName="section"
            key={group.id}
            overflow="hidden"
            borderRadius="panel"
            border="standard"
            background="surface"
          >
            {showGroupHeaders ? (
              <Row spacing="1u" alignY="center" collapseBelow="small">
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5 text-start text-sm font-medium text-foreground pointer-coarse:min-h-11 hover:bg-accent-muted"
                  aria-expanded={!isCollapsed}
                  onClick={() =>
                    setCollapsed((current) => ({
                      ...current,
                      [group.id]: !isCollapsed,
                    }))
                  }
                >
                  {group.icon ? (
                    <span aria-hidden className="flex size-5 shrink-0 items-center justify-center">
                      {group.icon}
                    </span>
                  ) : null}
                  <Text tagName="span" lineClamp={1} size="inherit">
                    {group.title}
                  </Text>
                  <Text
                    tagName="span"
                    weight="regular"
                    numeric="tabular"
                    tone="subtle"
                    size="inherit"
                  >
                    {group.count}
                  </Text>
                  {createElement(isCollapsed ? ArrowRightIcon : CaretDownIcon, {
                    className: "ms-auto size-3.5 shrink-0 text-muted-foreground rtl:-scale-x-100",
                  })}
                </button>
                {group.headerActions ? (
                  <div className="min-w-0 px-3 pb-2.5 sm:max-w-sm sm:px-0 sm:pb-0 sm:pe-3">
                    {group.headerActions}
                  </div>
                ) : null}
              </Row>
            ) : null}

            {isCollapsed ? null : (
              <Table
                layout="fixed"
                minWidth={{ rem: minWidthRem(columns) }}
                stackBelow="small"
                rowHover
                busy={group.query.isLoading || group.isLoadingMore}
                aria-label={tableLabel}
              >
                <TableHeader>
                  <TableRow>
                    {columns.map((column) => (
                      <TableHead
                        key={column.id}
                        align={column.align}
                        numeric={column.numeric}
                        width={column.width}
                        hideLabel={column.hideLabel}
                      >
                        {column.label}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {group.query.isLoading ? (
                    <TableLoadingRows columns={columns} rows={loadingRows} />
                  ) : null}
                  {showEmpty ? <TableStateRow colSpan={columnCount} {...emptyContent} /> : null}
                  {showRows
                    ? group.items.map((item) => {
                        const failure = rowFailure?.(item);
                        return (
                          <Fragment key={getRowId(item)}>
                            <TableRow flash={isNewRow?.(item)}>
                              {columns.map((column) => (
                                <GroupedTableCell
                                  key={column.id}
                                  column={column}
                                  value={column.cell(item)}
                                />
                              ))}
                            </TableRow>
                            {failure ? (
                              <TableRow>
                                <TableCell colSpan={columnCount}>{failure}</TableCell>
                              </TableRow>
                            ) : null}
                          </Fragment>
                        );
                      })
                    : null}
                  {group.query.isError ? (
                    <GroupedTableError
                      columnCount={columnCount}
                      error={group.query.error}
                      onRetry={group.query.refetch}
                      compact={hasItems}
                    />
                  ) : null}
                  {showLoadMore ? (
                    <TableRow>
                      <TableCell colSpan={columnCount}>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          shape="pill"
                          onClick={group.onLoadMore}
                          pending={group.isLoadingMore}
                          pendingLabel={<FormattedMessage {...messages.loadingMore} />}
                        >
                          <FormattedMessage {...messages.loadMore} />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            )}
          </Box>
        );
      })}
    </Rows>
  );
}

function GroupedTableCell<T>({
  column,
  value,
}: {
  column: GroupedTableColumn<T>;
  value: ReactNode;
}) {
  const truncate = (column.overflow ?? "truncate") === "truncate";

  return (
    <TableCell
      align={column.align}
      numeric={column.numeric}
      width={column.width}
      tone={column.primary ? "content" : "subtle"}
      weight={column.primary ? "medium" : undefined}
      // Shown beside the value on phones. A name or a menu needs none.
      label={column.primary || column.hideLabel ? undefined : column.label}
    >
      <div className={cn("min-w-0", truncate ? "truncate" : "break-words")}>
        {isMissingCellValue(value) ? <NoValue /> : value}
      </div>
    </TableCell>
  );
}

function GroupedTableError({
  columnCount,
  error,
  onRetry,
  compact,
}: {
  columnCount: number;
  error: Error | null;
  onRetry?: () => void;
  /** Shown below rows that loaded earlier. */
  compact: boolean;
}) {
  const intl = useIntl();

  return (
    <TableStateRow
      colSpan={columnCount}
      compact={compact}
      tone="critical"
      title={intl.formatMessage(messages.loadFailed)}
      description={
        error instanceof Error ? error.message : intl.formatMessage(messages.loadFailedFallback)
      }
      action={
        onRetry ? (
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            <FormattedMessage {...messages.retry} />
          </Button>
        ) : null
      }
    />
  );
}
