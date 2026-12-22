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
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowsLeftRightIcon,
  BroadcastIcon,
  CaretRightIcon,
  ClockCounterClockwiseIcon,
  FlaskIcon,
  GearSixIcon,
  KeyIcon,
  PlusIcon,
  ProhibitIcon,
  WarningIcon,
  type Icon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { buildHyperlabPath, buildProjectPath } from "@/components/app-shell/navigation-config";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
  type ViewToolbarActiveFilter,
} from "@/components/ui/view-toolbar";
import type { OtaDistributionEventKind, OtaDistributionField } from "@/lib/database/schema/ota";
import type { OtaActivityEntry } from "@/lib/ota/release-history";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { cn } from "@/lib/primitives/cn";
import { calendarDay, displayTimeZone } from "@/lib/time-zone/calendar-day";

import { DateRangeFilter, formatDateRange } from "./date-range-filter";
import {
  isReleasesAccessDenied,
  useOtaDistributionsQuery,
  type DistributionsScope,
} from "./distributions-api";
import { releaseDistributionsTabMessages as tabMessages } from "./release-distributions-tab.messages";
import { useReleaseActivityQuery, type ReleaseActivityFilters } from "./release-history-api";
import { releaseHistoryMessages as messages } from "./release-history.messages";
import { personName, ReleasePerson } from "./release-person";
import { releasesOverviewMessages as overviewMessages } from "./releases-overview.messages";
import {
  ACTIVITY_DISTRIBUTION_SEARCH_PARAM,
  distributionLocationSearch,
  EMPTY_DATE_RANGE,
  groupByDay,
} from "./releases-overview-model";
import {
  ReleasesAccessDenied,
  ReleasesEmpty,
  ReleasesLoadError,
  ReleasesLoadingRows,
  ReleasesNoMatches,
} from "./releases-states";

const EMPTY_FILTERS: ReleaseActivityFilters = {
  category: "all",
  distributionId: null,
  actorId: null,
  dates: EMPTY_DATE_RANGE,
};

const CATEGORY_MESSAGES = {
  all: messages.categoryAll,
  publishing: messages.categoryPublishing,
  distributions: messages.categoryDistributions,
  experiments: messages.categoryExperiments,
} as const satisfies Record<ReleaseActivityFilters["category"], MessageDescriptor>;

const DISTRIBUTION_EVENTS = {
  created: { message: overviewMessages.activityCreated, icon: PlusIcon },
  updated: { message: messages.activityUpdated, icon: GearSixIcon },
  moved: { message: overviewMessages.activityMoved, icon: ArrowsLeftRightIcon },
  rotated: { message: overviewMessages.activityRotated, icon: KeyIcon },
  revoked: { message: overviewMessages.activityRevoked, icon: ProhibitIcon },
} as const satisfies Record<OtaDistributionEventKind, { message: MessageDescriptor; icon: Icon }>;

const FIELD_MESSAGES = {
  name: messages.fieldName,
  format: messages.fieldFormat,
  files: messages.fieldFiles,
  locales: messages.fieldLocales,
  destination: messages.fieldDestination,
  availability: messages.fieldAvailability,
  displayNames: messages.fieldDisplayNames,
  languageMapping: messages.fieldLanguageMapping,
} as const satisfies Record<OtaDistributionField, MessageDescriptor>;

const EXPERIMENT_PART_MESSAGES: Partial<Record<string, MessageDescriptor>> = {
  packs: messages.partPacks,
  variants: messages.partVariants,
  traffic: messages.partTraffic,
  flags: messages.partFlags,
};

const EXPERIMENT_STATUS_MESSAGES: Partial<Record<string, MessageDescriptor>> = {
  active: messages.experimentActivated,
  archived: messages.experimentArchived,
  draft: messages.experimentDrafted,
};

type FilterField = "distributionId" | "actorId" | "dates";

/** What happened to this project's releases, newest first, with links to each thing. */
export function ReleasesActivityTab({ organizationSlug, projectId }: DistributionsScope) {
  const intl = useIntl();
  const searchParams = useSearchParams();
  const [filters, setFilters] = useState<ReleaseActivityFilters>(() => ({
    ...EMPTY_FILTERS,
    distributionId: searchParams.get(ACTIVITY_DISTRIBUTION_SEARCH_PARAM) || null,
  }));
  const scope = { organizationSlug, projectId };
  const query = useReleaseActivityQuery(scope, filters);
  // Only for the filter's choices: the feed works without them.
  const distributions = useOtaDistributionsQuery(organizationSlug, projectId).data?.distributions;
  const timeZone = displayTimeZone(intl);

  if (query.isPending) {
    return <ReleasesLoadingRows />;
  }
  // A failed older page keeps the entries already on screen.
  if (query.isError && !query.isFetchNextPageError) {
    return isReleasesAccessDenied(query.error) ? (
      <ReleasesAccessDenied />
    ) : (
      <ReleasesLoadError onRetry={() => void query.refetch()} />
    );
  }

  const pages = query.data?.pages ?? [];
  const entries = pages.flatMap((page) => page.activity);
  const people = pages[0]?.people ?? [];
  const categories = (
    Object.keys(CATEGORY_MESSAGES) as ReleaseActivityFilters["category"][]
  ).filter((category) => category !== "experiments" || pages[0]?.experimentsIncluded);

  const updateFilters = (next: Partial<ReleaseActivityFilters>) =>
    setFilters((current) => ({ ...current, ...next }));

  const dateLabel = formatDateRange(intl, filters.dates);
  const distributionLabel = intl.formatMessage(messages.distributionFilter);
  const personLabel = intl.formatMessage(messages.personFilter);
  const activeFilters: ViewToolbarActiveFilter<FilterField>[] = [
    ...(filters.distributionId
      ? [
          {
            id: "distributionId",
            field: "distributionId" as const,
            fieldLabel: distributionLabel,
            valueLabel:
              distributions?.find((item) => item.id === filters.distributionId)?.name ??
              intl.formatMessage(messages.unknownDistribution),
          },
        ]
      : []),
    ...(filters.actorId
      ? [
          {
            id: "actorId",
            field: "actorId" as const,
            fieldLabel: personLabel,
            valueLabel: personName(
              intl,
              people.find((person) => person.id === filters.actorId) ?? null,
            ),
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
  const isFiltered = filters.category !== "all" || activeFilters.length > 0;

  if (entries.length === 0 && !isFiltered) {
    return (
      <ReleasesEmpty
        icon={ClockCounterClockwiseIcon}
        title={<FormattedMessage {...overviewMessages.activityEmptyTitle} />}
        description={<FormattedMessage {...overviewMessages.activityEmptyDescription} />}
      />
    );
  }

  return (
    <Rows spacing="2u">
      <div>
        <ViewToolbar className="bg-transparent px-0">
          <ToggleGroup<ReleaseActivityFilters["category"]>
            size="sm"
            value={[filters.category]}
            aria-label={intl.formatMessage(messages.categoryLabel)}
            className="flex-wrap"
            onValueChange={([category]) => {
              if (category) {
                updateFilters({ category });
              }
            }}
          >
            {categories.map((category) => (
              <ToggleGroupItem<ReleaseActivityFilters["category"]> key={category} value={category}>
                <FormattedMessage {...CATEGORY_MESSAGES[category]} />
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <ViewToolbarControls>
            <DateRangeFilter value={filters.dates} onChange={(dates) => updateFilters({ dates })} />
            <ViewToolbarFilterMenu<"distributionId" | "actorId">
              categories={[
                {
                  id: "distributionId",
                  label: distributionLabel,
                  options: (distributions ?? []).map((item) => ({
                    value: item.id,
                    label: item.name,
                  })),
                },
                {
                  id: "actorId",
                  label: personLabel,
                  options: people.map((person) => ({
                    value: person.id,
                    label: personName(intl, person),
                  })),
                },
              ]}
              selectedValues={{
                ...(filters.distributionId ? { distributionId: [filters.distributionId] } : {}),
                ...(filters.actorId ? { actorId: [filters.actorId] } : {}),
              }}
              onToggleValue={(field, value) =>
                updateFilters({ [field]: filters[field] === value ? null : value })
              }
              activeCount={(filters.distributionId ? 1 : 0) + (filters.actorId ? 1 : 0)}
              ariaLabel={intl.formatMessage(messages.filterLabel)}
            />
          </ViewToolbarControls>
        </ViewToolbar>
        <ViewToolbarActiveFilters
          className="px-0"
          filters={activeFilters}
          onRemove={(field) => updateFilters({ [field]: EMPTY_FILTERS[field] })}
          onClearAll={() => updateFilters({ ...EMPTY_FILTERS, category: filters.category })}
        />
      </div>

      {entries.length === 0 ? (
        <ReleasesNoMatches onClear={() => setFilters(EMPTY_FILTERS)} />
      ) : (
        <div
          className={cn("flex flex-col gap-4", query.isPlaceholderData && "opacity-60")}
          aria-busy={query.isPlaceholderData}
        >
          {groupByDay(entries, timeZone).map((group, index) => (
            <Box tagName="section" key={group.day} display="grid" spacing="1u">
              <Row
                spacing="1u"
                alignX="spaceBetween"
                alignY="baseline"
                wrap="wrap"
                constrainChildren={false}
                width="auto"
              >
                <Title tagName="h3" size="xxsmall" weight="medium">
                  <DayHeading day={group.day} timeZone={timeZone} />
                </Title>
                {index === 0 ? (
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage {...messages.timeZone} values={{ timeZone }} />
                  </TypographyP>
                ) : null}
              </Row>
              <ol className="divide-y divide-border rounded-xl ring-1 ring-border">
                {group.entries.map((entry) => (
                  <ActivityRow
                    key={`${entry.category}:${entry.id}`}
                    entry={entry}
                    scope={scope}
                    timeZone={timeZone}
                  />
                ))}
              </ol>
            </Box>
          ))}
          {query.isFetchNextPageError ? (
            <TypographyP size="small" tone="subtle" role="alert">
              <FormattedMessage {...messages.loadOlderFailed} />
            </TypographyP>
          ) : null}
          {query.hasNextPage ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="self-center"
              disabled={query.isFetchingNextPage || query.isPlaceholderData}
              onClick={() => void query.fetchNextPage()}
            >
              {query.isFetchingNextPage ? <Spinner aria-hidden data-icon="inline-start" /> : null}
              <FormattedMessage {...messages.loadOlder} />
            </Button>
          ) : (
            <TypographyP size="small" tone="subtle" className="self-center">
              <FormattedMessage {...messages.endOfActivity} />
            </TypographyP>
          )}
        </div>
      )}
    </Rows>
  );
}

function DayHeading({ day, timeZone }: { day: string; timeZone: string }) {
  const intl = useIntl();
  const now = new Date();
  const today = calendarDay(now, timeZone);
  // Calendar arithmetic in UTC, so a day with a clock change is still one day.
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  const date = intl.formatDate(`${day}T00:00:00Z`, {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
  if (day === today) {
    return <FormattedMessage {...messages.today} values={{ date }} />;
  }
  return day === yesterday ? <FormattedMessage {...messages.yesterday} values={{ date }} /> : date;
}

type ActivityView = { icon: Icon; title: ReactNode; detail: string | null; href: string };

function describeEntry(
  intl: IntlShape,
  entry: OtaActivityEntry,
  scope: DistributionsScope,
): ActivityView {
  const strong = (name: string) => (
    <Text tagName="span" weight="medium" size="inherit">
      {name}
    </Text>
  );
  const releasesPath = buildProjectPath(scope.organizationSlug, scope.projectId, "releases");
  switch (entry.category) {
    case "publishing": {
      const { release, distribution } = entry;
      const { changes } = release;
      const published = release.status === "success";
      return {
        icon: published ? BroadcastIcon : WarningIcon,
        title: (
          <FormattedMessage
            {...(published ? messages.activityReleased : messages.activityReleaseFailed)}
            values={{ sequence: release.sequence, name: strong(distribution.name) }}
          />
        ),
        detail:
          published && changes
            ? [
                intl.formatMessage(messages.translationCount, {
                  count: changes.added + changes.updated + changes.removed,
                }),
                intl.formatMessage(messages.localeCount, { count: changes.localesChanged }),
              ].join(" · ")
            : null,
        href: `${releasesPath}${distributionLocationSearch({
          distributionId: distribution.id,
          view: "history",
          releaseId: release.id,
        })}`,
      };
    }
    case "distributions": {
      const { message, icon } = DISTRIBUTION_EVENTS[entry.kind];
      return {
        icon,
        title: <FormattedMessage {...message} values={{ name: strong(entry.distribution.name) }} />,
        detail: distributionEventDetail(intl, entry.details),
        href: `${releasesPath}${distributionLocationSearch({
          distributionId: entry.distribution.id,
          view: "overview",
          releaseId: null,
        })}`,
      };
    }
    case "experiments": {
      const message =
        entry.eventType === "hyperlab_experiment_created"
          ? messages.experimentCreated
          : ((entry.eventType === "hyperlab_experiment_status_changed"
              ? EXPERIMENT_STATUS_MESSAGES[entry.status ?? ""]
              : undefined) ?? messages.experimentUpdated);
      const part = EXPERIMENT_PART_MESSAGES[entry.part ?? ""];
      return {
        icon: FlaskIcon,
        title: <FormattedMessage {...message} values={{ name: strong(entry.experiment.name) }} />,
        detail: part ? intl.formatMessage(part) : null,
        href: buildHyperlabPath(scope.organizationSlug, `experiments/${entry.experiment.id}`),
      };
    }
    default:
      return assertNever(entry);
  }
}

function distributionEventDetail(
  intl: IntlShape,
  details: Extract<OtaActivityEntry, { category: "distributions" }>["details"],
): string | null {
  if (details.changedFields && details.changedFields.length > 0) {
    return intl.formatMessage(messages.activityChangedFields, {
      fields: intl.formatList(
        details.changedFields.map((field) => intl.formatMessage(FIELD_MESSAGES[field])),
      ),
    });
  }
  // Null is the hosted CDN. Only a move has destinations.
  const destination = (name: string | null) => name ?? intl.formatMessage(tabMessages.hostedCdn);
  if (details.fromDestination === undefined || details.toDestination === undefined) {
    return null;
  }
  return intl.formatMessage(messages.activityMovedFromTo, {
    from: destination(details.fromDestination),
    to: destination(details.toDestination),
  });
}

function ActivityRow({
  entry,
  scope,
  timeZone,
}: {
  entry: OtaActivityEntry;
  scope: DistributionsScope;
  timeZone: string;
}) {
  const intl = useIntl();
  const { icon: IconComponent, title, detail, href } = describeEntry(intl, entry, scope);
  return (
    <li>
      <Link
        href={href}
        className="flex items-center gap-3 px-4 py-3 text-sm outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <IconComponent aria-hidden className="size-4" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-x-4 gap-y-1 sm:flex-row sm:items-center">
          <span className="grid min-w-0 flex-1">
            <Text tagName="span" breakBehavior="word" size="inherit">
              {title}
            </Text>
            {detail ? (
              <Text tagName="span" size="xsmall" tone="subtle">
                {detail}
              </Text>
            ) : null}
          </span>
          <Text tagName="span" size="xsmall">
            <ReleasePerson person={entry.actor} />
          </Text>
          <time dateTime={entry.at} className="text-xs text-muted-foreground tabular-nums">
            {intl.formatTime(entry.at, { timeStyle: "short", timeZone })}
          </time>
        </span>
        <CaretRightIcon aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
      </Link>
    </li>
  );
}
