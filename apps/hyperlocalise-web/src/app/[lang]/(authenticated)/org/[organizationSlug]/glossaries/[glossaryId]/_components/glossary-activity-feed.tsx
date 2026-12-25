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
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { personFilterOption } from "@/components/ui/view-toolbar-person-option";
import { PersonAvatar } from "@/components/ui/person-avatar";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title } from "@/components/ui/typography";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";
import { SearchField } from "@/components/ui/search-field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type {
  GlossaryHistoryEventRecord,
  GlossaryHistoryPageResponse,
} from "@/lib/glossary/glossary-api.schema";
import type { GlossaryHistoryFilters } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { saveGoSvcDownload } from "@/lib/go-svc/save-go-svc-download";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { displayTimeZone } from "@/lib/time-zone/calendar-day";

import {
  describeGlossaryEvent,
  glossaryDayLabel,
  glossaryImportRunId,
  groupGlossaryEventsByDay,
} from "./glossary-activity";
import { glossaryActivityMessages as messages } from "./glossary-activity.messages";
import {
  isInvalidGlossaryHistoryCursorError,
  isUnavailableGlossaryHistoryError,
  toGlossaryHistoryError,
} from "./glossary-history-error";
import { glossaryHistoryPageMessages as historyMessages } from "./glossary-history-page.messages";
import { GlossaryCategoryBadge, GlossaryChangeList } from "./glossary-history-visuals";

const PAGE_SIZE = 50;
const HOUR_MS = 3_600_000;

const TYPE_FILTERS: { value: string; message: MessageDescriptor }[] = [
  { value: "review", message: messages.filterReviews },
  { value: "proposal", message: messages.filterProposals },
  { value: "status", message: messages.filterStatuses },
  { value: "term", message: messages.filterTerms },
  { value: "concept", message: messages.filterConcepts },
  { value: "delete", message: messages.filterDeletes },
  { value: "import", message: messages.filterImports },
  { value: "projects", message: messages.filterProjects },
  { value: "settings", message: messages.filterSettings },
];

const DATE_FILTERS: { value: string; hours: number; message: MessageDescriptor }[] = [
  { value: "24h", hours: 24, message: messages.date24h },
  { value: "7d", hours: 7 * 24, message: messages.date7d },
  { value: "30d", hours: 30 * 24, message: messages.date30d },
  { value: "90d", hours: 90 * 24, message: messages.date90d },
];

type ActivityFilterField = "actor" | "type" | "date";
type ActivityFilterValues = Record<ActivityFilterField, string | null>;

const NO_FILTERS: ActivityFilterValues = { actor: null, type: null, date: null };

/** Every change to a glossary, newest first, by day, with filters and a CSV export. */
export function GlossaryActivityFeed({
  organizationSlug,
  glossaryId,
}: {
  organizationSlug: string;
  glossaryId: string;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const { client: goSvcClient } = useGoSvcClient();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(NO_FILTERS);
  // The start of the range is fixed when it is picked, so paging keeps one window.
  const [from, setFrom] = useState<string | null>(null);
  const [paginationEpoch, setPaginationEpoch] = useState(0);
  const [cursorNotice, setCursorNotice] = useState<string | null>(null);

  const filters: GlossaryHistoryFilters = {
    topLevel: true,
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(selected.actor ? { actorUserId: selected.actor } : {}),
    ...(selected.type ? { category: selected.type } : {}),
    ...(from ? { from } : {}),
  };
  const hasFilters = Object.keys(filters).length > 1;
  const filterKey = JSON.stringify(filters);

  const historyQuery = useInfiniteQuery({
    queryKey: ["glossary-history", organizationSlug, glossaryId, filterKey, paginationEpoch],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      try {
        return (await goSvcClient.glossary.concepts.history(
          organizationSlug,
          glossaryId,
          { ...filters, limit: PAGE_SIZE, ...(pageParam ? { cursor: pageParam } : {}) },
          { signal },
        )) as unknown as GlossaryHistoryPageResponse;
      } catch (error) {
        throw toGlossaryHistoryError(error, intl.formatMessage(historyMessages.errorTitle));
      }
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

  const actorsQuery = useQuery({
    queryKey: ["glossary-history-actors", organizationSlug, glossaryId],
    queryFn: ({ signal }) =>
      goSvcClient.glossary.concepts.historyActors(organizationSlug, glossaryId, { signal }),
    retry: false,
  });
  const actors = actorsQuery.data?.actors ?? [];

  const exportLog = useMutation({
    onMutate: failure.clear,
    mutationFn: () =>
      goSvcClient.glossary.concepts.historyExport(organizationSlug, glossaryId, filters),
    onSuccess: (file) => saveGoSvcDownload(file, "glossary-activity.csv"),
    onError: (error) => {
      const title = intl.formatMessage(messages.exportFailed);
      failure.show(title, goSvcErrorMessage(error, title));
    },
  });

  const invalidCursor = isInvalidGlossaryHistoryCursorError(historyQuery.error);
  useEffect(() => {
    if (!invalidCursor) return;
    setCursorNotice(intl.formatMessage(historyMessages.invalidCursor));
    setPaginationEpoch((epoch) => epoch + 1);
  }, [intl, invalidCursor]);

  useEffect(() => {
    setCursorNotice(null);
  }, [filterKey]);

  const timeZone = displayTimeZone(intl);
  const days = useMemo(
    () =>
      groupGlossaryEventsByDay(
        historyQuery.data?.pages.flatMap((page) => page.events) ?? [],
        timeZone,
      ),
    [historyQuery.data?.pages, timeZone],
  );
  const unavailable = isUnavailableGlossaryHistoryError(historyQuery.error);

  const setFilter = (field: ActivityFilterField, value: string | null) => {
    setSelected((current) => ({ ...current, [field]: value }));
    if (field === "date") {
      const hours = DATE_FILTERS.find((option) => option.value === value)?.hours;
      setFrom(hours ? new Date(Date.now() - hours * HOUR_MS).toISOString() : null);
    }
  };
  const categories: ViewToolbarFilterCategory<ActivityFilterField>[] = [
    {
      id: "actor",
      label: intl.formatMessage(messages.filterPerson),
      loading: actorsQuery.isPending,
      options: actors.map(({ displayName, ...actor }) =>
        personFilterOption({ ...actor, name: displayName }),
      ),
    },
    {
      id: "type",
      label: intl.formatMessage(messages.filterType),
      options: TYPE_FILTERS.map(({ value, message }) => ({
        value,
        label: intl.formatMessage(message),
      })),
    },
    {
      id: "date",
      label: intl.formatMessage(messages.filterDate),
      options: DATE_FILTERS.map(({ value, message }) => ({
        value,
        label: intl.formatMessage(message),
      })),
    },
  ];
  const activeFilters = categories.flatMap(({ id, label, options }) => {
    const value = selected[id];
    return value
      ? [
          {
            id,
            field: id,
            fieldLabel: label,
            valueLabel: options.find((option) => option.value === value)?.label ?? value,
            valueIcon: options.find((option) => option.value === value)?.icon,
          },
        ]
      : [];
  });

  return (
    <Box display="grid" spacing="3u" data-testid="glossary-activity">
      <Box>
        <ViewToolbar variant="page">
          <SearchField
            size="compact"
            width="medium"
            value={search}
            onValueChange={setSearch}
            label={intl.formatMessage(historyMessages.searchLabel)}
            placeholder={intl.formatMessage(historyMessages.searchPlaceholder)}
          />
          <ViewToolbarControls>
            <ViewToolbarFilterMenu<ActivityFilterField>
              categories={categories}
              selectedValues={Object.fromEntries(
                activeFilters.map(({ field }) => [field, [selected[field]]]),
              )}
              onToggleValue={(field, value) =>
                setFilter(field, selected[field] === value ? null : value)
              }
              activeCount={activeFilters.length}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={exportLog.isPending || days.length === 0}
              onClick={() => exportLog.mutate()}
            >
              <DownloadSimpleIcon data-icon="inline-start" />
              <FormattedMessage {...messages.exportLog} />
            </Button>
          </ViewToolbarControls>
        </ViewToolbar>
        <ViewToolbarActiveFilters
          filters={activeFilters}
          onRemove={(field) => setFilter(field, null)}
          onClearAll={() => {
            setSearch("");
            setSelected(NO_FILTERS);
            setFrom(null);
          }}
          variant="page"
        />
        {failure.notice ? <Box paddingTop="1.5u">{failure.notice}</Box> : null}
      </Box>

      {(historyQuery.isPending || invalidCursor) && days.length === 0 ? (
        <Box display="grid" spacing="1.5u" aria-busy="true">
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} height={10} width="full" />
          ))}
        </Box>
      ) : historyQuery.isError && !invalidCursor ? (
        <LoadError
          title={
            <FormattedMessage
              {...(unavailable ? historyMessages.unavailableTitle : historyMessages.errorTitle)}
            />
          }
          description={
            <FormattedMessage
              {...(unavailable
                ? historyMessages.unavailableDescription
                : historyMessages.errorDescription)}
            />
          }
          onRetry={unavailable ? undefined : () => void historyQuery.refetch()}
        />
      ) : days.length === 0 ? (
        <Empty size="compact" frame="dashed">
          <EmptyHeader>
            <EmptyTitle>
              <FormattedMessage
                {...(hasFilters ? messages.noMatches : historyMessages.emptyTitle)}
              />
            </EmptyTitle>
            {hasFilters ? null : (
              <EmptyDescription>
                <FormattedMessage {...historyMessages.emptyDescription} />
              </EmptyDescription>
            )}
          </EmptyHeader>
        </Empty>
      ) : (
        <Box display="grid" spacing="3u">
          {cursorNotice ? (
            <Text size="small" tone="subtle" role="status">
              {cursorNotice}
            </Text>
          ) : null}
          {days.map((day) => (
            <Box tagName="section" key={day.key} display="grid" spacing="0.5u">
              <Title tagName="h2" typographyRole="group-title" tone="content">
                {glossaryDayLabel(day.occurredAt, intl)}
              </Title>
              <Rows spacing="0" dividers>
                {day.events.map((event) => (
                  <ActivityRow
                    key={event.id}
                    event={event}
                    glossaryHref={`/org/${organizationSlug}/glossaries/${glossaryId}`}
                  />
                ))}
              </Rows>
            </Box>
          ))}
          {historyQuery.hasNextPage ? (
            <Button
              type="button"
              variant="outline"
              selfAlign="center"
              disabled={historyQuery.isFetchingNextPage}
              onClick={() => void historyQuery.fetchNextPage()}
            >
              <FormattedMessage {...historyMessages.loadMore} />
            </Button>
          ) : null}
        </Box>
      )}
    </Box>
  );
}

function ActivityRow({
  event,
  glossaryHref,
}: {
  event: GlossaryHistoryEventRecord;
  glossaryHref: string;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const runId = glossaryImportRunId(event);
  const summary = describeGlossaryEvent(event, intl);
  const link = runId
    ? { href: `${glossaryHref}/imports/${encodeURIComponent(runId)}`, message: messages.report }
    : event.conceptId && event.conceptExists
      ? { href: `${glossaryHref}/concepts/${event.conceptId}`, message: messages.view }
      : null;

  return (
    <Box tagName="article" display="grid" spacing="1u" paddingY="1u" textSize="small">
      <Row spacing="1.5u" spacingY="0.5u" alignY="center" wrap="wrap" constrainChildren={false}>
        <Tooltip>
          <TooltipTrigger
            render={
              <time
                dateTime={event.occurredAt}
                className="w-16 shrink-0 text-xs text-muted-foreground tabular-nums"
              />
            }
          >
            {intl.formatTime(event.occurredAt)}
          </TooltipTrigger>
          <TooltipContent>
            {intl.formatDate(event.occurredAt, { dateStyle: "medium", timeStyle: "short" })}
          </TooltipContent>
        </Tooltip>
        <PersonAvatar
          name={event.actorDisplayName}
          userId={event.actorUserId}
          avatarUrl={event.actorAvatarUrl}
        />
        <p className="min-w-0 flex-1 basis-64 text-pretty wrap-anywhere">
          <Text tagName="span" weight="medium" size="inherit">
            {event.actorDisplayName}
          </Text>{" "}
          <Text tagName="span" tone="subtle" size="inherit">
            {summary}
          </Text>
        </p>
        <GlossaryCategoryBadge category={event.category} />
        <div className="flex shrink-0 items-center justify-end gap-1 sm:min-w-32">
          {event.changes.length > 0 ? (
            <Button
              type="button"
              variant="quiet"
              size="xs"
              aria-expanded={open}
              onClick={() => setOpen((value) => !value)}
            >
              <FormattedMessage {...(open ? messages.hideDetails : messages.showDetails)} />
            </Button>
          ) : null}
          {link ? (
            <Button render={<Link href={link.href} />} variant="quiet" size="xs">
              <FormattedMessage {...link.message} />
            </Button>
          ) : null}
        </div>
      </Row>
      {event.reason ? (
        <p className="text-sm text-muted-foreground sm:ps-28">
          <FormattedMessage {...messages.reason} values={{ reason: event.reason }} />
        </p>
      ) : null}
      {open ? (
        <div className="sm:ps-28">
          <GlossaryChangeList changes={event.changes} />
        </div>
      ) : null}
    </Box>
  );
}
