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
import { CaretDownIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { DisclosureIcon, ForwardIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
  TableDetailRow,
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
import { useRangeSelection } from "@/hooks/use-range-selection";
import { cn } from "@/lib/primitives/cn";

import { LIST_PAGE_SIZE, ListEnd, type ListEndProps } from "./list-end";
import type { ListEndThings } from "./list-end.messages";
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
  "fill" | "icon" | "narrow" | "compact" | "time" | "medium" | "wide" | "text"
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
  /** With `table`: off until somebody turns it on in the `TableColumnsMenu` above the list. */
  optional?: boolean;
  /** The label as plain text, for menus and screen readers. Needed when `label` isn't a string. */
  name?: string;
  /** With `table`: what the figures mean, for a heading that needs a sentence. */
  help?: string;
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

/** Checkboxes before the rows. Holding Shift selects every row in between, as they are sorted now. */
export type GroupedTableSelection<T> = {
  selectedIds: ReadonlySet<string>;
  onSelect: (ids: readonly string[], selected: boolean) => void;
  /** Names the checkbox of a row, such as "Select Agency". */
  label: (item: T) => string;
  /** Names the checkbox in the heading. */
  allLabel: string;
  disabled?: boolean;
  /** For a row that is on its way out, such as one that says "Approved". */
  isRowDisabled?: (item: T) => boolean;
};

/** Rows that open to show more under them. Put a `RowDetailsButton` in the name of the row. */
export type GroupedTableDetails<T> = {
  /** Null for a row with nothing more to show. */
  render: (item: T) => ReactNode;
  isOpen: (item: T) => boolean;
};

/** Content for a state row: loading, first-use empty, no results, or a recoverable error. */
type GroupedTableStateContent = {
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
   * Set while search or filters narrow the list. An empty result then shows `noResults`, a
   * `NothingFound`, instead of the first-use empty content.
   */
  isFiltered?: boolean;
  noResults?: ReactNode;
  headerActions?: ReactNode;
  /** A decorative mark before the title, such as a logo. Screen readers skip it. */
  icon?: ReactNode;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  /** Rows that `onLoadMore` adds, for the words on its button. */
  pageSize?: number;
  /** Shows only the first rows, after they are sorted. */
  limit?: number;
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
  selection,
  details,
  onRowClick,
  isCurrentRow,
  onPhones = "rows",
  things,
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
  /** Needs `table`. */
  selection?: GroupedTableSelection<T>;
  details?: GroupedTableDetails<T>;
  /** A bigger target for the pointer. The keyboard needs a link or a button in the name. */
  onRowClick?: (item: T) => void;
  /** Tints the row that is open beside the list. */
  isCurrentRow?: (item: T) => boolean;
  /**
   * `rows` puts the values of a row under its name. `columns` is for figures that people compare: the
   * table slides, and the name stays.
   */
  onPhones?: "rows" | "columns";
  /** What the list holds. A list on a page says it, so that it ends with how many there are. */
  things?: ListEndThings;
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
  const hasCheckbox = table !== undefined && selection !== undefined;
  const columnCount = shown.length + (hasCheckbox ? 1 : 0);
  const widths = table ? tableColumnWidths(shown, table.layout.widths, { hasCheckbox }) : null;
  const stacks = onPhones === "rows";
  // A controlled table has its widths on the columns.
  const shownShapes = table ? shown.map((column) => ({ ...column, width: undefined })) : shown;
  const sortValue = localSort
    ? columns.find((column) => column.id === localSort.columnId)?.sortValue
    : undefined;
  const sorted = groups.map((group) =>
    (localSort && sortValue
      ? sortRowsBy(group.items, sortValue, localSort.descending, intl.locale)
      : group.items
    ).slice(0, group.limit),
  );
  const canShowMore = (group: GroupedTableGroup<T>) =>
    group.query.isSuccess &&
    !group.query.isLoading &&
    Boolean(group.onLoadMore) &&
    (group.hasMore || group.items.length > (group.limit ?? Infinity));
  const select = useRangeSelection({
    ids: selection
      ? sorted
          .flat()
          .filter((item) => !selection.isRowDisabled?.(item))
          .map(getRowId)
      : [],
    selectedCount: selection?.selectedIds.size ?? 0,
    onSelect: (ids, selected) => selection?.onSelect(ids, selected),
  });

  const [onlyGroup] = groups;
  const end = showGroupHeaders ? (
    things && groups.every(({ query }) => query.isSuccess) ? (
      <ListEnd things={things} shown={groups.reduce((total, { count }) => total + count, 0)} />
    ) : null
  ) : onlyGroup?.query.isSuccess && (things || canShowMore(onlyGroup)) ? (
    <ListEnd
      things={things}
      shown={sorted[0]!.length}
      total={onlyGroup.count}
      step={onlyGroup.pageSize}
      onShowMore={canShowMore(onlyGroup) ? onlyGroup.onLoadMore : undefined}
      isLoadingMore={onlyGroup.isLoadingMore}
    />
  ) : null;

  const list = (
    <Rows spacing="1.5u">
      {groups.map((group, groupIndex) => {
        const isCollapsed = showGroupHeaders && (collapsed[group.id] ?? false);
        const tableLabel = groupIndex === 0 ? ariaLabel : group.title;
        const items = sorted[groupIndex]!;
        const hasItems = items.length > 0;
        const showRows = hasItems && (group.query.isSuccess || group.query.isError);
        const showEmpty = group.query.isSuccess && !hasItems;
        const emptyContent: GroupedTableStateContent = {
          title: group.emptyTitle,
          description: group.emptyDescription,
          action: group.emptyAction,
        };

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
                  {createElement(isCollapsed ? ForwardIcon : CaretDownIcon, {
                    className: "ms-auto size-3.5 shrink-0 text-muted-foreground",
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
                stickyFirstColumn={hasCheckbox ? "after-checkbox" : table !== undefined || !stacks}
                stickyOn={stacks ? "above-phones" : "all"}
                stickyLastColumn={table !== undefined && shown.some(({ actions }) => actions)}
                surface="card"
                stackBelow={stacks ? "small" : undefined}
                rowHover
                busy={group.query.isLoading || group.isLoadingMore}
                aria-label={tableLabel}
              >
                {widths ? (
                  <TableColumnWidths widths={widths} hasCheckbox={hasCheckbox} stacks={stacks} />
                ) : null}
                <TableHeader background={table ? "muted" : "none"}>
                  <TableRow>
                    {hasCheckbox ? (
                      <SelectAllHead selection={selection} items={items} getRowId={getRowId} />
                    ) : null}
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
                    <TableLoadingRows
                      columns={hasCheckbox ? [{}, ...shownShapes] : shownShapes}
                      rows={loadingRows}
                    />
                  ) : null}
                  {showEmpty && group.isFiltered && group.noResults ? (
                    <TableStateRow colSpan={columnCount}>{group.noResults}</TableStateRow>
                  ) : showEmpty ? (
                    <TableStateRow colSpan={columnCount} {...emptyContent} />
                  ) : null}
                  {showRows
                    ? items.map((item) => {
                        const failure = rowFailure?.(item);
                        const menu = rowMenu?.(item);
                        const detail = details?.render(item);
                        const id = getRowId(item);
                        const isSelected = selection?.selectedIds.has(id) ?? false;
                        const row = (
                          <TableRow
                            flash={isNewRow?.(item)}
                            selected={isSelected || isCurrentRow?.(item) || undefined}
                            onClick={onRowClick ? () => onRowClick(item) : undefined}
                          >
                            {hasCheckbox ? (
                              <TableCell stackAtStart onClick={(event) => event.stopPropagation()}>
                                <Checkbox
                                  checked={isSelected}
                                  disabled={selection.disabled || selection.isRowDisabled?.(item)}
                                  onCheckedChange={(checked, { shiftKey }) =>
                                    select(id, checked === true, shiftKey)
                                  }
                                  aria-label={selection.label(item)}
                                />
                              </TableCell>
                            ) : null}
                            {shown.map((column) => (
                              <GroupedTableCell
                                key={column.id}
                                column={column}
                                value={column.cell(item)}
                                controlled={table !== undefined}
                                stacks={stacks}
                              />
                            ))}
                          </TableRow>
                        );
                        return (
                          <Fragment key={id}>
                            {rowMenu ? <RowMenu {...(menu ?? NO_ROW_MENU)}>{row}</RowMenu> : row}
                            {failure ? (
                              <TableRow>
                                <TableCell colSpan={columnCount}>{failure}</TableCell>
                              </TableRow>
                            ) : null}
                            {detail ? (
                              <TableDetailRow
                                colSpan={columnCount}
                                open={details?.isOpen(item) ?? false}
                              >
                                {detail}
                              </TableDetailRow>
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
                  {showGroupHeaders && canShowMore(group) ? (
                    <TableRow>
                      <TableCell colSpan={columnCount}>
                        <ListEnd
                          shown={items.length}
                          total={group.count}
                          step={group.pageSize}
                          onShowMore={group.onLoadMore}
                          isLoadingMore={group.isLoadingMore}
                        />
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            )}
          </Box>
        );
      })}
      {end}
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

function SelectAllHead<T>({
  selection,
  items,
  getRowId,
}: {
  selection: GroupedTableSelection<T>;
  items: readonly T[];
  getRowId: (item: T) => string;
}) {
  const ids = items.filter((item) => !selection.isRowDisabled?.(item)).map(getRowId);
  const count = ids.filter((id) => selection.selectedIds.has(id)).length;
  const isAll = ids.length > 0 && count === ids.length;
  return (
    <TableHead alignY="middle">
      <Checkbox
        checked={isAll || (count > 0 && "indeterminate")}
        disabled={selection.disabled}
        onCheckedChange={() => selection.onSelect(ids, !isAll)}
        aria-label={selection.allLabel}
      />
    </TableHead>
  );
}

/** The arrow before the name of a row that opens. See `details` of `GroupedTable`. */
export function RowDetailsButton({
  open,
  label,
  onToggle,
}: {
  open: boolean;
  /** Says which row it opens, because every row has this button. */
  label: string;
  /** Leave it out for a row with nothing more to show. Its name stays in line with the others. */
  onToggle?: () => void;
}) {
  if (!onToggle) return <span className="size-6 shrink-0" />;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      tone="muted"
      aria-expanded={open}
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
    >
      <DisclosureIcon open={open} />
    </Button>
  );
}

/**
 * One list in a `GroupedTable`, without a heading over it. The page says what to show instead when
 * there are no rows or they didn't load.
 */
export function ListTable<T>({
  rows,
  isLoading = false,
  isPartial = false,
  isRefreshing = false,
  resetKey = "",
  serverPages,
  ...props
}: Omit<ComponentProps<typeof GroupedTable<T>>, "groups" | "showGroupHeaders" | "table"> & {
  rows: readonly T[];
  isLoading?: boolean;
  /** These are not all of the rows, so the headings don't sort them. */
  isPartial?: boolean;
  /** Newer rows are on their way, while these still show. */
  isRefreshing?: boolean;
  /** Names the search and filters. When it changes, the list starts with its first rows again. */
  resetKey?: string;
  /** For a list that asks the server for its next rows. Leave `onShowMore` out when all are here. */
  serverPages?: Pick<ListEndProps, "step" | "onShowMore" | "isLoadingMore"> & { total: number };
  table: TableLayoutState;
}) {
  const [more, setMore] = useState({ resetKey, count: 0 });
  // A list on a page shows its first rows, and more when people ask.
  const limit =
    props.things && !serverPages
      ? LIST_PAGE_SIZE + (more.resetKey === resetKey ? more.count : 0)
      : undefined;
  return (
    <GroupedTable
      {...props}
      showGroupHeaders={false}
      groups={[
        {
          id: "rows",
          title: props.ariaLabel,
          count: serverPages?.total ?? rows.length,
          items: [...rows],
          query: { isLoading, isError: false, isSuccess: !isLoading, error: null },
          emptyTitle: "",
          hasMore: isPartial || Boolean(serverPages?.onShowMore),
          isLoadingMore: serverPages?.isLoadingMore ?? isRefreshing,
          limit,
          pageSize: serverPages?.step,
          onLoadMore: limit ? () => setMore({ resetKey, count: limit }) : serverPages?.onShowMore,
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
  stacks,
}: {
  column: GroupedTableColumn<T>;
  value: ReactNode;
  /** The table sets the widths, and can fit a column to what its cells hold. */
  controlled: boolean;
  /** On phones a value has a line of its own, so all of it shows. */
  stacks: boolean;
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
      className={cn(
        "min-w-0",
        truncate ? "truncate" : "break-words",
        stacks && "max-sm:wrap-anywhere max-sm:whitespace-normal",
        stacks && !column.primary && "max-sm:text-end",
      )}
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
