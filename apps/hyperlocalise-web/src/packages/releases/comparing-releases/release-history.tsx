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
"use client";

import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { NextIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { CellText } from "@/components/ui/cell-text";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { NoValue } from "@/components/ui/no-value";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { RowName } from "@/components/ui/row-name";
import { StatusBadge, statusSortValue, type StatusKind } from "@/components/ui/status-badge";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { Title, TypographyP } from "@/components/ui/typography";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
  type ViewToolbarActiveFilter,
} from "@/components/ui/view-toolbar";
import { personFilterOption } from "@/components/ui/view-toolbar-person-option";
import { ReleasesFirstUse } from "@/packages/releases/browsing-distributions/releases-states";

import { DateRangeFilter, formatDateRange } from "./date-range-filter";
import {
  EMPTY_HISTORY_FILTERS,
  type ReleaseHistoryFilters,
  type ReleaseHistoryList,
  type ReleaseSummary,
} from "./release-comparisons";
import { releaseHistoryMessages as messages } from "./release-history.messages";
import { personName } from "./release-person";
import { ExactTime } from "@/components/ui/relative-time";
import { NothingFound } from "@/components/ui/nothing-found";

type FilterField = "publishedBy" | "dates";

/** Whether apps get a release, got it before, or never did. */
export function ReleaseStatusBadge({
  release,
}: {
  release: Pick<ReleaseSummary, "isLive" | "status">;
}) {
  const kind = releaseStatusKind(release);
  return (
    <StatusBadge status={kind}>
      <FormattedMessage
        {...(kind === "done"
          ? messages.live
          : kind === "failed"
            ? messages.failed
            : messages.replaced)}
      />
    </StatusBadge>
  );
}

const releaseStatusKind = ({
  isLive,
  status,
}: Pick<ReleaseSummary, "isLive" | "status">): StatusKind =>
  isLive ? "done" : status === "success" ? "stopped" : "failed";

const changeCount = ({ changes }: ReleaseSummary) =>
  changes && changes.added + changes.updated + changes.removed;

function useReleaseColumns(
  onOpenRelease: (releaseId: string) => void,
): GroupedTableColumn<ReleaseSummary>[] {
  const intl = useIntl();
  const notRecorded = <NoValue label={intl.formatMessage(messages.notRecorded)} />;
  return [
    {
      id: "release",
      label: intl.formatMessage(messages.columnRelease),
      primary: true,
      kind: "number",
      sortValue: ({ sequence }) => sequence,
      cell: ({ sequence }) => (
        <RowName name={<FormattedMessage {...messages.releaseName} values={{ sequence }} />} />
      ),
    },
    {
      id: "status",
      label: intl.formatMessage(messages.columnStatus),
      kind: "status",
      width: "compact",
      minRem: 7.5,
      sortValue: (release) => statusSortValue(releaseStatusKind(release)),
      cell: (release) => <ReleaseStatusBadge release={release} />,
    },
    {
      id: "published-by",
      label: intl.formatMessage(messages.columnPublishedBy),
      width: "wide",
      minRem: 10,
      sortValue: ({ publishedBy }) => publishedBy && personName(intl, publishedBy),
      cell: ({ publishedBy }) => (
        <Row spacing="1u" alignY="center" constrainChildren={false}>
          {publishedBy ? (
            <PersonAvatar userId={publishedBy.id} name={personName(intl, publishedBy)} />
          ) : null}
          <CellText tone="subtle">{personName(intl, publishedBy)}</CellText>
        </Row>
      ),
    },
    {
      id: "translations",
      label: intl.formatMessage(messages.columnTranslations),
      numeric: true,
      width: "compact",
      minRem: 7,
      sortValue: changeCount,
      cell: (release) => {
        const count = changeCount(release);
        return count === null ? notRecorded : intl.formatNumber(count);
      },
    },
    {
      id: "languages",
      optional: true,
      label: intl.formatMessage(messages.columnLocales),
      numeric: true,
      width: "medium",
      minRem: 10,
      sortValue: ({ changes }) => changes?.localesChanged,
      cell: ({ changes }) =>
        changes ? (
          <FormattedMessage
            {...messages.localesChanged}
            values={{ changed: changes.localesChanged, total: changes.localesTotal }}
          />
        ) : (
          notRecorded
        ),
    },
    {
      id: "published",
      label: intl.formatMessage(messages.columnPublished),
      kind: "date",
      width: "medium",
      sortValue: ({ releasedAt }) => Date.parse(releasedAt),
      cell: ({ releasedAt }) => <ExactTime value={releasedAt} />,
    },
    {
      id: "actions",
      label: intl.formatMessage(messages.columnActions),
      hideLabel: true,
      actions: true,
      align: "end",
      width: "icon",
      cell: ({ id, sequence }) => (
        <Button
          type="button"
          size="icon-xs"
          variant="quiet"
          aria-label={intl.formatMessage(messages.viewChangesLabel, { sequence })}
          onClick={(event) => {
            event.stopPropagation();
            onOpenRelease(id);
          }}
        >
          <NextIcon />
        </Button>
      ),
    },
  ];
}

/** Every release of a distribution, newest first. */
export function ReleaseHistory({
  history: { releases, total, publishers },
  isRefreshing,
  filters,
  onFiltersChange,
  onShowMore,
  isLoadingMore = false,
  actions,
  onOpenRelease,
}: {
  history: ReleaseHistoryList;
  /** Other filters are on their way, while the old releases still show. */
  isRefreshing: boolean;
  /** Held by the caller, so they survive opening a comparison. */
  filters: ReleaseHistoryFilters;
  onFiltersChange: (filters: ReleaseHistoryFilters) => void;
  /** Gets the older releases. Leave it out when all are here. */
  onShowMore?: () => void;
  isLoadingMore?: boolean;
  /** After the filters, such as a link to all activity. */
  actions?: ReactNode;
  onOpenRelease: (releaseId: string) => void;
}) {
  const intl = useIntl();
  const table = useTableLayout("releases");
  const columns = useReleaseColumns(onOpenRelease);

  function updateFilters(next: Partial<ReleaseHistoryFilters>) {
    onFiltersChange({ ...filters, ...next });
  }

  const dateLabel = formatDateRange(intl, filters.dates);
  const publisherLabel = intl.formatMessage(messages.publisherFilter);
  const personOptions = publishers.map((person) =>
    personFilterOption({ userId: person.id, name: personName(intl, person) }),
  );
  const activeFilters: ViewToolbarActiveFilter<FilterField>[] = [
    ...(filters.publishedBy
      ? [
          {
            id: "publishedBy",
            field: "publishedBy" as const,
            fieldLabel: publisherLabel,
            valueLabel: personName(
              intl,
              publishers.find((person) => person.id === filters.publishedBy) ?? null,
            ),
            valueIcon: personOptions.find(({ value }) => value === filters.publishedBy)?.icon,
          },
        ]
      : []),
    ...(dateLabel
      ? [
          {
            id: "dates",
            field: "dates" as const,
            fieldLabel: intl.formatMessage(messages.dateFilter),
            valueLabel: dateLabel,
          },
        ]
      : []),
  ];

  if (total === 0 && activeFilters.length === 0) {
    return (
      <ReleasesFirstUse
        title={<FormattedMessage {...messages.historyEmptyTitle} />}
        description={<FormattedMessage {...messages.historyEmptyDescription} />}
      />
    );
  }

  return (
    <Rows
      tagName="section"
      spacing="1.5u"
      aria-label={intl.formatMessage(messages.historyTitle)}
      aria-busy={isRefreshing}
    >
      <Box>
        <ViewToolbar variant="page">
          <Row spacing="1u" alignY="baseline" wrap="wrap" constrainChildren={false} width="auto">
            <Title tagName="h2" typographyRole="section-title">
              <FormattedMessage {...messages.historyTitle} />
            </Title>
            <TypographyP size="small" tone="subtle" aria-live="polite">
              <FormattedMessage {...messages.releaseCount} values={{ count: total }} />
            </TypographyP>
          </Row>
          <ViewToolbarControls>
            <DateRangeFilter value={filters.dates} onChange={(dates) => updateFilters({ dates })} />
            <ViewToolbarFilterMenu<"publishedBy">
              categories={[
                {
                  id: "publishedBy",
                  label: publisherLabel,
                  options: personOptions,
                },
              ]}
              selectedValues={filters.publishedBy ? { publishedBy: [filters.publishedBy] } : {}}
              onToggleValue={(_field, value) =>
                updateFilters({ publishedBy: filters.publishedBy === value ? null : value })
              }
              activeCount={filters.publishedBy ? 1 : 0}
              ariaLabel={intl.formatMessage(messages.filterLabel)}
            />
            <TableColumnsMenu columns={columns} table={table} />
            {actions}
          </ViewToolbarControls>
        </ViewToolbar>
        <ViewToolbarActiveFilters
          variant="page"
          filters={activeFilters}
          onRemove={(field) => updateFilters({ [field]: EMPTY_HISTORY_FILTERS[field] })}
          onClearAll={() => updateFilters(EMPTY_HISTORY_FILTERS)}
        />
      </Box>

      {total === 0 ? (
        <NothingFound
          things="releases"
          isFiltered
          onClearFilters={() => updateFilters(EMPTY_HISTORY_FILTERS)}
        />
      ) : (
        <Box display="flex" flexDirection="column" spacing="1.5u" pending={isRefreshing}>
          <ListTable
            ariaLabel={intl.formatMessage(messages.historyTitle)}
            columns={columns}
            table={table}
            rows={releases}
            getRowId={({ id }) => id}
            onRowClick={({ id }) => onOpenRelease(id)}
            things="releases"
            serverPages={{ total, onShowMore, isLoadingMore }}
          />
        </Box>
      )}
    </Rows>
  );
}
