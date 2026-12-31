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

import type { ReactElement, ReactNode } from "react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { ChangedText } from "@/components/ui/changed-text";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { Timeline, TimelineEntry, type TimelineAction } from "@/components/ui/timeline";
import { Text, TypographyP } from "@/components/ui/typography";
import {
  ViewToolbarActiveFilters,
  ViewToolbarFilterMenu,
  type ViewToolbarActiveFilter,
} from "@/components/ui/view-toolbar";
import { personFilterOption } from "@/components/ui/view-toolbar-person-option";
import { NothingFound } from "@/components/ui/nothing-found";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { displayTimeZone } from "@/lib/time-zone/calendar-day";
import { distributionsMessages } from "@/packages/releases/browsing-distributions/distributions.messages";
import { ReleasesFirstUse } from "@/packages/releases/browsing-distributions/releases-states";
import {
  DateRangeFilter,
  formatDateRange,
} from "@/packages/releases/comparing-releases/date-range-filter";
import type { ReleasePersonInfo } from "@/packages/releases/comparing-releases/release-comparisons";
import { releaseHistoryMessages } from "@/packages/releases/comparing-releases/release-history.messages";
import { personName } from "@/packages/releases/comparing-releases/release-person";

import {
  EMPTY_ACTIVITY_FILTERS,
  type DistributionField,
  type ReleaseActivityEntry,
  type ReleaseActivityFilters,
} from "./release-activity";
import { releasesActivityMessages as messages } from "./releases-activity.messages";

type DistributionEntry = Extract<ReleaseActivityEntry, { category: "distributions" }>;

const CATEGORY_MESSAGES = {
  publishing: messages.categoryPublishing,
  distributions: messages.categoryDistributions,
  experiments: messages.categoryExperiments,
} as const satisfies Record<ReleaseActivityEntry["category"], MessageDescriptor>;

const DISTRIBUTION_EVENTS = {
  created: { message: messages.distributionCreated, action: "add" },
  updated: { message: messages.distributionUpdated, action: "edit" },
  moved: { message: messages.distributionMoved, action: "edit" },
  rotated: { message: messages.distributionRotated, action: "edit" },
  revoked: { message: messages.distributionRevoked, action: "remove" },
} as const satisfies Record<
  DistributionEntry["kind"],
  { message: MessageDescriptor; action: TimelineAction }
>;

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

const EXPERIMENT_STATUSES: Partial<
  Record<string, { message: MessageDescriptor; action: TimelineAction }>
> = {
  active: { message: messages.experimentTurnedOn, action: "done" },
  archived: { message: messages.experimentPutAway, action: "hide" },
  draft: { message: messages.experimentBackToDraft, action: "send_back" },
};

const LINK_MESSAGES = {
  publishing: messages.viewRelease,
  distributions: messages.viewDistribution,
  experiments: messages.viewExperiment,
} as const satisfies Record<ReleaseActivityEntry["category"], MessageDescriptor>;

type FilterField = "category" | "distributionId" | "actorId" | "dates";

/** What happened to this project's releases, newest first, with links to each thing. */
export function ReleaseActivity({
  entries,
  people,
  distributions,
  showsExperiments,
  filters,
  isRefreshing,
  older,
  entryLink,
  onFiltersChange,
  views,
  instead,
  now,
}: {
  entries: readonly ReleaseActivityEntry[];
  /** Everyone in the activity, for the filter. */
  people: readonly ReleasePersonInfo[];
  /** Only for the filter's choices. */
  distributions: readonly { id: string; name: string }[] | undefined;
  /** False when this member can't read experiment activity, so no filter offers it. */
  showsExperiments: boolean;
  filters: ReleaseActivityFilters;
  /** Whether entries for new filters are on their way, while these still show. */
  isRefreshing: boolean;
  /** Entries from before these. Null at the end. */
  older: { isLoading: boolean; hasFailed: boolean; onLoad: () => void } | null;
  /** An empty link to what an entry is about, which the feed fills. */
  entryLink: (entry: ReleaseActivityEntry) => ReactElement;
  onFiltersChange: (filters: ReleaseActivityFilters) => void;
  /** The views of the Releases page, which start the line above the activity. */
  views?: ReactNode;
  /** Takes the place of the activity while there is none, such as while it loads. */
  instead?: ReactNode;
  /** Fixes today, for stories and tests. */
  now?: number;
}) {
  const intl = useIntl();
  const categories = (Object.keys(CATEGORY_MESSAGES) as ReleaseActivityEntry["category"][]).filter(
    (category) => category !== "experiments" || showsExperiments,
  );

  const updateFilters = (next: Partial<ReleaseActivityFilters>) =>
    onFiltersChange({ ...filters, ...next });

  const dateLabel = formatDateRange(intl, filters.dates);
  const distributionLabel = intl.formatMessage(messages.distributionFilter);
  const personLabel = intl.formatMessage(messages.personFilter);
  const personOptions = people.map((person) =>
    personFilterOption({ userId: person.id, name: personName(intl, person) }),
  );
  const activeFilters: ViewToolbarActiveFilter<FilterField>[] = [
    ...(filters.category !== "all"
      ? [
          {
            id: "category",
            field: "category" as const,
            fieldLabel: intl.formatMessage(messages.categoryLabel),
            valueLabel: intl.formatMessage(CATEGORY_MESSAGES[filters.category]),
          },
        ]
      : []),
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
  const isFiltered = activeFilters.length > 0;

  const isShown = !instead && (entries.length > 0 || isFiltered);

  return (
    <Rows spacing="2u">
      <ListToolbar
        views={views}
        controls={
          isShown ? (
            <>
              <DateRangeFilter
                value={filters.dates}
                onChange={(dates) => updateFilters({ dates })}
              />
              <ViewToolbarFilterMenu<"category" | "distributionId" | "actorId">
                categories={[
                  {
                    id: "category",
                    label: intl.formatMessage(messages.categoryLabel),
                    options: categories.map((category) => ({
                      value: category,
                      label: intl.formatMessage(CATEGORY_MESSAGES[category]),
                    })),
                  },
                  {
                    id: "distributionId",
                    label: distributionLabel,
                    options: (distributions ?? []).map((item) => ({
                      value: item.id,
                      label: item.name,
                    })),
                  },
                  { id: "actorId", label: personLabel, options: personOptions },
                ]}
                selectedValues={{
                  ...(filters.category !== "all" ? { category: [filters.category] } : {}),
                  ...(filters.distributionId ? { distributionId: [filters.distributionId] } : {}),
                  ...(filters.actorId ? { actorId: [filters.actorId] } : {}),
                }}
                onToggleValue={(field, value) =>
                  updateFilters({
                    [field]: filters[field] === value ? EMPTY_ACTIVITY_FILTERS[field] : value,
                  })
                }
                activeCount={
                  (filters.category !== "all" ? 1 : 0) +
                  (filters.distributionId ? 1 : 0) +
                  (filters.actorId ? 1 : 0)
                }
                ariaLabel={intl.formatMessage(releaseHistoryMessages.filterLabel)}
              />
            </>
          ) : null
        }
      >
        <ViewToolbarActiveFilters
          variant="page"
          filters={activeFilters}
          onRemove={(field) => updateFilters({ [field]: EMPTY_ACTIVITY_FILTERS[field] })}
          onClearAll={() => updateFilters(EMPTY_ACTIVITY_FILTERS)}
        />
      </ListToolbar>

      {instead ??
        (!isShown ? (
          <ReleasesFirstUse
            title={<FormattedMessage {...messages.activityEmptyTitle} />}
            description={<FormattedMessage {...messages.activityEmptyDescription} />}
          />
        ) : entries.length === 0 ? (
          <NothingFound
            things="activity"
            isFiltered
            onClearFilters={() => onFiltersChange(EMPTY_ACTIVITY_FILTERS)}
          />
        ) : (
          <Box display="flex" flexDirection="column" spacing="2u" pending={isRefreshing}>
            <TypographyP size="small" tone="subtle">
              <FormattedMessage
                {...messages.timeZone}
                values={{ timeZone: displayTimeZone(intl) }}
              />
            </TypographyP>
            <Timeline
              items={entries}
              keyOf={(entry) => `${entry.category}:${entry.id}`}
              timeOf={(entry) => entry.at}
              now={now}
            >
              {(entry) => <ActivityRow entry={entry} link={entryLink(entry)} />}
            </Timeline>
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
        ))}
    </Rows>
  );
}

type ActivityView = {
  action: TimelineAction;
  message: MessageDescriptor;
  /** What it happened to. */
  name: string;
  sequence?: number;
  details?: string | null;
  change?: ReactNode;
};

function describeEntry(intl: IntlShape, entry: ReleaseActivityEntry): ActivityView {
  switch (entry.category) {
    case "publishing": {
      const { release, distribution } = entry;
      const { changes } = release;
      const published = release.status === "success";
      return {
        action: published ? "release" : "fail",
        message: published ? messages.releasePublished : messages.releaseFailed,
        name: distribution.name,
        sequence: release.sequence,
        details:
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
    case "distributions":
      return {
        ...DISTRIBUTION_EVENTS[entry.kind],
        name: entry.distribution.name,
        details: changedFields(intl, entry.details),
        change: entry.kind === "moved" ? <DestinationChange details={entry.details} /> : null,
      };
    case "experiments": {
      const part = EXPERIMENT_PART_MESSAGES[entry.part ?? ""];
      const status =
        entry.eventType === "hyperlab_experiment_status_changed"
          ? EXPERIMENT_STATUSES[entry.status ?? ""]
          : undefined;
      const view =
        entry.eventType === "hyperlab_experiment_created"
          ? { message: messages.experimentAdded, action: "add" as const }
          : (status ?? { message: messages.experimentChanged, action: "edit" as const });
      return {
        ...view,
        name: entry.experiment.name,
        details: part ? intl.formatMessage(part) : null,
      };
    }
    default:
      return assertNever(entry);
  }
}

function changedFields(intl: IntlShape, { changedFields: fields }: DistributionEntry["details"]) {
  if (!fields || fields.length === 0) return null;
  return intl.formatMessage(messages.activityChangedFields, {
    fields: intl.formatList(fields.map((field) => intl.formatMessage(FIELD_MESSAGES[field]))),
  });
}

/** Where a distribution was and where it is now. Only a move has destinations. */
function DestinationChange({ details }: { details: DistributionEntry["details"] }) {
  const intl = useIntl();
  if (details.fromDestination === undefined || details.toDestination === undefined) return null;
  // Null is the hosted CDN.
  const name = (destination: string | null) =>
    destination ?? intl.formatMessage(distributionsMessages.hostedCdn);
  return (
    <ChangedText before={name(details.fromDestination)} after={name(details.toDestination)} whole />
  );
}

function ActivityRow({ entry, link }: { entry: ReleaseActivityEntry; link: ReactElement }) {
  const intl = useIntl();
  const { action, message, name, sequence, details, change } = describeEntry(intl, entry);
  return (
    <TimelineEntry
      actor={{ kind: "user", name: personName(intl, entry.actor), userId: entry.actor?.id }}
      action={action}
      at={entry.at}
      title={(actor) => (
        <FormattedMessage
          {...message}
          values={{
            actor,
            sequence,
            name: (
              <Text tagName="span" weight="medium" size="inherit">
                {name}
              </Text>
            ),
          }}
        />
      )}
      details={details}
      actions={
        <Button render={link} variant="outline" size="xs">
          <FormattedMessage {...LINK_MESSAGES[entry.category]} />
        </Button>
      }
    >
      {change}
    </TimelineEntry>
  );
}
