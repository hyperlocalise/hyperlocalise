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
import { CaretRightIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { PageActions } from "@/components/ui/page-actions";
import { SearchField } from "@/components/ui/search-field";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarDisplayMenu,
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
import { HyperlabEmptyState } from "@/packages/hyperlab/showing-pages/empty-state";
import { HyperlabTable, HyperlabTableCell } from "@/packages/hyperlab/showing-pages/table";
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

type LibraryItem = { id: string; updatedAt: string; usage?: HyperlabUsage };

type FilterField = "state" | "kind";

type Filters = { query: string; state: string | null; kind: string | null };

type LibraryOrder = "updated" | "name" | "usage";

const NO_FILTERS: Filters = { query: "", state: null, kind: null };

/** The views, filters, sort order and pages of one shared library. */
export function HyperlabLibrary<T extends LibraryItem>({
  items,
  projectId,
  nameOf,
  searchTextOf,
  kinds,
  searchLabel,
  headers,
  renderRow,
  createAction,
  footer,
}: {
  items: readonly T[];
  projectId?: string;
  nameOf: (item: T) => string;
  searchTextOf: (item: T) => string;
  kinds?: { labels: Record<string, MessageDescriptor>; of: (item: T) => string };
  searchLabel: MessageDescriptor;
  headers: ReactNode[];
  renderRow: (item: T) => ReactNode;
  createAction: ReactNode;
  footer: ReactNode;
}) {
  const intl = useIntl();
  const [view, setView] = useState("workspace");
  const [filters, setFilters] = useState(NO_FILTERS);
  const [order, setOrder] = useState<LibraryOrder>("updated");
  const [descending, setDescending] = useState(true);
  const [page, setPage] = useState(1);

  const updateFilters = (next: Partial<Filters>) => {
    setFilters((current) => ({ ...current, ...next }));
    setPage(1);
  };
  const reset = () => {
    setView("workspace");
    updateFilters(NO_FILTERS);
  };

  const query = filters.query.trim().toLocaleLowerCase();
  const visible = items
    .filter((item) => {
      const usage = usageOf(item);
      return (
        (view !== "unused" || usage.experiments.length === 0) &&
        (view !== "project" || (projectId !== undefined && usedInProject(usage, projectId))) &&
        (!filters.state ||
          usage.experiments.some((experiment) => experimentState(experiment) === filters.state)) &&
        (!filters.kind || kinds?.of(item) === filters.kind) &&
        searchTextOf(item).toLocaleLowerCase().includes(query)
      );
    })
    .sort((left, right) => {
      const byName = nameOf(left).localeCompare(nameOf(right), intl.locale);
      const compared =
        order === "name"
          ? byName
          : order === "usage"
            ? usageOf(left).experiments.length - usageOf(right).experiments.length
            : left.updatedAt.localeCompare(right.updatedAt);
      return (descending ? -compared : compared) || byName;
    });
  const current = paginate(visible, page);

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
    ...(query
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
            <ViewToolbarDisplayMenu
              orderOptions={[
                { value: "updated", label: intl.formatMessage(messages.orderUpdated) },
                { value: "name", label: intl.formatMessage(messages.orderName) },
                { value: "usage", label: intl.formatMessage(messages.orderUsage) },
              ]}
              orderBy={order}
              onOrderByChange={(next) => {
                setOrder(next);
                setDescending(next !== "name");
              }}
              orderDirection={descending ? "desc" : "asc"}
              onOrderDirectionToggle={() => setDescending((value) => !value)}
            />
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
      {visible.length === 0 ? (
        <HyperlabEmptyState
          title={<FormattedMessage {...messages.noMatches} />}
          description={<FormattedMessage {...messages.noMatchesHint} />}
          action={
            <Button type="button" size="sm" variant="outline" onClick={reset}>
              <FormattedMessage {...messages.clearFilters} />
            </Button>
          }
        />
      ) : (
        <>
          <HyperlabTable rows="stack" headers={headers}>
            {current.items.map(renderRow)}
          </HyperlabTable>
          <ListPagination page={current} onPageChange={setPage} />
        </>
      )}
      <Row spacing="1u" alignX="spaceBetween" alignY="center" wrap="wrap" constrainChildren={false}>
        {footer}
      </Row>
    </Rows>
  );
}

export function UpdatedCell({ value }: { value: string }) {
  const intl = useIntl();
  return (
    <HyperlabTableCell label={<FormattedMessage {...audienceLibraryMessages.columnUpdated} />}>
      <time dateTime={value} className="whitespace-nowrap">
        {intl.formatDate(value, { dateStyle: "medium" })}
      </time>
    </HyperlabTableCell>
  );
}

export function ChevronCell() {
  return (
    <HyperlabTableCell width="icon" tone="subtlest" stackAtEnd>
      <CaretRightIcon aria-hidden className="rtl:rotate-180" />
    </HyperlabTableCell>
  );
}
