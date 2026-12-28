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
import { useState, type ReactNode } from "react";
import { useIntl, type MessageDescriptor } from "react-intl";

import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { PageActions } from "@/components/ui/page-actions";
import { SearchField } from "@/components/ui/search-field";
import { TIME_COLUMN_SIZE, sortRowsBy } from "@/components/ui/table-column-layout";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { useTableLayout } from "@/components/ui/use-table-layout";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
  ViewToolbarViews,
  type ViewToolbarActiveFilter,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";
import {
  EXPERIMENT_STATES,
  experimentState,
} from "@/packages/hyperlab/running-experiments/experiment-state";
import { EXPERIMENT_STATE_MESSAGES } from "@/packages/hyperlab/running-experiments/status-badge";
import {
  usageOf,
  usedInProject,
  type HyperlabUsage,
} from "@/packages/hyperlab/tracking-usage/usage";
import { ListPagination } from "@/packages/workspace/paging-lists/list-pagination";
import { paginate } from "@/packages/workspace/paging-lists/paginate";
import { createFlagDialogMessages } from "@/packages/hyperlab/editing-flags/create-flag-dialog.messages";

import { audienceLibraryMessages } from "../audience-library.messages";
import { libraryMessages as messages } from "./library.messages";
import { RelativeTime } from "@/components/ui/relative-time";
import { NothingFound } from "@/components/ui/nothing-found";
import { SearchMatchProvider } from "@/components/ui/search-match";
import { matchesWords, wordsMatcher } from "@/components/ui/search-match-ranges";

type LibraryItem = { id: string; updatedAt: string; usage?: HyperlabUsage };

type FilterField = "state" | "kind";

type Filters = { query: string; state: string | null; kind: string | null };

const NO_FILTERS: Filters = { query: "", state: null, kind: null };

/** The views, filters and pages of one shared library. The latest change is first. */
export function HyperlabLibrary<T extends LibraryItem>({
  listId,
  things,
  ariaLabel,
  items,
  projectId,
  searchTextOf,
  kinds,
  searchLabel,
  columns,
  createAction,
  footer,
}: {
  /** For `useTableLayout`. */
  listId: string;
  things: "flags" | "audiences";
  ariaLabel: string;
  items: readonly T[];
  projectId?: string;
  searchTextOf: (item: T) => string;
  kinds?: { labels: Record<string, MessageDescriptor>; of: (item: T) => string };
  searchLabel: MessageDescriptor;
  columns: readonly GroupedTableColumn<T>[];
  createAction: ReactNode;
  footer: ReactNode;
}) {
  const intl = useIntl();
  const [view, setView] = useState("workspace");
  const [filters, setFilters] = useState(NO_FILTERS);
  const table = useTableLayout(listId);
  const [page, setPage] = useState(1);

  const updateFilters = (next: Partial<Filters>) => {
    setFilters((current) => ({ ...current, ...next }));
    setPage(1);
  };

  const visible = items
    .filter((item) => {
      const usage = usageOf(item);
      return (
        (view !== "unused" || usage.experiments.length === 0) &&
        (view !== "project" || (projectId !== undefined && usedInProject(usage, projectId))) &&
        (!filters.state ||
          usage.experiments.some((experiment) => experimentState(experiment) === filters.state)) &&
        (!filters.kind || kinds?.of(item) === filters.kind) &&
        matchesWords(filters.query, [searchTextOf(item)])
      );
    })
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  const sortValue = columns.find(({ id }) => id === table.sort?.columnId)?.sortValue;
  const sorted =
    table.sort && sortValue
      ? sortRowsBy(visible, sortValue, table.sort.descending, intl.locale)
      : visible;
  const current = paginate(sorted, page);

  const categories: ViewToolbarFilterCategory<FilterField>[] = [
    {
      id: "state",
      label: intl.formatMessage(messages.filterState),
      options: EXPERIMENT_STATES.map((state) => ({
        value: state,
        label: intl.formatMessage(EXPERIMENT_STATE_MESSAGES[state]),
      })),
    },
    ...(kinds
      ? [
          {
            id: "kind" as const,
            label: intl.formatMessage(createFlagDialogMessages.filterKind),
            options: Object.entries(kinds.labels).map(([value, label]) => ({
              value,
              label: intl.formatMessage(label),
            })),
          },
        ]
      : []),
  ];
  const activeFilters: ViewToolbarActiveFilter<FilterField | "query">[] = [
    ...(filters.query.trim()
      ? [
          {
            id: "query",
            field: "query" as const,
            fieldLabel: intl.formatMessage(messages.filterSearch),
            valueLabel: filters.query.trim(),
          },
        ]
      : []),
    ...categories.flatMap((category) => {
      const option = category.options.find((item) => item.value === filters[category.id]);
      return option
        ? [
            {
              id: category.id,
              field: category.id,
              fieldLabel: category.label,
              valueLabel: option.label,
            },
          ]
        : [];
    }),
  ];

  return (
    <Rows spacing="1.5u">
      <SearchMatchProvider matcher={wordsMatcher(filters.query)}>
        <Rows spacing="0">
          <ViewToolbar variant="page">
            <ViewToolbarViews
              views={[
                {
                  id: "workspace",
                  label: intl.formatMessage(messages.viewWorkspace),
                  kind: "system",
                },
                ...(projectId === undefined
                  ? []
                  : [
                      {
                        id: "project",
                        label: intl.formatMessage(messages.viewProject),
                        kind: "system" as const,
                      },
                    ]),
                { id: "unused", label: intl.formatMessage(messages.viewUnused), kind: "system" },
              ]}
              selectedViewId={view}
              onSelectView={(next) => {
                setView(next);
                setPage(1);
              }}
            />
            <ViewToolbarControls>
              <SearchField
                pageSearch
                size="compact"
                width="small"
                value={filters.query}
                onValueChange={(query) => updateFilters({ query })}
                label={intl.formatMessage(searchLabel)}
                placeholder={intl.formatMessage(searchLabel)}
              />
              <ViewToolbarFilterMenu
                categories={categories}
                selectedValues={{
                  ...(filters.state ? { state: [filters.state] } : {}),
                  ...(filters.kind ? { kind: [filters.kind] } : {}),
                }}
                onToggleValue={(field, value) =>
                  updateFilters({ [field]: filters[field] === value ? null : value })
                }
                activeCount={(filters.state ? 1 : 0) + (filters.kind ? 1 : 0)}
              />
              <TableColumnsMenu columns={columns} table={table} />
              {createAction ? <PageActions>{createAction}</PageActions> : null}
            </ViewToolbarControls>
          </ViewToolbar>
          <ViewToolbarActiveFilters
            variant="page"
            filters={activeFilters}
            onRemove={(field) => updateFilters({ [field]: field === "query" ? "" : null })}
            onClearAll={() => updateFilters(NO_FILTERS)}
          />
        </Rows>
      </SearchMatchProvider>
      {visible.length === 0 ? (
        <NothingFound
          things={things}
          query={filters.query}
          isFiltered={view !== "workspace" || filters.state !== null || filters.kind !== null}
          onClearSearch={() => updateFilters({ query: "" })}
          onClearFilters={() => {
            setView("workspace");
            updateFilters({ ...NO_FILTERS, query: filters.query });
          }}
        />
      ) : (
        <>
          <ListTable
            ariaLabel={ariaLabel}
            columns={columns}
            table={table}
            rows={current.items}
            getRowId={(item) => item.id}
          />
          <ListPagination page={current} onPageChange={setPage} />
        </>
      )}
      <Row spacing="1u" alignX="spaceBetween" alignY="center" wrap="wrap" constrainChildren={false}>
        {footer}
      </Row>
    </Rows>
  );
}

/** When an item last changed, as the last column of its library. */
export function useUpdatedColumn<T extends LibraryItem>(): GroupedTableColumn<T> {
  const intl = useIntl();
  return {
    id: "updated",
    label: intl.formatMessage(audienceLibraryMessages.columnUpdated),
    kind: "date",
    ...TIME_COLUMN_SIZE,
    sortValue: (item) => Date.parse(item.updatedAt),
    cell: (item) => <RelativeTime value={item.updatedAt} />,
  };
}
