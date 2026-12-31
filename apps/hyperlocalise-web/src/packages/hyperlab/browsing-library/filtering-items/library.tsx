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
import { ListToolbar } from "@/components/ui/list-toolbar";
import { useState, type ReactNode } from "react";
import { useIntl, type MessageDescriptor } from "react-intl";

import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { TIME_COLUMN_SIZE } from "@/components/ui/table-column-layout";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { useTableLayout } from "@/components/ui/use-table-layout";
import {
  ViewToolbarActiveFilters,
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
import { createFlagDialogMessages } from "@/packages/hyperlab/editing-flags/create-flag-dialog.messages";

import { audienceLibraryMessages } from "../audience-library.messages";
import { libraryMessages as messages } from "./library.messages";
import { RelativeTime } from "@/components/ui/relative-time";
import { NothingFound } from "@/components/ui/nothing-found";
import { SearchMatchProvider } from "@/components/ui/search-match";
import { matchesWords, wordsMatcher } from "@/components/ui/search-match-ranges";

type LibraryItem = { id: string; updatedAt: string; usage?: HyperlabUsage };

type FilterField = "use" | "state" | "kind";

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
  views,
  note,
  instead,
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
  footer?: ReactNode;
  /** The views of the page around it. The library's own views are then in the filter menu. */
  views?: ReactNode;
  /** Below the line above the list, such as who else uses it. */
  note?: ReactNode;
  /** Takes the place of the list while there is none, such as while it loads. */
  instead?: ReactNode;
}) {
  const intl = useIntl();
  const [view, setView] = useState("workspace");
  const [filters, setFilters] = useState(NO_FILTERS);
  const table = useTableLayout(listId);

  const updateFilters = (next: Partial<Filters>) =>
    setFilters((current) => ({ ...current, ...next }));

  // The latest change is first, until people sort by a column.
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
  const uses = [
    ...(projectId === undefined
      ? []
      : [{ value: "project", label: intl.formatMessage(messages.viewProject) }]),
    { value: "unused", label: intl.formatMessage(messages.viewUnused) },
  ];
  const isUseFiltered = views !== undefined && view !== "workspace";
  const categories: ViewToolbarFilterCategory<FilterField>[] = [
    ...(views === undefined
      ? []
      : [{ id: "use" as const, label: intl.formatMessage(messages.filterUse), options: uses }]),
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
      const chosen = category.id === "use" ? view : filters[category.id];
      const option = category.options.find((item) => item.value === chosen);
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
        <ListToolbar
          views={
            views ??
            (instead ? undefined : (
              <ViewToolbarViews
                views={[
                  {
                    id: "workspace",
                    label: intl.formatMessage(messages.viewWorkspace),
                    kind: "system",
                  },
                  ...uses.map(({ value, label }) => ({
                    id: value,
                    label,
                    kind: "system" as const,
                  })),
                ]}
                selectedViewId={view}
                onSelectView={setView}
              />
            ))
          }
          search={
            instead
              ? undefined
              : {
                  value: filters.query,
                  onChange: (query) => updateFilters({ query }),
                  label: intl.formatMessage(searchLabel),
                  placeholder: intl.formatMessage(searchLabel),
                }
          }
          controls={
            instead ? undefined : (
              <>
                <ViewToolbarFilterMenu
                  categories={categories}
                  selectedValues={{
                    ...(isUseFiltered ? { use: [view] } : {}),
                    ...(filters.state ? { state: [filters.state] } : {}),
                    ...(filters.kind ? { kind: [filters.kind] } : {}),
                  }}
                  onToggleValue={(field, value) =>
                    field === "use"
                      ? setView(view === value ? "workspace" : value)
                      : updateFilters({ [field]: filters[field] === value ? null : value })
                  }
                  activeCount={
                    (isUseFiltered ? 1 : 0) + (filters.state ? 1 : 0) + (filters.kind ? 1 : 0)
                  }
                />
                <TableColumnsMenu columns={columns} table={table} />
              </>
            )
          }
          actions={instead ? undefined : createAction}
        >
          <ViewToolbarActiveFilters
            variant="page"
            filters={activeFilters}
            onRemove={(field) =>
              field === "use"
                ? setView("workspace")
                : updateFilters({ [field]: field === "query" ? "" : null })
            }
            onClearAll={() => {
              if (isUseFiltered) setView("workspace");
              updateFilters(NO_FILTERS);
            }}
          />
        </ListToolbar>
      </SearchMatchProvider>
      {note}
      {instead ??
        (visible.length === 0 ? (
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
          <ListTable
            ariaLabel={ariaLabel}
            columns={columns}
            table={table}
            rows={visible}
            things="libraryItems"
            resetKey={JSON.stringify([view, filters])}
            getRowId={(item) => item.id}
          />
        ))}
      {instead || !footer ? null : (
        <Row
          spacing="1u"
          alignX="spaceBetween"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
        >
          {footer}
        </Row>
      )}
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
