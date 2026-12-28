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
import {
  createElement,
  Fragment,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { CaretDownIcon, ArrowRightIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { RowMenu, type RowMenuContent } from "@/components/ui/row-menu";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableLoadingRows,
  TableRow,
  TableRowHeader,
  TableStateRow,
  type TableAlign,
  type TableColumnWidth,
  type TableLoadingColumn,
} from "@/components/ui/table";
import { cn } from "@/lib/primitives/cn";

import { NoValue } from "./no-value";
import { groupedTableMessages as messages } from "./grouped-table.messages";
import { TableColumnHead, TableColumnWidths, useTableColumnControls } from "./table-column-head";
import {
  DEFAULT_TABLE_COLUMN_LAYOUT,
  sortRowsBy,
  TABLE_COLUMN_REM,
  tableColumnWidths,
  type TableColumnKind,
  type TableSort,
  type TableSortValue,
} from "./table-column-layout";
import { TableRowSizeProvider, type TableLayoutState } from "./use-table-layout";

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
  "fill" | "icon" | "narrow" | "compact" | "medium" | "wide" | "text"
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
  /** With `table`: how narrow it gets, in rem. See `ArrangedColumn`. */
  minRem?: number;
  /** With `table`: how wide it gets when there is room to spare, in rem. */
  maxRem?: number;
  /** Defaults to `truncate`. */
  overflow?: GroupedTableOverflow;
  /** Uses tabular figures and aligns to the end unless `align` says otherwise. */
  numeric?: boolean;
  /** Marks the column that names the row; it reads in the foreground color. */
  primary?: boolean;
  /** How the cell looks while the rows load. Defaults to a line of text. */
  loadingShape?: TableLoadingColumn["loadingShape"];
  /** A column of buttons. It stays last, and people can't move, hide or resize it. */
  actions?: boolean;
  /** The label as plain text, for menus and screen readers. Needed when `label` isn't a string. */
  name?: string;
  /** What the column holds, which decides how it sorts. Defaults to `number` when `numeric`. */
  kind?: TableColumnKind;
  /**
   * What to sort the rows by. A list only sorts in the browser once every row has loaded, so a list
   * that loads in parts needs `serverSort`.
   */
  sortValue?: (item: T) => TableSortValue;
};

/** Sorting that the server does. Only the columns in `columnIds` sort. */
export type GroupedTableServerSort = {
  columnIds: readonly string[];
  sort: TableSort | null;
  onSortChange: (sort: TableSort | null) => void;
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

/** For a row without a menu in a list where others have one. */
const NO_ROW_MENU: RowMenuContent = { label: "", items: null };

/** The room for a name, in rem. */
const NAME_REM = 12;

/**
 * A fixed layout gives a `fill` column only what the others leave, down to nothing. So the table
 * is at least as wide as its fixed columns and readable room for the rest.
 */
function minWidthRem<T>(columns: readonly GroupedTableColumn<T>[]) {
  return columns.reduce((total, { width = "fill", primary }) => {
    return (
      total +
      (width === "fill" ? (primary ? NAME_REM : TABLE_COLUMN_REM.fill) : TABLE_COLUMN_REM[width])
    );
  }, 0);
}

function isMissingCellValue(value: ReactNode) {
  return value === null || value === undefined || value === false || value === "";
}

/**
 * One table for each group of records, with a heading that opens and closes it. Each group loads,
 * fails, runs empty and loads more on its own, and all of them share their columns. On phones each
 * row stacks its values under its name. With `table`, people can sort, resize, move and hide the
 * columns, and pick the row size: put a `TableColumnsMenu` above the list too.
 */
export function GroupedTable<T>({
  ariaLabel,
  columns,
  groups,
  getRowId,
  rowFailure,
  isNewRow,
  rowMenu,
  showGroupHeaders = true,
  table,
  serverSort,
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
  /**
   * The menu of a row, for a right-click. Null for a row without one. Put a `RowMenuButton` in the
   * last column, which opens the same menu.
   */
  rowMenu?: (item: T) => RowMenuContent | null;
  showGroupHeaders?: boolean;
  /** From `useTableLayout`, for a list on a page. Leave it out for a small table in a dialog. */
  table?: TableLayoutState;
  serverSort?: GroupedTableServerSort;
  /** Rows to hold while a group loads, from `useLoadingRows`. */
  loadingRows?: number;
}) {
  const intl = useIntl();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const controlled = useMemo(
    () => columns.map((column) => ({ ...column, kind: column.kind ?? defaultKind(column) })),
    [columns],
  );
  // Part of a list can't be sorted here: the rows that come later may belong above these.
  const isPartial = groups.some((group) => group.hasMore);
  const canSort = (column: GroupedTableColumn<T>) =>
    serverSort
      ? serverSort.columnIds.includes(column.id)
      : column.sortValue !== undefined && !isPartial;
  const localSort = table && !serverSort && !isPartial ? table.sort : null;
  const controls = useTableColumnControls({
    columns: controlled,
    layout: table?.layout ?? DEFAULT_TABLE_COLUMN_LAYOUT,
    onLayoutChange: (change) => table?.onLayoutChange(change),
    sort: serverSort ? serverSort.sort : localSort,
    onSortChange: (sort) =>
      serverSort ? serverSort.onSortChange(sort) : table?.onSortChange(sort),
  });
  const shown = table ? controls.shown : columns;
  const columnCount = shown.length;
  const widths = table ? tableColumnWidths(shown, table.layout.widths) : null;
  // A controlled table has its widths on the columns.
  const shownShapes = table ? shown.map((column) => ({ ...column, width: undefined })) : shown;
  const sortValue = localSort
    ? columns.find((column) => column.id === localSort.columnId)?.sortValue
    : undefined;

  const list = (
    <Rows spacing="1.5u">
      {groups.map((group, groupIndex) => {
        const isCollapsed = showGroupHeaders && (collapsed[group.id] ?? false);
        const tableLabel = groupIndex === 0 ? ariaLabel : group.title;
        const items =
          localSort && sortValue
            ? sortRowsBy(group.items, sortValue, localSort.descending, intl.locale)
            : group.items;
        const hasItems = items.length > 0;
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
                density={
                  table ? (table.rowSize === "compact" ? "one-line" : "two-lines") : undefined
                }
                minWidth={{ rem: widths?.total ?? minWidthRem(columns) }}
                stickyFirstColumn={table !== undefined}
                stickyOn="above-phones"
                stickyLastColumn={table !== undefined && shown.some(({ actions }) => actions)}
                surface="card"
                stackBelow="small"
                rowHover
                busy={group.query.isLoading || group.isLoadingMore}
                aria-label={tableLabel}
              >
                {widths ? <TableColumnWidths widths={widths} stacks /> : null}
                <TableHeader background={table ? "muted" : "none"}>
                  <TableRow>
                    {shown.map((column) =>
                      table && !column.actions ? (
                        <TableColumnHead
                          key={column.id}
                          column={column}
                          controls={controls}
                          sortable={canSort(column)}
                        />
                      ) : (
                        <TableHead
                          key={column.id}
                          align={column.align}
                          numeric={column.numeric}
                          width={table ? undefined : column.width}
                          hideLabel={column.hideLabel}
                          alignY={table ? "middle" : undefined}
                        >
                          {column.label}
                        </TableHead>
                      ),
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {group.query.isLoading ? (
                    <TableLoadingRows columns={shownShapes} rows={loadingRows} />
                  ) : null}
                  {showEmpty ? <TableStateRow colSpan={columnCount} {...emptyContent} /> : null}
                  {showRows
                    ? items.map((item) => {
                        const failure = rowFailure?.(item);
                        const menu = rowMenu?.(item);
                        const row = (
                          <TableRow flash={isNewRow?.(item)}>
                            {shown.map((column) => (
                              <GroupedTableCell
                                key={column.id}
                                column={column}
                                value={column.cell(item)}
                                controlled={table !== undefined}
                              />
                            ))}
                          </TableRow>
                        );
                        return (
                          <Fragment key={getRowId(item)}>
                            {rowMenu ? <RowMenu {...(menu ?? NO_ROW_MENU)}>{row}</RowMenu> : row}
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

  if (!table) return list;
  return (
    <TableRowSizeProvider value={table.rowSize}>
      <div ref={controls.root}>
        {list}
        <VisuallyHidden aria-live="polite">{controls.announcement}</VisuallyHidden>
      </div>
    </TableRowSizeProvider>
  );
}

/**
 * One list in a `GroupedTable`, without a heading over it. The page says what to show instead when
 * there are no rows or they didn't load.
 */
export function ListTable<T>({
  rows,
  isLoading = false,
  ...props
}: Omit<ComponentProps<typeof GroupedTable<T>>, "groups" | "showGroupHeaders" | "table"> & {
  rows: readonly T[];
  isLoading?: boolean;
  table: TableLayoutState;
}) {
  return (
    <GroupedTable
      {...props}
      showGroupHeaders={false}
      groups={[
        {
          id: "rows",
          title: props.ariaLabel,
          count: rows.length,
          items: [...rows],
          query: { isLoading, isError: false, isSuccess: !isLoading, error: null },
          emptyTitle: "",
        },
      ]}
    />
  );
}

function defaultKind<T>({ numeric }: GroupedTableColumn<T>): TableColumnKind {
  return numeric ? "number" : "text";
}

function GroupedTableCell<T>({
  column,
  value,
  controlled,
}: {
  column: GroupedTableColumn<T>;
  value: ReactNode;
  /** The table sets the widths, and can fit a column to what its cells hold. */
  controlled: boolean;
}) {
  const truncate = (column.overflow ?? "truncate") === "truncate";

  const style = {
    align: column.align,
    numeric: column.numeric,
    width: controlled ? undefined : column.width,
  };
  const content = (
    <div
      data-column-content={controlled ? column.id : undefined}
      className={cn("min-w-0", truncate ? "truncate" : "break-words")}
    >
      {isMissingCellValue(value) ? <NoValue /> : value}
    </div>
  );

  if (column.primary) {
    return (
      <TableRowHeader {...style} tone="content">
        {content}
      </TableRowHeader>
    );
  }
  return (
    // The label is beside the value on phones. A menu needs none.
    <TableCell
      {...style}
      tone="subtle"
      label={column.hideLabel ? undefined : column.label}
      // A menu stays beside the name there. Wider buttons get a line of their own.
      stackAtEnd={column.actions && column.width === "icon"}
    >
      {content}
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
