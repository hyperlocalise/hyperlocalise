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
import { useMemo, useState, type ReactElement, type ReactNode } from "react";
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text, Title } from "@/components/ui/typography";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";
import { personFilterOption } from "@/components/ui/view-toolbar-person-option";
import { displayTimeZone } from "@/lib/time-zone/calendar-day";

import {
  GlossaryCategoryBadge,
  GlossaryChangeList,
} from "./describing-changes/glossary-change-visuals";
import { glossaryActivityFeedMessages as feedMessages } from "./glossary-activity-feed.messages";
import {
  describeGlossaryEvent,
  glossaryDayLabel,
  glossaryImportRunId,
  groupGlossaryEventsByDay,
  type GlossaryHistoryEvent,
} from "./glossary-changes";
import { glossaryActivityMessages as messages } from "./glossary-changes.messages";
import type { ActivityFilterField, GlossaryActivityFilters } from "./use-glossary-activity-filters";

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

const DATE_FILTERS: { value: string; message: MessageDescriptor }[] = [
  { value: "24h", message: messages.date24h },
  { value: "7d", message: messages.date7d },
  { value: "30d", message: messages.date30d },
  { value: "90d", message: messages.date90d },
];

/** Empty links, which the feed fills. */
export type GlossaryActivityLinks = {
  importReport: (runId: string) => ReactElement;
  concept: (conceptId: string) => ReactElement;
};

/** Every change to a glossary, newest first, by day, with filters and a CSV export. */
export function GlossaryActivityFeed({
  filters,
  actors,
  actorsLoading,
  events,
  status,
  restarted,
  onRetry,
  hasMore,
  loadingMore,
  onLoadMore,
  exporting,
  exportFailure,
  onExport,
  links,
}: {
  /** From `useGlossaryActivityFilters`. */
  filters: GlossaryActivityFilters;
  /** Everyone who changed something, to filter by. */
  actors: readonly { userId: string; displayName: string; avatarUrl?: string | null }[];
  actorsLoading: boolean;
  events: readonly GlossaryHistoryEvent[];
  /** `unavailable` when people may not read the history, or the glossary has none here. */
  status: "loading" | "ready" | "failed" | "unavailable";
  /** The next page was no longer valid, so the feed starts from the first one again. */
  restarted: boolean;
  onRetry: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  exporting: boolean;
  /** Says that the export failed, under the toolbar. */
  exportFailure?: ReactNode;
  onExport: () => void;
  links: GlossaryActivityLinks;
}) {
  const intl = useIntl();
  const timeZone = displayTimeZone(intl);
  const days = useMemo(() => groupGlossaryEventsByDay(events, timeZone), [events, timeZone]);
  const unavailable = status === "unavailable";

  const categories: ViewToolbarFilterCategory<ActivityFilterField>[] = [
    {
      id: "actor",
      label: intl.formatMessage(messages.filterPerson),
      loading: actorsLoading,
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
    const value = filters.selected[id];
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
            value={filters.search}
            onValueChange={filters.setSearch}
            label={intl.formatMessage(feedMessages.searchLabel)}
            placeholder={intl.formatMessage(feedMessages.searchPlaceholder)}
          />
          <ViewToolbarControls>
            <ViewToolbarFilterMenu<ActivityFilterField>
              categories={categories}
              selectedValues={Object.fromEntries(
                activeFilters.map(({ field }) => [field, [filters.selected[field]]]),
              )}
              onToggleValue={(field, value) =>
                filters.setFilter(field, filters.selected[field] === value ? null : value)
              }
              activeCount={activeFilters.length}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={exporting || days.length === 0}
              onClick={onExport}
            >
              <DownloadSimpleIcon data-icon="inline-start" />
              <FormattedMessage {...messages.exportLog} />
            </Button>
          </ViewToolbarControls>
        </ViewToolbar>
        <ViewToolbarActiveFilters
          filters={activeFilters}
          onRemove={(field) => filters.setFilter(field, null)}
          onClearAll={filters.clear}
          variant="page"
        />
        {exportFailure ? <Box paddingTop="1.5u">{exportFailure}</Box> : null}
      </Box>

      {status === "loading" && days.length === 0 ? (
        <Box display="grid" spacing="1.5u" aria-busy="true">
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} height={10} width="full" />
          ))}
        </Box>
      ) : status === "failed" || status === "unavailable" ? (
        <LoadError
          title={
            <FormattedMessage
              {...(unavailable ? feedMessages.unavailableTitle : feedMessages.errorTitle)}
            />
          }
          description={
            <FormattedMessage
              {...(unavailable
                ? feedMessages.unavailableDescription
                : feedMessages.errorDescription)}
            />
          }
          onRetry={unavailable ? undefined : onRetry}
        />
      ) : days.length === 0 ? (
        <Empty size="compact" frame="dashed">
          <EmptyHeader>
            <EmptyTitle>
              <FormattedMessage
                {...(filters.hasFilters ? messages.noMatches : feedMessages.emptyTitle)}
              />
            </EmptyTitle>
            {filters.hasFilters ? null : (
              <EmptyDescription>
                <FormattedMessage {...feedMessages.emptyDescription} />
              </EmptyDescription>
            )}
          </EmptyHeader>
        </Empty>
      ) : (
        <Box display="grid" spacing="3u">
          {restarted ? (
            <Text size="small" tone="subtle" role="status">
              <FormattedMessage {...feedMessages.invalidCursor} />
            </Text>
          ) : null}
          {days.map((day) => (
            <Box tagName="section" key={day.key} display="grid" spacing="0.5u">
              <Title tagName="h2" typographyRole="group-title" tone="content">
                {glossaryDayLabel(day.occurredAt, intl)}
              </Title>
              <Rows spacing="0" dividers>
                {day.events.map((event) => (
                  <ActivityRow key={event.id} event={event} links={links} />
                ))}
              </Rows>
            </Box>
          ))}
          {hasMore ? (
            <Button
              type="button"
              variant="outline"
              selfAlign="center"
              disabled={loadingMore}
              onClick={onLoadMore}
            >
              <FormattedMessage {...feedMessages.loadMore} />
            </Button>
          ) : null}
        </Box>
      )}
    </Box>
  );
}

function ActivityRow({
  event,
  links,
}: {
  event: GlossaryHistoryEvent;
  links: GlossaryActivityLinks;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const runId = glossaryImportRunId(event);
  const summary = describeGlossaryEvent(event, intl);
  const link = runId
    ? { element: links.importReport(runId), message: messages.report }
    : event.conceptId && event.conceptExists
      ? { element: links.concept(event.conceptId), message: messages.view }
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
            <Button render={link.element} variant="quiet" size="xs">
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
