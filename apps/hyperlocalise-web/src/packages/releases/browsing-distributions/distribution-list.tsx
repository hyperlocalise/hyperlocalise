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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text, TypographyP } from "@/components/ui/typography";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
  type ViewToolbarActiveFilter,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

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
import { DISTRIBUTION_STATUS_MESSAGES, DistributionStatusBadge } from "./distribution-status-badge";
import { distributionsMessages } from "./distributions.messages";
import { ListPagination } from "@/packages/workspace/paging-lists/list-pagination";
import { paginate } from "@/packages/workspace/paging-lists/paginate";
import { ReleasesNoMatches } from "./releases-states";

type DistributionFilterField = "status" | "format";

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

  const filtered = filterDistributions(distributions, filters);
  const current = paginate(filtered, page);
  const firstToReview = current.items.find((item) => distributionStatus(item) !== "revoked");

  return (
    <Rows spacing="1.5u">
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
              activeCount={(filters.status !== "all" ? 1 : 0) + (filters.format !== "all" ? 1 : 0)}
              ariaLabel={intl.formatMessage(distributionsMessages.filterMenuLabel)}
            />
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

      {filtered.length === 0 ? (
        <ReleasesNoMatches onClear={() => updateFilters(EMPTY_DISTRIBUTION_FILTERS)} />
      ) : (
        <>
          <Table density="comfortable" minWidth="large" stackBelow="small" frame="outline">
            <TableHeader background="muted">
              <TableRow>
                <TableHead>
                  <FormattedMessage {...distributionsMessages.columnName} />
                </TableHead>
                <TableHead>
                  <FormattedMessage {...distributionsMessages.columnHash} />
                </TableHead>
                <TableHead>
                  <FormattedMessage {...distributionsMessages.columnFormat} />
                </TableHead>
                <TableHead>
                  <FormattedMessage {...distributionsMessages.columnBranch} />
                </TableHead>
                <TableHead>
                  <FormattedMessage {...distributionsMessages.columnDestination} />
                </TableHead>
                <TableHead>
                  <FormattedMessage {...distributionsMessages.columnLastRelease} />
                </TableHead>
                <TableHead>
                  <FormattedMessage {...distributionsMessages.columnStatus} />
                </TableHead>
                <TableHead>
                  <VisuallyHidden>
                    <FormattedMessage {...distributionsMessages.columnActions} />
                  </VisuallyHidden>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {current.items.map((distribution) => {
                const status = distributionStatus(distribution);
                return (
                  <TableRow key={distribution.id}>
                    <TableCell>
                      <button
                        type="button"
                        className="text-start font-medium break-words underline-offset-4 hover:underline focus-visible:underline"
                        onClick={() => onOpen(distribution)}
                      >
                        {distribution.name}
                      </button>
                    </TableCell>
                    <TableCell label={<FormattedMessage {...distributionsMessages.columnHash} />}>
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
                            />
                          }
                        >
                          <Text font="mono" size="xsmall">
                            {truncateHash(distribution.publicHash)}
                          </Text>
                        </TooltipTrigger>
                        <TooltipContent>{distribution.publicHash}</TooltipContent>
                      </Tooltip>
                    </TableCell>
                    <TableCell label={<FormattedMessage {...distributionsMessages.columnFormat} />}>
                      <FormattedMessage {...DISTRIBUTION_FORMAT_MESSAGES[distribution.format]} />
                    </TableCell>
                    <TableCell label={<FormattedMessage {...distributionsMessages.columnBranch} />}>
                      <Badge variant="outline" maxWidth="full">
                        <Text tagName="span" size="inherit" lineClamp={1}>
                          {distribution.branchName}
                        </Text>
                      </Badge>
                    </TableCell>
                    <TableCell
                      label={<FormattedMessage {...distributionsMessages.columnDestination} />}
                    >
                      <TypographyP size="small">
                        {distribution.destinationName ??
                          intl.formatMessage(distributionsMessages.hostedCdn)}
                      </TypographyP>
                    </TableCell>
                    <TableCell
                      label={<FormattedMessage {...distributionsMessages.columnLastRelease} />}
                    >
                      {distribution.latestRelease ? (
                        <time dateTime={distribution.latestRelease.releasedAt}>
                          {intl.formatDate(distribution.latestRelease.releasedAt, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </time>
                      ) : (
                        <TypographyP size="small">
                          <FormattedMessage {...distributionsMessages.neverReleased} />
                        </TypographyP>
                      )}
                    </TableCell>
                    <TableCell label={<FormattedMessage {...distributionsMessages.columnStatus} />}>
                      <Row spacing="0.5u" wrap="wrap" constrainChildren={false} width="auto">
                        <DistributionStatusBadge status={status} />
                        {status !== "revoked" &&
                        (distribution.unreleasedChanges?.length ?? 0) > 0 ? (
                          <Badge variant="outline">
                            <FormattedMessage {...distributionsMessages.unreleasedBadge} />
                          </Badge>
                        ) : null}
                      </Row>
                    </TableCell>
                    <TableCell align="end">
                      <Row
                        spacing="1u"
                        alignX="end"
                        wrap="wrap"
                        constrainChildren={false}
                        width="auto"
                      >
                        {distribution.manifestUrl ? (
                          <CopyButton value={distribution.manifestUrl}>
                            <FormattedMessage {...distributionsMessages.copyUrl} />
                          </CopyButton>
                        ) : null}
                        {renderMark(distribution)}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={intl.formatMessage(distributionsMessages.openSettingsLabel, {
                            name: distribution.name,
                          })}
                          onClick={() => onOpenSettings(distribution)}
                        >
                          <GearIcon data-icon="inline-start" />
                          <FormattedMessage {...distributionsMessages.openSettings} />
                        </Button>
                        {status !== "revoked" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant={
                              canManage && distribution === firstToReview ? "default" : "outline"
                            }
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
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <ListPagination page={current} onPageChange={setPage} />
        </>
      )}
    </Rows>
  );
}
