"use client";
/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { CalendarBlankIcon, KeyIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useIntl, type MessageDescriptor } from "react-intl";

import {
  ActivityIcon,
  CommentIcon,
  ImportIcon,
  JobsIcon,
  PadlockIcon,
  MembersIcon,
  QaIcon,
} from "@/components/ui/app-icons";
import { OptionLine, OptionSelect } from "@/components/ui/option-row";
import { StatusMark } from "@/components/ui/status-badge";
import { WriterIcon } from "@/components/ui/written-by";
import type { ActivityActorKind } from "./saved-version";

import { contentEditorActivityFiltersMessages as messages } from "./activity-filters.messages";

const ANY = "any";
const HOUR_MS = 60 * 60 * 1000;

const ACTOR_OPTIONS: { value: ActivityActorKind; label: MessageDescriptor; icon: ReactNode }[] = [
  { value: "user", label: messages.actorUser, icon: <WriterIcon writer="person" /> },
  { value: "agent", label: messages.actorAgent, icon: <WriterIcon writer="ai" /> },
  { value: "api_key", label: messages.actorApiKey, icon: <KeyIcon aria-hidden /> },
  { value: "system", label: messages.actorSystem, icon: <JobsIcon aria-hidden /> },
];

const EVENT_GROUPS = {
  translation: {
    label: messages.eventTranslation,
    icon: <PencilSimpleIcon aria-hidden />,
    types: ["string_segment_translation_updated"],
  },
  review: {
    label: messages.eventReview,
    icon: <StatusMark status="done" size="small" />,
    types: [
      "string_segment_approved",
      "string_segment_status_changed",
      "string_segment_source_approved",
      "string_segment_source_review_requested",
    ],
  },
  comment: {
    label: messages.eventComment,
    icon: <CommentIcon aria-hidden />,
    types: ["string_segment_commented", "string_segment_comments_deleted"],
  },
  qa: {
    label: messages.eventQa,
    icon: <QaIcon aria-hidden />,
    types: [
      "string_segment_qa_finding_ignored",
      "string_segment_qa_finding_reopened",
      "string_segment_qa_error_marked",
      "string_segment_qa_error_removed",
      "string_segment_qa_finding_reclassified",
    ],
  },
  lockHide: {
    label: messages.eventLockHide,
    icon: <PadlockIcon aria-hidden />,
    types: [
      "string_segment_locked",
      "string_segment_unlocked",
      "string_segment_hidden",
      "string_segment_unhidden",
    ],
  },
  file: {
    label: messages.eventFile,
    icon: <ImportIcon aria-hidden />,
    types: ["file_uploaded", "file_translations_imported"],
  },
} as const;
type EventGroup = keyof typeof EVENT_GROUPS;

const DATE_OPTIONS = {
  day: { label: messages.lastDay, hours: 24 },
  week: { label: messages.lastWeek, hours: 24 * 7 },
  month: { label: messages.lastMonth, hours: 24 * 30 },
} as const;
type DateRange = keyof typeof DATE_OPTIONS;

export type ActivityFilters = {
  actorKind?: ActivityActorKind;
  eventGroup?: EventGroup;
  dateRange?: DateRange;
  /** Start of `dateRange`, fixed when it was chosen so the query stays stable. */
  since?: string;
};

/** The activity-log query fields for the chosen filters. */
export function activityFilterQuery(filters: ActivityFilters) {
  return {
    actorKind: filters.actorKind,
    eventTypes: filters.eventGroup ? EVENT_GROUPS[filters.eventGroup].types.join(",") : undefined,
    since: filters.since,
  };
}

/** Whether some activity can be missing from the list because of the filters. */
export function hasActivityFilters(filters: ActivityFilters) {
  return Boolean(filters.actorKind || filters.eventGroup || filters.dateRange);
}

/** One line above a list of activity: who did it, what changed and when. */
export function ActivityFilterBar({
  filters,
  onChange,
  showFileEvents = false,
}: {
  filters: ActivityFilters;
  onChange: (filters: ActivityFilters) => void;
  showFileEvents?: boolean;
}) {
  const intl = useIntl();
  const eventGroups = (Object.keys(EVENT_GROUPS) as EventGroup[]).filter(
    (group) => showFileEvents || group !== "file",
  );
  return (
    <OptionLine>
      <OptionSelect<ActivityActorKind | typeof ANY>
        label={intl.formatMessage(messages.actorLabel)}
        value={filters.actorKind ?? ANY}
        options={[
          {
            value: ANY,
            label: intl.formatMessage(messages.anyActor),
            icon: <MembersIcon aria-hidden />,
          },
          ...ACTOR_OPTIONS.map((option) => ({
            value: option.value,
            label: intl.formatMessage(option.label),
            icon: option.icon,
          })),
        ]}
        onValueChange={(value) =>
          onChange({ ...filters, actorKind: value === ANY ? undefined : value })
        }
      />
      <OptionSelect<EventGroup | typeof ANY>
        label={intl.formatMessage(messages.eventLabel)}
        value={filters.eventGroup ?? ANY}
        options={[
          {
            value: ANY,
            label: intl.formatMessage(messages.anyEvent),
            icon: <ActivityIcon aria-hidden />,
          },
          ...eventGroups.map((group) => ({
            value: group,
            label: intl.formatMessage(EVENT_GROUPS[group].label),
            icon: EVENT_GROUPS[group].icon,
          })),
        ]}
        onValueChange={(value) =>
          onChange({ ...filters, eventGroup: value === ANY ? undefined : value })
        }
      />
      <OptionSelect<DateRange | typeof ANY>
        label={intl.formatMessage(messages.dateLabel)}
        value={filters.dateRange ?? ANY}
        options={[
          {
            value: ANY,
            label: intl.formatMessage(messages.anyTime),
            icon: <CalendarBlankIcon aria-hidden />,
          },
          ...(Object.keys(DATE_OPTIONS) as DateRange[]).map((range) => ({
            value: range,
            label: intl.formatMessage(DATE_OPTIONS[range].label),
            icon: <CalendarBlankIcon aria-hidden />,
          })),
        ]}
        onValueChange={(value) => {
          const dateRange = value === ANY ? undefined : value;
          onChange({
            ...filters,
            dateRange,
            since: dateRange
              ? new Date(Date.now() - DATE_OPTIONS[dateRange].hours * HOUR_MS).toISOString()
              : undefined,
          });
        }}
      />
    </OptionLine>
  );
}
