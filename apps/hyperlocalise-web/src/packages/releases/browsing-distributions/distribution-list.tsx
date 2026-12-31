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

import { sortRowsBy } from "@/components/ui/table-column-layout";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { cloneElement, type ReactElement, type ReactNode, useState } from "react";
import { GearIcon, LinkIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { ReleasesIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { IconTile } from "@/components/ui/icon-tile";
import { LanguageList } from "@/components/ui/language";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { RelativeTime } from "@/components/ui/relative-time";
import { RowMenuButton, RowMenuLinkItems } from "@/components/ui/row-menu";
import { RowName } from "@/components/ui/row-name";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { LANGUAGES_COLUMN_SIZE } from "@/components/ui/table-column-layout";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import {
  ViewToolbarActiveFilters,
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
  hasUnreleasedChanges,
  truncateHash,
  type Distribution,
  type DistributionFilters,
  type DistributionFormat,
  type DistributionStatus,
  type UnreleasedChange,
} from "./distribution";
import { DISTRIBUTION_FORMAT_MESSAGES } from "./distribution-formats";
import {
  DISTRIBUTION_STATUS_MESSAGES,
  DistributionStatusBadge,
  distributionStatusSortValue,
} from "./distribution-status-badge";
import { distributionsMessages } from "./distributions.messages";

type DistributionFilterField = "status" | "format";

const WAITING_MESSAGES = {
  format: distributionsMessages.waitingFormat,
  locales: distributionsMessages.waitingLocales,
  files: distributionsMessages.waitingFiles,
  languageMapping: distributionsMessages.waitingLanguageMapping,
} as const satisfies Record<UnreleasedChange, MessageDescriptor>;

/** The changed settings that apps get only after the next release. */
export function WaitingChanges({
  distribution,
}: {
  distribution: Pick<Distribution, "unreleasedChanges">;
}) {
  const intl = useIntl();
  return (
    <Badge intent="warning" appearance="muted">
      {intl.formatList(
        (distribution.unreleasedChanges ?? []).map((change) =>
          intl.formatMessage(WAITING_MESSAGES[change]),
        ),
        { type: "unit" },
      )}
    </Badge>
  );
}

/** The distributions of a project, with search, filters and pages. */
export function DistributionList({
  distributions,
  canManage,
  views,
  instead,
  createAction,
  renderMark,
  distributionLink,
  onCopyUrl,
  onOpenSettings,
  onReview,
}: {
  distributions: readonly Distribution[];
  canManage: boolean;
  /** The views of the Releases page, which start the line above the list. */
  views?: ReactNode;
  /** Takes the place of the list while there is none, such as while it loads. */
  instead?: ReactNode;
  /** The button that makes a distribution. */
  createAction?: ReactNode;
  /** "Saved" beside a row's buttons. */
  renderMark: (distribution: Distribution) => ReactNode;
  /** The link to a distribution's page, without children. */
  distributionLink: (distribution: Distribution) => ReactElement;
  /** Copies its public address, and says so with `renderMark`. */
  onCopyUrl: (distribution: Distribution) => void;
  onOpenSettings: (distribution: Distribution) => void;
  onReview: (distribution: Distribution) => void;
}) {
  const intl = useIntl();
  const [filters, setFilters] = useState<DistributionFilters>(EMPTY_DISTRIBUTION_FILTERS);

  function updateFilters(next: Partial<DistributionFilters>) {
    setFilters((current) => ({ ...current, ...next }));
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
          leading={
            <IconTile size="xs" tone="info">
              <ReleasesIcon />
            </IconTile>
          }
          name={cloneElement(
            distributionLink(distribution),
            {},
            <SearchMatch text={distribution.name} />,
          )}
          fullName={distribution.name}
          mark={renderMark(distribution)}
        />
      ),
    },
    {
      id: "status",
      label: statusLabel,
      kind: "status",
      width: "compact",
      minRem: 8.5,
      sortValue: (distribution) => distributionStatusSortValue(distributionStatus(distribution)),
      cell: (distribution) => <DistributionStatusBadge status={distributionStatus(distribution)} />,
    },
    {
      id: "apps-get",
      label: intl.formatMessage(distributionsMessages.columnAppsGet),
      kind: "date",
      width: "text",
      // "Release 124 Yesterday, 12:48 PM" stays whole.
      minRem: 14.5,
      sortValue: ({ latestRelease }) =>
        latestRelease ? Date.parse(latestRelease.releasedAt) : null,
      cell: (distribution) => {
        const { latestRelease } = distribution;
        if (!latestRelease || distributionStatus(distribution) === "revoked") return null;
        if (latestRelease.status !== "success") {
          return <FormattedMessage {...distributionsMessages.earlierRelease} />;
        }
        return (
          <Row tagName="span" spacing="1u" alignY="center" constrainChildren={false} width="auto">
            {latestRelease.sequence === undefined ? null : (
              <Text tagName="span" size="inherit">
                <FormattedMessage
                  {...distributionsMessages.releaseNumber}
                  values={{ sequence: latestRelease.sequence }}
                />
              </Text>
            )}
            <Text tagName="span" size="inherit" tone="subtle">
              <RelativeTime value={latestRelease.releasedAt} />
            </Text>
          </Row>
        );
      },
    },
    {
      id: "waiting",
      label: intl.formatMessage(distributionsMessages.columnWaiting),
      width: "medium",
      minRem: 9.5,
      sortValue: (distribution) =>
        hasUnreleasedChanges(distribution) ? distribution.unreleasedChanges?.length : null,
      cell: (distribution) =>
        hasUnreleasedChanges(distribution) ? <WaitingChanges distribution={distribution} /> : null,
    },
    {
      id: "languages",
      label: intl.formatMessage(distributionsMessages.columnLanguages),
      ...LANGUAGES_COLUMN_SIZE,
      cell: (distribution) => <LanguageList collapses locales={distribution.locales} />,
    },
    {
      id: "hash",
      optional: true,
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
      optional: true,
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
      optional: true,
      label: intl.formatMessage(distributionsMessages.columnBranch),
      width: "compact",
      minRem: 6.5,
      sortValue: (distribution) => distribution.branchName,
      cell: (distribution) => distribution.branchName,
    },
    {
      id: "destination",
      optional: true,
      label: intl.formatMessage(distributionsMessages.columnDestination),
      width: "compact",
      minRem: 6.5,
      sortValue: destinationOf,
      cell: destinationOf,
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
          {distributionStatus(distribution) !== "revoked" ? (
            <Button
              type="button"
              size="xs"
              variant={canManage && distribution === firstToReview ? "default" : "outline"}
              onClick={() => onReview(distribution)}
            >
              <FormattedMessage
                {...(!canManage
                  ? distributionsMessages.openReviewReadOnly
                  : distribution.latestRelease
                    ? distributionsMessages.openReview
                    : distributionsMessages.openFirstReview)}
              />
            </Button>
          ) : null}
          <RowMenuButton />
        </Row>
      ),
    },
  ];
  const sortValue = columns.find(({ id }) => id === table.sort?.columnId)?.sortValue;
  const sorted =
    table.sort && sortValue
      ? sortRowsBy(filtered, sortValue, table.sort.descending, intl.locale)
      : filtered;
  // Only what waits for a release calls for one.
  const firstToReview = sorted.find(hasUnreleasedChanges);

  return (
    <Rows spacing="1.5u">
      <SearchMatchProvider matcher={wordsMatcher(filters.query)}>
        <ListToolbar
          views={views}
          actions={instead ? undefined : createAction}
          search={
            instead
              ? undefined
              : {
                  value: filters.query,
                  onChange: (query) => updateFilters({ query }),
                  label: intl.formatMessage(distributionsMessages.searchLabel),
                  placeholder: intl.formatMessage(distributionsMessages.searchPlaceholder),
                }
          }
          controls={
            instead ? undefined : (
              <>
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
              </>
            )
          }
        >
          <ViewToolbarActiveFilters
            variant="page"
            filters={activeFilters}
            onRemove={(field) =>
              updateFilters(field === "query" ? { query: "" } : { [field]: "all" })
            }
            onClearAll={() => updateFilters(EMPTY_DISTRIBUTION_FILTERS)}
          />
        </ListToolbar>
      </SearchMatchProvider>

      {instead ??
        (filtered.length === 0 ? (
          <NothingFound
            things="distributions"
            query={filters.query}
            isFiltered={filters.status !== "all" || filters.format !== "all"}
            onClearSearch={() => updateFilters({ query: "" })}
            onClearFilters={() => updateFilters({ status: "all", format: "all" })}
          />
        ) : (
          <ListTable
            ariaLabel={intl.formatMessage(distributionsMessages.tableLabel)}
            columns={columns}
            table={table}
            rows={filtered}
            things="distributions"
            resetKey={JSON.stringify(filters)}
            getRowId={(distribution) => distribution.id}
            rowMenu={(distribution) => ({
              label: intl.formatMessage(distributionsMessages.rowMenu, { name: distribution.name }),
              items: (
                <>
                  <RowMenuLinkItems link={distributionLink(distribution)} icon={<ReleasesIcon />}>
                    <FormattedMessage {...distributionsMessages.openDistribution} />
                  </RowMenuLinkItems>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => onOpenSettings(distribution)}>
                    <GearIcon />
                    <FormattedMessage {...distributionsMessages.openSettings} />
                  </DropdownMenuItem>
                  {distribution.manifestUrl ? (
                    <DropdownMenuItem onClick={() => onCopyUrl(distribution)}>
                      <LinkIcon />
                      <FormattedMessage {...distributionsMessages.copyUrl} />
                    </DropdownMenuItem>
                  ) : null}
                </>
              ),
            })}
          />
        ))}
    </Rows>
  );
}
