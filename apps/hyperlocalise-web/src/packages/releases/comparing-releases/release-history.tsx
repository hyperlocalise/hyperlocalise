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

import { CaretRightIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
  type ViewToolbarActiveFilter,
} from "@/components/ui/view-toolbar";
import { personFilterOption } from "@/components/ui/view-toolbar-person-option";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { ListPagination } from "@/packages/workspace/paging-lists/list-pagination";
import { LIST_PAGE_SIZE } from "@/packages/workspace/paging-lists/paginate";
import {
  ReleasesFirstUse,
  ReleasesNoMatches,
} from "@/packages/releases/browsing-distributions/releases-states";

import { DateRangeFilter, formatDateRange } from "./date-range-filter";
import {
  EMPTY_HISTORY_FILTERS,
  type ReleaseHistoryFilters,
  type ReleaseHistoryPage,
  type ReleaseHistoryPosition,
  type ReleaseSummary,
} from "./release-comparisons";
import { releaseHistoryMessages as messages } from "./release-history.messages";
import { personName, ReleasePerson } from "./release-person";

type FilterField = "publishedBy" | "dates";

/** A release's number, and whether apps get it. */
export function ReleaseName({
  release,
}: {
  release: Pick<ReleaseSummary, "sequence" | "isLive" | "status">;
}) {
  return (
    <Box tagName="span" display="inline-flex" flexWrap="wrap" alignY="center" spacing="1u">
      <Text tagName="span" weight="medium" size="inherit">
        <FormattedMessage {...messages.releaseName} values={{ sequence: release.sequence }} />
      </Text>
      {release.isLive ? (
        <StatusBadge status="done">
          <FormattedMessage {...messages.live} />
        </StatusBadge>
      ) : release.status !== "success" ? (
        <StatusBadge status="failed">
          <FormattedMessage {...messages.failed} />
        </StatusBadge>
      ) : null}
    </Box>
  );
}

/** Every release of a distribution, newest first, one server page at a time. */
export function ReleaseHistory({
  page: { releases, total, nextCursor, publishers },
  isRefreshing,
  position,
  onPositionChange,
  onOpenRelease,
}: {
  page: ReleaseHistoryPage;
  /** Whether another page is on its way, while this one still shows. */
  isRefreshing: boolean;
  /** Held by the caller, so it survives opening a comparison. */
  position: ReleaseHistoryPosition;
  onPositionChange: (position: ReleaseHistoryPosition) => void;
  onOpenRelease: (releaseId: string) => void;
}) {
  const intl = useIntl();
  const { filters, cursors } = position;

  function updateFilters(next: Partial<ReleaseHistoryFilters>) {
    onPositionChange({ filters: { ...filters, ...next }, cursors: [] });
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

  const pageNumber = cursors.length + 1;
  const start = cursors.length * LIST_PAGE_SIZE;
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
            <Title tagName="h3" typographyRole="group-title">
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
        <ReleasesNoMatches onClear={() => updateFilters(EMPTY_HISTORY_FILTERS)} />
      ) : (
        <Box display="flex" flexDirection="column" spacing="1.5u" pending={isRefreshing}>
          <Table density="comfortable" minWidth="large" stackBelow="small" frame="outline">
            <TableHeader background="muted">
              <TableRow>
                <TableHead>
                  <FormattedMessage {...messages.columnRelease} />
                </TableHead>
                <TableHead>
                  <FormattedMessage {...messages.columnPublished} />
                </TableHead>
                <TableHead>
                  <FormattedMessage {...messages.columnPublishedBy} />
                </TableHead>
                <TableHead>
                  <FormattedMessage {...messages.columnTranslations} />
                </TableHead>
                <TableHead>
                  <FormattedMessage {...messages.columnLocales} />
                </TableHead>
                <TableHead>
                  <VisuallyHidden>
                    <FormattedMessage {...messages.columnActions} />
                  </VisuallyHidden>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {releases.map((release) => (
                <ReleaseRow key={release.id} release={release} onOpen={onOpenRelease} />
              ))}
            </TableBody>
          </Table>
          <ListPagination
            page={{
              items: releases,
              page: pageNumber,
              pageCount: Math.max(pageNumber, Math.ceil(total / LIST_PAGE_SIZE)),
              start: start + 1,
              end: Math.min(start + LIST_PAGE_SIZE, total),
              total,
            }}
            onPageChange={(next) => {
              if (next < pageNumber) {
                onPositionChange({ filters, cursors: cursors.slice(0, -1) });
              } else if (nextCursor !== null && !isRefreshing) {
                // Until the next page arrives, `nextCursor` still belongs to the one before it.
                onPositionChange({ filters, cursors: [...cursors, nextCursor] });
              }
            }}
          />
        </Box>
      )}
    </Rows>
  );
}

function ReleaseRow({
  release,
  onOpen,
}: {
  release: ReleaseSummary;
  onOpen: (releaseId: string) => void;
}) {
  const intl = useIntl();
  const { changes } = release;
  const notRecorded = (
    <Text tagName="span" tone="subtle" size="inherit">
      <FormattedMessage {...messages.notRecorded} />
    </Text>
  );
  return (
    <TableRow>
      <TableCell>
        <ReleaseName release={release} />
      </TableCell>
      <TableCell label={<FormattedMessage {...messages.columnPublished} />}>
        <time dateTime={release.releasedAt}>
          {intl.formatDate(release.releasedAt, { dateStyle: "medium", timeStyle: "short" })}
        </time>
      </TableCell>
      <TableCell label={<FormattedMessage {...messages.columnPublishedBy} />}>
        <ReleasePerson person={release.publishedBy} />
      </TableCell>
      <TableCell label={<FormattedMessage {...messages.columnTranslations} />}>
        {changes ? (
          <TypographyP size="small">
            {intl.formatNumber(changes.added + changes.updated + changes.removed)}
          </TypographyP>
        ) : (
          notRecorded
        )}
      </TableCell>
      <TableCell label={<FormattedMessage {...messages.columnLocales} />}>
        {changes ? (
          <FormattedMessage
            {...messages.localesChanged}
            values={{ changed: changes.localesChanged, total: changes.localesTotal }}
          />
        ) : (
          notRecorded
        )}
      </TableCell>
      <TableCell align="end">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label={intl.formatMessage(messages.viewChangesLabel, {
            sequence: release.sequence,
          })}
          onClick={() => onOpen(release.id)}
        >
          <FormattedMessage {...messages.viewChanges} />
          <CaretRightIcon data-icon="inline-end" className="rtl:rotate-180" />
        </Button>
      </TableCell>
    </TableRow>
  );
}
