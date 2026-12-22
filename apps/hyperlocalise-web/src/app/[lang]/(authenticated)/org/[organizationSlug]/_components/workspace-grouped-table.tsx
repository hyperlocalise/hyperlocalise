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
import { createElement, useState, type ReactNode } from "react";
import { CaretDownIcon, ArrowRightIcon, PlugIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { BrandLogomark } from "@/components/brand/brand-logomark";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { TmsProviderBrandMark } from "@/lib/providers/shared/tms-provider-brand-mark";
import { hasTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";

import { workspaceGroupedTableMessages as messages } from "./workspace-grouped-table.messages";

export type WorkspaceGroupedTableQuery = {
  isLoading: boolean;
  isError: boolean;
  isSuccess: boolean;
  error: Error | null;
  refetch?: () => void;
};

/** Horizontal alignment shared by a column's header and its cells. */
export type WorkspaceGroupedTableAlign = "start" | "center" | "end";

/**
 * Column width under the table's fixed layout. `fill` takes the remaining space; the
 * others reserve a fixed share so long values cannot push neighbouring columns.
 */
export type WorkspaceGroupedTableWidth = "fill" | "narrow" | "compact" | "medium" | "wide";

/** How a cell handles content wider than its column. */
export type WorkspaceGroupedTableOverflow = "truncate" | "wrap";

/**
 * A column owns its heading and its cell renderer, so reordering columns moves both together.
 * A renderer that returns `null`, `undefined`, `false` or an empty string shows the shared
 * missing-value placeholder in that column only.
 */
export type WorkspaceGroupedTableColumn<T> = {
  id: string;
  label: ReactNode;
  cell: (item: T) => ReactNode;
  /** Defaults to `end` for numeric columns and `start` otherwise. */
  align?: WorkspaceGroupedTableAlign;
  /** Defaults to `fill`. */
  width?: WorkspaceGroupedTableWidth;
  /** Defaults to `truncate`. */
  overflow?: WorkspaceGroupedTableOverflow;
  /** Uses tabular figures and aligns to the end unless `align` says otherwise. */
  numeric?: boolean;
  /** Marks the column that names the row; it reads in the foreground color. */
  primary?: boolean;
};

/** Content for a state row: loading, first-use empty, no results, or a recoverable error. */
export type WorkspaceGroupedTableStateContent = {
  title: string;
  description?: string;
  action?: ReactNode;
};

export type WorkspaceGroupedTableGroup<T> = {
  id: string;
  title: string;
  count: number;
  items: T[];
  query: WorkspaceGroupedTableQuery;
  emptyTitle: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  /**
   * Set while search or filters narrow the list. An empty result then shows `noResults`
   * instead of the first-use empty content.
   */
  isFiltered?: boolean;
  noResults?: WorkspaceGroupedTableStateContent;
  headerActions?: ReactNode;
  providerKind?: string;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
};

const ALIGN_CLASS: Record<WorkspaceGroupedTableAlign, string> = {
  start: "text-start",
  center: "text-center",
  end: "text-end",
};

const WIDTH_CLASS: Record<WorkspaceGroupedTableWidth, string | undefined> = {
  fill: undefined,
  narrow: "w-28",
  compact: "w-36",
  medium: "w-48",
  wide: "w-56",
};

const LOADING_ROW_COUNT = 3;

function columnAlign<T>(column: WorkspaceGroupedTableColumn<T>): WorkspaceGroupedTableAlign {
  return column.align ?? (column.numeric ? "end" : "start");
}

function columnSizingClassName<T>(column: WorkspaceGroupedTableColumn<T>) {
  return cn(WIDTH_CLASS[column.width ?? "fill"], ALIGN_CLASS[columnAlign(column)]);
}

function isMissingCellValue(value: ReactNode) {
  return value === null || value === undefined || value === false || value === "";
}

export function WorkspaceGroupedTable<T>({
  ariaLabel,
  columns,
  groups,
  getRowId,
  showGroupHeaders = true,
  compact = false,
}: {
  ariaLabel: string;
  columns: readonly WorkspaceGroupedTableColumn<T>[];
  groups: readonly WorkspaceGroupedTableGroup<T>[];
  getRowId: (item: T) => string;
  showGroupHeaders?: boolean;
  compact?: boolean;
}) {
  const intl = useIntl();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const columnCount = columns.length;

  return (
    <div className="space-y-3">
      {groups.map((group, groupIndex) => {
        const isCollapsed = showGroupHeaders && (collapsed[group.id] ?? false);
        const tableLabel = groupIndex === 0 ? ariaLabel : group.title;
        const hasItems = group.items.length > 0;
        const showRows = hasItems && (group.query.isSuccess || group.query.isError);
        const showEmpty = group.query.isSuccess && !hasItems;
        const emptyContent: WorkspaceGroupedTableStateContent =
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
          <section
            key={group.id}
            className="overflow-hidden rounded-xl border border-border bg-card"
          >
            {showGroupHeaders ? (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5 text-left text-sm font-medium text-foreground hover:bg-muted/40"
                  aria-expanded={!isCollapsed}
                  aria-label={intl.formatMessage(
                    isCollapsed ? messages.expandGroupAria : messages.collapseGroupAria,
                    { group: group.title },
                  )}
                  onClick={() =>
                    setCollapsed((current) => ({
                      ...current,
                      [group.id]: !isCollapsed,
                    }))
                  }
                >
                  {group.providerKind ? (
                    <span aria-hidden className="flex size-5 shrink-0 items-center justify-center">
                      {group.providerKind === "native" ? (
                        <BrandLogomark
                          alt=""
                          width={24}
                          height={24}
                          className="size-6 max-w-none shrink-0"
                        />
                      ) : hasTmsProviderBranding(group.providerKind) ? (
                        <TmsProviderBrandMark
                          providerKind={group.providerKind}
                          compact
                          className="size-5 rounded-none border-0 bg-transparent p-0"
                        />
                      ) : (
                        <PlugIcon className="size-4 text-muted-foreground" />
                      )}
                    </span>
                  ) : null}
                  <span className="truncate">{group.title}</span>
                  <span className="font-normal tabular-nums text-muted-foreground">
                    {group.count}
                  </span>
                  {createElement(isCollapsed ? ArrowRightIcon : CaretDownIcon, {
                    className: "ms-auto size-3.5 shrink-0 text-muted-foreground",
                  })}
                </button>
                {group.headerActions ? (
                  <div className="min-w-0 px-3 pb-2.5 sm:max-w-sm sm:px-0 sm:pb-0 sm:pe-3">
                    {group.headerActions}
                  </div>
                ) : null}
              </div>
            ) : null}

            {isCollapsed ? null : (
              <div className="overflow-x-auto">
                <table
                  className={cn("w-full table-fixed", compact ? "min-w-96" : "min-w-[48rem]")}
                  aria-label={tableLabel}
                  aria-busy={group.query.isLoading || group.isLoadingMore ? true : undefined}
                >
                  <thead>
                    <tr
                      className={cn(
                        "text-xs font-medium text-muted-foreground",
                        showGroupHeaders && "border-t border-border/70",
                      )}
                    >
                      {columns.map((column) => (
                        <th
                          key={column.id}
                          scope="col"
                          className={cn(
                            "px-3 py-2 align-bottom font-medium break-words hyphens-auto",
                            columnSizingClassName(column),
                          )}
                        >
                          {column.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {group.query.isLoading
                      ? Array.from({ length: LOADING_ROW_COUNT }).map((_, index) => (
                          <tr key={`${group.id}-skeleton-${index}`} aria-hidden="true">
                            {columns.map((column) => (
                              <td
                                key={column.id}
                                className={cn("px-3 py-2.5", columnSizingClassName(column))}
                              >
                                <Skeleton
                                  className={cn(
                                    "h-4 w-24 max-w-full",
                                    columnAlign(column) === "end" && "ms-auto",
                                    columnAlign(column) === "center" && "mx-auto",
                                  )}
                                />
                              </td>
                            ))}
                          </tr>
                        ))
                      : null}
                    {group.query.isError && !hasItems ? (
                      <WorkspaceGroupedTableStateRow columnCount={columnCount}>
                        <GroupedTableError
                          error={group.query.error}
                          onRetry={group.query.refetch}
                        />
                      </WorkspaceGroupedTableStateRow>
                    ) : null}
                    {showEmpty ? (
                      <WorkspaceGroupedTableStateRow columnCount={columnCount}>
                        <TypographyP size="small" weight="medium" tone="content">
                          {emptyContent.title}
                        </TypographyP>
                        {emptyContent.description ? (
                          <TypographyP
                            wrapStyle="pretty"
                            className="mt-1 max-w-lg"
                            size="small"
                            tone="subtle"
                          >
                            {emptyContent.description}
                          </TypographyP>
                        ) : null}
                        {emptyContent.action ? (
                          <div className="mt-3">{emptyContent.action}</div>
                        ) : null}
                      </WorkspaceGroupedTableStateRow>
                    ) : null}
                    {showRows
                      ? group.items.map((item) => {
                          const rowId = getRowId(item);
                          return (
                            <tr key={rowId} className="border-t border-border/50 hover:bg-muted/30">
                              {columns.map((column) => (
                                <WorkspaceGroupedTableCell
                                  key={column.id}
                                  column={column}
                                  value={column.cell(item)}
                                />
                              ))}
                            </tr>
                          );
                        })
                      : null}
                    {group.query.isError && hasItems ? (
                      <WorkspaceGroupedTableStateRow columnCount={columnCount} compact>
                        <GroupedTableError
                          error={group.query.error}
                          onRetry={group.query.refetch}
                        />
                      </WorkspaceGroupedTableStateRow>
                    ) : null}
                    {showLoadMore ? (
                      <tr className="border-t border-border/50">
                        <td colSpan={columnCount} className="px-3 py-2.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            shape="pill"
                            onClick={group.onLoadMore}
                            disabled={group.isLoadingMore}
                          >
                            <FormattedMessage
                              {...(group.isLoadingMore ? messages.loadingMore : messages.loadMore)}
                            />
                          </Button>
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

function WorkspaceGroupedTableCell<T>({
  column,
  value,
}: {
  column: WorkspaceGroupedTableColumn<T>;
  value: ReactNode;
}) {
  const missing = isMissingCellValue(value);

  return (
    <td
      className={cn(
        "px-3 py-2.5 text-sm text-muted-foreground",
        column.primary && "font-medium text-foreground",
        column.numeric && "tabular-nums",
        columnSizingClassName(column),
      )}
    >
      <div
        className={cn(
          "min-w-0",
          (column.overflow ?? "truncate") === "truncate" ? "truncate" : "break-words",
        )}
      >
        {missing ? <MissingCellValue /> : value}
      </div>
    </td>
  );
}

function MissingCellValue() {
  const intl = useIntl();

  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{intl.formatMessage(messages.missingValue)}</span>
    </>
  );
}

/** A full-width row for loading, empty, no-results or error content inside the table body. */
export function WorkspaceGroupedTableStateRow({
  columnCount,
  compact = false,
  children,
}: {
  columnCount: number;
  /** Tighter padding for a row shown below existing rows. */
  compact?: boolean;
  children: ReactNode;
}) {
  return (
    <tr className={cn(compact && "border-t border-border/50")}>
      <td colSpan={columnCount} className={cn("px-4", compact ? "py-4" : "py-6")}>
        {children}
      </td>
    </tr>
  );
}

function GroupedTableError({ error, onRetry }: { error: Error | null; onRetry?: () => void }) {
  const intl = useIntl();

  return (
    <>
      <TypographyP tone="critical" size="small" weight="medium">
        {intl.formatMessage(messages.loadFailed)}
      </TypographyP>
      <TypographyP className="mt-1" size="xsmall" tone="subtle">
        {error instanceof Error ? error.message : intl.formatMessage(messages.loadFailedFallback)}
      </TypographyP>
      {onRetry ? (
        <Button type="button" variant="outline" size="sm" className="mt-3" onClick={onRetry}>
          <FormattedMessage {...messages.retry} />
        </Button>
      ) : null}
    </>
  );
}
