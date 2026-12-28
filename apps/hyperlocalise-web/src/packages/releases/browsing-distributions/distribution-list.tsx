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

import { type ReactNode, useState } from "react";
import { GearIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { SearchField } from "@/components/ui/search-field";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { RelativeTime } from "@/components/ui/relative-time";
import { RowName } from "@/components/ui/row-name";
import { TIME_COLUMN_SIZE, sortRowsBy } from "@/components/ui/table-column-layout";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
  type ViewToolbarActiveFilter,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";
import { NothingFound } from "@/components/ui/nothing-found";
import { SearchMatch, SearchMatchProvider } from "@/components/ui/search-match";
import { wordsMatcher } from "@/components/ui/search-match-ranges";

import {
  EMPTY_DISTRIBUTION_FILTERS,
  distributionStatus,
  filterDistributions,
  truncateHash,
  type Distribution,
  type DistributionFilters,
  type DistributionFormat,
  type DistributionStatus,
} from "./distribution";
import { DISTRIBUTION_FORMAT_MESSAGES } from "./distribution-formats";
import {
  DISTRIBUTION_STATUS_MESSAGES,
  DistributionStatusBadge,
  distributionStatusSortValue,
} from "./distribution-status-badge";
import { distributionsMessages } from "./distributions.messages";
import { ListPagination } from "@/packages/workspace/paging-lists/list-pagination";
import { paginate } from "@/packages/workspace/paging-lists/paginate";
import {} from "./releases-states";

type DistributionFilterField = "status" | "format";

const hasUnreleasedChanges = (distribution: Distribution) =>
  distributionStatus(distribution) !== "revoked" &&
  (distribution.unreleasedChanges?.length ?? 0) > 0;

/** The distributions of a project, with search, filters and pages. */
export function DistributionList({
  distributions,
  canManage,
  renderMark,
  onOpen,
  onOpenSettings,
  onReview,
}: {
  distributions: readonly Distribution[];
  canManage: boolean;
  /** "Saved" beside a row's buttons. */
  renderMark: (distribution: Distribution) => ReactNode;
  onOpen: (distribution: Distribution) => void;
  onOpenSettings: (distribution: Distribution) => void;
  onReview: (distribution: Distribution) => void;
}) {
  const intl = useIntl();
  const [filters, setFilters] = useState<DistributionFilters>(EMPTY_DISTRIBUTION_FILTERS);
  const [page, setPage] = useState(1);

  function updateFilters(next: Partial<DistributionFilters>) {
    setFilters((current) => ({ ...current, ...next }));
    setPage(1);
  }

  function toggleFilter(field: DistributionFilterField, value: string) {
    if (field === "status") {
      updateFilters({
        status: filters.status === value ? "all" : (value as DistributionStatus),
      });
    } else {
      updateFilters({
        format: filters.format === value ? "all" : (value as DistributionFormat),
      });
    }
  }

  const statusLabel = intl.formatMessage(distributionsMessages.columnStatus);
  const formatLabel = intl.formatMessage(distributionsMessages.columnFormat);
  const filterCategories: ViewToolbarFilterCategory<DistributionFilterField>[] = [
    {
      id: "status",
      label: statusLabel,
      options: (Object.keys(DISTRIBUTION_STATUS_MESSAGES) as DistributionStatus[]).map(
        (status) => ({
          value: status,
          label: intl.formatMessage(DISTRIBUTION_STATUS_MESSAGES[status]),
        }),
      ),
    },
    {
      id: "format",
      label: formatLabel,
      options: (Object.keys(DISTRIBUTION_FORMAT_MESSAGES) as DistributionFormat[]).map(
        (format) => ({
          value: format,
          label: intl.formatMessage(DISTRIBUTION_FORMAT_MESSAGES[format]),
        }),
      ),
    },
  ];
  const activeFilters: ViewToolbarActiveFilter<DistributionFilterField | "query">[] = [
    ...(filters.query.trim() !== ""
      ? [
          {
            id: "query",
            field: "query" as const,
            fieldLabel: intl.formatMessage(distributionsMessages.searchChipLabel),
            valueLabel: filters.query.trim(),
          },
        ]
      : []),
    ...(filters.status !== "all"
      ? [
          {
            id: "status",
            field: "status" as const,
            fieldLabel: statusLabel,
            valueLabel: intl.formatMessage(DISTRIBUTION_STATUS_MESSAGES[filters.status]),
          },
        ]
      : []),
    ...(filters.format !== "all"
      ? [
          {
            id: "format",
            field: "format" as const,
            fieldLabel: formatLabel,
            valueLabel: intl.formatMessage(DISTRIBUTION_FORMAT_MESSAGES[filters.format]),
          },
        ]
      : []),
  ];

  const destinationOf = (distribution: Distribution) =>
    distribution.destinationName ?? intl.formatMessage(distributionsMessages.hostedCdn);
  const filtered = filterDistributions(distributions, filters);
  const table = useTableLayout("distributions");
  const columns: GroupedTableColumn<Distribution>[] = [
    {
      id: "name",
      label: intl.formatMessage(distributionsMessages.columnName),
      primary: true,
      sortValue: (distribution) => distribution.name,
      cell: (distribution) => (
        <RowName
          name={
            <Button
              type="button"
              variant="link"
              tone="content"
              width="shrink"
              onClick={() => onOpen(distribution)}
            >
              <Text tagName="span" size="inherit" lineClamp={1}>
                <SearchMatch text={distribution.name} />
              </Text>
            </Button>
          }
          fullName={distribution.name}
          mark={renderMark(distribution)}
        />
      ),
    },
    {
      id: "status",
      label: statusLabel,
      kind: "status",
      width: "wide",
      sortValue: (distribution) => distributionStatusSortValue(distributionStatus(distribution)),
      cell: (distribution) => (
        <Row spacing="1u" alignY="center" constrainChildren={false}>
          <DistributionStatusBadge status={distributionStatus(distribution)} />
          {hasUnreleasedChanges(distribution) ? (
            <Badge variant="outline">
              <FormattedMessage {...distributionsMessages.unreleasedBadge} />
            </Badge>
          ) : null}
        </Row>
      ),
    },
    {
      id: "hash",
      label: intl.formatMessage(distributionsMessages.columnHash),
      width: "compact",
      cell: (distribution) => (
        <Tooltip>
          <TooltipTrigger
            render={
              <CopyButton
                value={distribution.publicHash}
                // The text on the button has to be part of its name.
                label={intl.formatList(
                  [
                    truncateHash(distribution.publicHash),
                    intl.formatMessage(distributionsMessages.copyHash, {
                      name: distribution.name,
                    }),
                  ],
                  { type: "unit" },
                )}
                variant="ghost"
                size="xs"
              />
            }
          >
            <Text font="mono" size="xsmall">
              {truncateHash(distribution.publicHash)}
            </Text>
          </TooltipTrigger>
          <TooltipContent>{distribution.publicHash}</TooltipContent>
        </Tooltip>
      ),
    },
    {
      id: "format",
      label: formatLabel,
      width: "compact",
      minRem: 7.5,
      sortValue: (distribution) =>
        intl.formatMessage(DISTRIBUTION_FORMAT_MESSAGES[distribution.format]),
      cell: (distribution) => (
        <FormattedMessage {...DISTRIBUTION_FORMAT_MESSAGES[distribution.format]} />
      ),
    },
    {
      id: "branch",
      label: intl.formatMessage(distributionsMessages.columnBranch),
      width: "compact",
      minRem: 6.5,
      sortValue: (distribution) => distribution.branchName,
      cell: (distribution) => distribution.branchName,
    },
    {
      id: "destination",
      label: intl.formatMessage(distributionsMessages.columnDestination),
      width: "compact",
      minRem: 6.5,
      sortValue: destinationOf,
      cell: destinationOf,
    },
    {
      id: "last-release",
      label: intl.formatMessage(distributionsMessages.columnLastRelease),
      kind: "date",
      ...TIME_COLUMN_SIZE,
      sortValue: ({ latestRelease }) =>
        latestRelease ? Date.parse(latestRelease.releasedAt) : null,
      cell: ({ latestRelease }) =>
        latestRelease ? (
          <RelativeTime value={latestRelease.releasedAt} />
        ) : (
          <FormattedMessage {...distributionsMessages.neverReleased} />
        ),
    },
    {
      id: "actions",
      label: intl.formatMessage(distributionsMessages.columnActions),
      hideLabel: true,
      actions: true,
      width: "wide",
      align: "end",
      cell: (distribution) => (
        <Row spacing="0.5u" alignX="end" alignY="center" constrainChildren={false}>
          {distribution.manifestUrl ? (
            <CopyButton
              value={distribution.manifestUrl}
              label={intl.formatMessage(distributionsMessages.copyUrl)}
              size="icon-xs"
            />
          ) : null}
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={intl.formatMessage(distributionsMessages.openSettingsLabel, {
              name: distribution.name,
            })}
            onClick={() => onOpenSettings(distribution)}
          >
            <GearIcon />
          </Button>
          {distributionStatus(distribution) !== "revoked" ? (
            <Button
              type="button"
              size="xs"
              variant={canManage && distribution === firstToReview ? "default" : "outline"}
              onClick={() => onReview(distribution)}
            >
              <FormattedMessage
                {...(canManage
                  ? distributionsMessages.openReview
                  : distributionsMessages.openReviewReadOnly)}
              />
            </Button>
          ) : null}
        </Row>
      ),
    },
  ];
  const sortValue = columns.find(({ id }) => id === table.sort?.columnId)?.sortValue;
  const sorted =
    table.sort && sortValue
      ? sortRowsBy(filtered, sortValue, table.sort.descending, intl.locale)
      : filtered;
  const current = paginate(sorted, page);
  const firstToReview = current.items.find((item) => distributionStatus(item) !== "revoked");

  return (
    <Rows spacing="1.5u">
      <SearchMatchProvider matcher={wordsMatcher(filters.query)}>
        <Rows spacing="0">
          <ViewToolbar variant="page">
            <SearchField
              pageSearch
              size="compact"
              width="medium"
              value={filters.query}
              onValueChange={(query) => updateFilters({ query })}
              label={intl.formatMessage(distributionsMessages.searchLabel)}
              placeholder={intl.formatMessage(distributionsMessages.searchPlaceholder)}
            />
            <ViewToolbarControls>
              <ViewToolbarFilterMenu
                categories={filterCategories}
                selectedValues={{
                  ...(filters.status !== "all" ? { status: [filters.status] } : {}),
                  ...(filters.format !== "all" ? { format: [filters.format] } : {}),
                }}
                onToggleValue={toggleFilter}
                activeCount={
                  (filters.status !== "all" ? 1 : 0) + (filters.format !== "all" ? 1 : 0)
                }
                ariaLabel={intl.formatMessage(distributionsMessages.filterMenuLabel)}
              />
              <TableColumnsMenu columns={columns} table={table} />
            </ViewToolbarControls>
          </ViewToolbar>
          <ViewToolbarActiveFilters
            variant="page"
            filters={activeFilters}
            onRemove={(field) =>
              updateFilters(field === "query" ? { query: "" } : { [field]: "all" })
            }
            onClearAll={() => updateFilters(EMPTY_DISTRIBUTION_FILTERS)}
          />
        </Rows>
      </SearchMatchProvider>

      {filtered.length === 0 ? (
        <NothingFound
          things="distributions"
          query={filters.query}
          isFiltered={filters.status !== "all" || filters.format !== "all"}
          onClearSearch={() => updateFilters({ query: "" })}
          onClearFilters={() => updateFilters({ status: "all", format: "all" })}
        />
      ) : (
        <>
          <ListTable
            ariaLabel={intl.formatMessage(distributionsMessages.tableLabel)}
            columns={columns}
            table={table}
            rows={current.items}
            getRowId={(distribution) => distribution.id}
            // The list has pages, so all of it is sorted here, before the page is cut out.
            serverSort={{
              columnIds: columns.flatMap(({ id, sortValue }) => (sortValue ? [id] : [])),
              sort: table.sort,
              onSortChange: (sort) => {
                table.onSortChange(sort);
                setPage(1);
              },
            }}
          />
          <ListPagination page={current} onPageChange={setPage} />
        </>
      )}
    </Rows>
  );
}
