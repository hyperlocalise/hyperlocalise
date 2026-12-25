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
import {
  ArrowsLeftRightIcon,
  CaretRightIcon,
  FlaskIcon,
  GearIcon,
  KeyIcon,
  PlusIcon,
  ProhibitIcon,
  WarningIcon,
  type Icon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { ReleasesIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { IconTile } from "@/components/ui/icon-tile";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
  type ViewToolbarActiveFilter,
} from "@/components/ui/view-toolbar";
import { personFilterOption } from "@/components/ui/view-toolbar-person-option";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { calendarDay } from "@/lib/time-zone/calendar-day";
import { distributionsMessages } from "@/packages/releases/browsing-distributions/distributions.messages";
import {
  ReleasesFirstUse,
  ReleasesNoMatches,
} from "@/packages/releases/browsing-distributions/releases-states";
import {
  DateRangeFilter,
  formatDateRange,
} from "@/packages/releases/comparing-releases/date-range-filter";
import type { ReleasePersonInfo } from "@/packages/releases/comparing-releases/release-comparisons";
import { releaseHistoryMessages } from "@/packages/releases/comparing-releases/release-history.messages";
import { ReleasePerson, personName } from "@/packages/releases/comparing-releases/release-person";

import { groupByDay } from "./group-by-day";
import {
  EMPTY_ACTIVITY_FILTERS,
  type DistributionField,
  type ReleaseActivityEntry,
  type ReleaseActivityFilters,
} from "./release-activity";
import { releasesActivityMessages as messages } from "./releases-activity.messages";

type DistributionEntry = Extract<ReleaseActivityEntry, { category: "distributions" }>;

const CATEGORY_MESSAGES = {
  all: messages.categoryAll,
  publishing: messages.categoryPublishing,
  distributions: messages.categoryDistributions,
  experiments: messages.categoryExperiments,
} as const satisfies Record<ReleaseActivityFilters["category"], MessageDescriptor>;

const DISTRIBUTION_EVENTS = {
  created: { message: messages.activityCreated, icon: PlusIcon },
  updated: { message: messages.activityUpdated, icon: GearIcon },
  moved: { message: messages.activityMoved, icon: ArrowsLeftRightIcon },
  rotated: { message: messages.activityRotated, icon: KeyIcon },
  revoked: { message: messages.activityRevoked, icon: ProhibitIcon },
} as const satisfies Record<DistributionEntry["kind"], { message: MessageDescriptor; icon: Icon }>;

const FIELD_MESSAGES = {
  name: messages.fieldName,
  format: messages.fieldFormat,
  files: messages.fieldFiles,
  locales: messages.fieldLocales,
  destination: messages.fieldDestination,
  availability: messages.fieldAvailability,
  displayNames: messages.fieldDisplayNames,
  languageMapping: messages.fieldLanguageMapping,
} as const satisfies Record<DistributionField, MessageDescriptor>;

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

/** What a link to an entry needs, for the app to add where it goes. */
export type ActivityLink = {
  entry: ReleaseActivityEntry;
  className: string;
  children: ReactNode;
};

type FilterField = "distributionId" | "actorId" | "dates";

/** What happened to this project's releases, newest first, with links to each thing. */
export function ReleaseActivity({
  entries,
  people,
  distributions,
  showsExperiments,
  filters,
  timeZone,
  isRefreshing,
  older,
  renderEntryLink,
  onFiltersChange,
}: {
  entries: readonly ReleaseActivityEntry[];
  /** Everyone in the activity, for the filter. */
  people: readonly ReleasePersonInfo[];
  /** Only for the filter's choices. */
  distributions: readonly { id: string; name: string }[] | undefined;
  /** False when this member can't read experiment activity, so no filter offers it. */
  showsExperiments: boolean;
  filters: ReleaseActivityFilters;
  timeZone: string;
  /** Whether entries for new filters are on their way, while these still show. */
  isRefreshing: boolean;
  /** Entries from before these. Null at the end. */
  older: { isLoading: boolean; hasFailed: boolean; onLoad: () => void } | null;
  /** Opens what an entry is about. */
  renderEntryLink: (link: ActivityLink) => ReactNode;
  onFiltersChange: (filters: ReleaseActivityFilters) => void;
}) {
  const intl = useIntl();
  const categories = (
    Object.keys(CATEGORY_MESSAGES) as ReleaseActivityFilters["category"][]
  ).filter((category) => category !== "experiments" || showsExperiments);

  const updateFilters = (next: Partial<ReleaseActivityFilters>) =>
    onFiltersChange({ ...filters, ...next });

  const dateLabel = formatDateRange(intl, filters.dates);
  const distributionLabel = intl.formatMessage(messages.distributionFilter);
  const personLabel = intl.formatMessage(messages.personFilter);
  const personOptions = people.map((person) =>
    personFilterOption({ userId: person.id, name: personName(intl, person) }),
  );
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
            valueIcon: personOptions.find(({ value }) => value === filters.actorId)?.icon,
          },
        ]
      : []),
    ...(dateLabel
      ? [
          {
            id: "dates",
            field: "dates" as const,
            fieldLabel: intl.formatMessage(releaseHistoryMessages.dateFilter),
            valueLabel: dateLabel,
          },
        ]
      : []),
  ];
  const isFiltered = filters.category !== "all" || activeFilters.length > 0;

  if (entries.length === 0 && !isFiltered) {
    return (
      <ReleasesFirstUse
        title={<FormattedMessage {...messages.activityEmptyTitle} />}
        description={<FormattedMessage {...messages.activityEmptyDescription} />}
      />
    );
  }

  return (
    <Rows spacing="2u">
      <Box>
        <ViewToolbar variant="page">
          <ToggleGroup<ReleaseActivityFilters["category"]>
            size="sm"
            value={[filters.category]}
            aria-label={intl.formatMessage(messages.categoryLabel)}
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
                  options: personOptions,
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
              ariaLabel={intl.formatMessage(releaseHistoryMessages.filterLabel)}
            />
          </ViewToolbarControls>
        </ViewToolbar>
        <ViewToolbarActiveFilters
          variant="page"
          filters={activeFilters}
          onRemove={(field) => updateFilters({ [field]: EMPTY_ACTIVITY_FILTERS[field] })}
          onClearAll={() =>
            updateFilters({ ...EMPTY_ACTIVITY_FILTERS, category: filters.category })
          }
        />
      </Box>

      {entries.length === 0 ? (
        <ReleasesNoMatches onClear={() => onFiltersChange(EMPTY_ACTIVITY_FILTERS)} />
      ) : (
        <Box display="flex" flexDirection="column" spacing="2u" pending={isRefreshing}>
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
                <Title tagName="h2" typographyRole="group-title">
                  <DayHeading day={group.day} timeZone={timeZone} />
                </Title>
                {index === 0 ? (
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage {...messages.timeZone} values={{ timeZone }} />
                  </TypographyP>
                ) : null}
              </Row>
              <Box border="standard" borderRadius="panel" overflow="hidden">
                <Rows tagName="ol" role="list" spacing="0" dividers>
                  {group.entries.map((entry) => (
                    <ActivityRow
                      key={`${entry.category}:${entry.id}`}
                      entry={entry}
                      renderEntryLink={renderEntryLink}
                      timeZone={timeZone}
                    />
                  ))}
                </Rows>
              </Box>
            </Box>
          ))}
          {older?.hasFailed ? (
            <TypographyP size="small" tone="subtle" role="alert">
              <FormattedMessage {...messages.loadOlderFailed} />
            </TypographyP>
          ) : null}
          {older ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              selfAlign="center"
              pending={older.isLoading}
              disabled={isRefreshing}
              onClick={older.onLoad}
            >
              <FormattedMessage {...messages.loadOlder} />
            </Button>
          ) : (
            <TypographyP alignment="center" size="small" tone="subtle">
              <FormattedMessage {...messages.endOfActivity} />
            </TypographyP>
          )}
        </Box>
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

type ActivityView = { icon: Icon; title: ReactNode; detail: string | null };

function describeEntry(intl: IntlShape, entry: ReleaseActivityEntry): ActivityView {
  const strong = (name: string) => (
    <Text tagName="span" weight="medium" size="inherit">
      {name}
    </Text>
  );
  switch (entry.category) {
    case "publishing": {
      const { release, distribution } = entry;
      const { changes } = release;
      const published = release.status === "success";
      return {
        icon: published ? ReleasesIcon : WarningIcon,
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
                intl.formatMessage(releaseHistoryMessages.localeCount, {
                  count: changes.localesChanged,
                }),
              ].join(" · ")
            : null,
      };
    }
    case "distributions": {
      const { message, icon } = DISTRIBUTION_EVENTS[entry.kind];
      return {
        icon,
        title: <FormattedMessage {...message} values={{ name: strong(entry.distribution.name) }} />,
        detail: distributionEventDetail(intl, entry.details),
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
      };
    }
    default:
      return assertNever(entry);
  }
}

function distributionEventDetail(
  intl: IntlShape,
  details: Extract<ReleaseActivityEntry, { category: "distributions" }>["details"],
): string | null {
  if (details.changedFields && details.changedFields.length > 0) {
    return intl.formatMessage(messages.activityChangedFields, {
      fields: intl.formatList(
        details.changedFields.map((field) => intl.formatMessage(FIELD_MESSAGES[field])),
      ),
    });
  }
  // Null is the hosted CDN. Only a move has destinations.
  const destination = (name: string | null) =>
    name ?? intl.formatMessage(distributionsMessages.hostedCdn);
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
  renderEntryLink,
  timeZone,
}: {
  entry: ReleaseActivityEntry;
  renderEntryLink: (link: ActivityLink) => ReactNode;
  timeZone: string;
}) {
  const intl = useIntl();
  const { icon: IconComponent, title, detail } = describeEntry(intl, entry);
  return (
    <Box tagName="li">
      {renderEntryLink({
        entry,
        className:
          "flex items-center gap-3 px-4 py-3 text-sm outline-none hover:bg-accent-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        children: (
          <>
            <IconTile shape="circle">
              <IconComponent aria-hidden className="size-4" />
            </IconTile>
            <Row tagName="span" spacing="2u" spacingY="0.5u" alignY="center" collapseBelow="small">
              <Box tagName="span" display="grid" minWidth="0" flexSize="grow">
                <Text tagName="span" breakBehavior="word" size="inherit">
                  {title}
                </Text>
                {detail ? (
                  <Text tagName="span" size="xsmall" tone="subtle">
                    {detail}
                  </Text>
                ) : null}
              </Box>
              <Text tagName="span" size="xsmall">
                <ReleasePerson person={entry.actor} />
              </Text>
              <time dateTime={entry.at} className="text-xs text-muted-foreground tabular-nums">
                {intl.formatTime(entry.at, { timeStyle: "short", timeZone })}
              </time>
            </Row>
            <CaretRightIcon aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
          </>
        ),
      })}
    </Box>
  );
}
