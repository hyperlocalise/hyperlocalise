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
import { activeFiltersOf } from "@/components/ui/view-toolbar-filter-values";
import {
  ViewToolbarActiveFilters,
  ViewToolbarDisplayMenu,
  ViewToolbarFilterMenu,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { ListEnd } from "@/components/ui/list-end";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CalendarBlankIcon, ListIcon, RowsIcon, UserIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { Text } from "@/components/ui/typography";
import type { ImplementedActivityEventType } from "@/lib/activity-log/activity-log-contract";

import { ActivityLogEventTypeFilter } from "./activity-log-event-type-filter";
import { ActivityLogList, type ActivityLogItem, type ActivityLogLinks } from "./activity-log-list";
import { activityLogsPageContentMessages as messages } from "./activity-logs.messages";

/** One load of the log, with everyone who did something in it. */
export type ActivityLogPage = {
  /** How many days back the plan shows. Null when it shows everything. */
  historyDays?: number | null;
  /** There are older entries that the plan doesn't show. */
  olderHidden?: boolean;
  activityLogs: ActivityLogItem[];
  actors: {
    credentialId?: string | null;
    displayName: string;
    keyPrefix?: string | null;
    userId: string | null;
  }[];
};

export type ActivityLogFilters = {
  eventTypes: ImplementedActivityEventType[];
  /** Someone, an API key, a kind of actor such as "system", or empty for everyone. */
  actor: string;
  range: "24h" | "7d" | "30d" | "all";
};

export const ALL_ACTIVITY: ActivityLogFilters = { eventTypes: [], actor: "", range: "all" };

type ActivityFilterField = "actor" | "range";
type ActivityLayout = "list" | "compact";

/** What happened in a workspace, newest first, with filters. */
export function ActivityLog({
  pages,
  filters,
  links,
  isLoading,
  loadFailed,
  hasMore,
  isLoadingMore,
  loadMoreFailed,
  olderNotice,
  onFiltersChange,
  onRetry,
  onLoadMore,
}: {
  pages: readonly ActivityLogPage[];
  filters: ActivityLogFilters;
  links: ActivityLogLinks;
  isLoading: boolean;
  /** Nothing could be loaded. */
  loadFailed: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  loadMoreFailed: boolean;
  /** Why older entries don't show, such as a `PlanHistoryNotice`. Left out when all of them do. */
  olderNotice?: ReactNode;
  onFiltersChange: (filters: ActivityLogFilters) => void;
  onRetry: () => void;
  onLoadMore: () => void;
}) {
  const intl = useIntl();
  const { eventTypes, actor, range } = filters;
  const [actorLabels, setActorLabels] = useState<Record<string, string>>({});
  const [view, setView] = useState<ActivityLayout>("list");
  const [now] = useState(() => Date.now());
  const historyDays = pages[0]?.historyDays ?? null;

  const activityLogs = useMemo(() => pages.flatMap((page) => page.activityLogs), [pages]);

  useEffect(() => {
    if (!activityLogs.length) return;

    setActorLabels((current) => {
      let changed = false;
      const next = { ...current };
      for (const item of activityLogs) {
        if (item.actor.userId && item.actor.displayName) {
          const value = `user:${item.actor.userId}`;
          if (next[value] !== item.actor.displayName) {
            next[value] = item.actor.displayName;
            changed = true;
          }
        }
        if (item.actor.credentialId) {
          const value = `api_key:${item.actor.credentialId}`;
          const label = item.actor.credentialName
            ? item.actor.keyPrefix
              ? `${item.actor.credentialName} (${item.actor.keyPrefix})`
              : item.actor.credentialName
            : item.actor.keyPrefix || item.actor.displayName;
          if (next[value] !== label) {
            next[value] = label;
            changed = true;
          }
        }
      }
      return changed ? next : current;
    });
  }, [activityLogs]);

  const actorOptions = useMemo(() => {
    const options = new Map(Object.entries(actorLabels));
    for (const page of pages) {
      for (const item of page.actors) {
        if (item.userId) {
          options.set(`user:${item.userId}`, item.displayName);
        }
        if (item.credentialId) {
          const label = item.keyPrefix
            ? `${item.displayName} (${item.keyPrefix})`
            : item.displayName;
          options.set(`api_key:${item.credentialId}`, label);
        }
      }
    }
    if (actor.startsWith("user:") && !options.has(actor)) {
      options.set(actor, intl.formatMessage(messages.selectedActor));
    }
    if (actor.startsWith("api_key:") && !options.has(actor)) {
      options.set(actor, intl.formatMessage(messages.selectedApiKey));
    }
    return [...options.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [pages, actor, actorLabels, intl]);

  const categories: ViewToolbarFilterCategory<ActivityFilterField>[] = [
    {
      id: "actor",
      label: intl.formatMessage(messages.actorLabel),
      icon: <UserIcon aria-hidden />,
      choice: "one",
      options: [
        { value: "system", label: intl.formatMessage(messages.systemActor) },
        { value: "agent", label: intl.formatMessage(messages.agentActor) },
        { value: "api_key", label: intl.formatMessage(messages.apiKeyActor) },
        ...actorOptions.map(([value, label]) => ({ value, label })),
      ],
    },
    {
      id: "range",
      label: intl.formatMessage(messages.rangeLabel),
      icon: <CalendarBlankIcon aria-hidden />,
      choice: "one",
      options: [
        { value: "24h", label: intl.formatMessage(messages.range24h) },
        { value: "7d", label: intl.formatMessage(messages.range7d) },
        // More days than the plan shows would be the same list.
        ...(historyDays !== null && historyDays < 30
          ? []
          : [{ value: "30d", label: intl.formatMessage(messages.range30d) }]),
      ],
    },
  ];
  const selected = { actor: actor ? [actor] : [], range: range === "all" ? [] : [range] };
  const activeFilters = activeFiltersOf(categories, selected);
  const toggle = (field: ActivityFilterField, value: string) =>
    onFiltersChange(withFilter(filters, field, selected[field][0] === value ? null : value));

  return (
    <Rows
      tagName="section"
      spacing="2u"
      aria-label={intl.formatMessage(messages.activityListLabel)}
    >
      <ListToolbar
        views={
          <ActivityLogEventTypeFilter
            value={eventTypes}
            onChange={(eventTypes) => onFiltersChange({ ...filters, eventTypes })}
          />
        }
        controls={
          <>
            <ViewToolbarFilterMenu<ActivityFilterField>
              categories={categories}
              selectedValues={selected}
              onToggleValue={toggle}
              activeCount={activeFilters.length}
            />
            <ViewToolbarDisplayMenu<ActivityLayout>
              layouts={[
                { id: "list", label: intl.formatMessage(messages.listView), icon: <RowsIcon /> },
                {
                  id: "compact",
                  label: intl.formatMessage(messages.compactView),
                  icon: <ListIcon />,
                },
              ]}
              layout={view}
              onLayoutChange={setView}
            />
          </>
        }
      >
        <ViewToolbarActiveFilters<ActivityFilterField>
          filters={activeFilters}
          categories={categories}
          selectedValues={selected}
          onToggleValue={toggle}
          onRemove={(field) => onFiltersChange(withFilter(filters, field, null))}
          onClearAll={() => onFiltersChange({ ...ALL_ACTIVITY, eventTypes })}
          variant="page"
        />
      </ListToolbar>
      {isLoading ? (
        <LoadingRows
          label={<FormattedMessage {...messages.loading} />}
          rows={8}
          density="two-lines"
          icon
          value
          flush
        />
      ) : loadFailed ? (
        <LoadError title={<FormattedMessage {...messages.loadErrorTitle} />} onRetry={onRetry} />
      ) : activityLogs.length === 0 && olderNotice ? null : activityLogs.length === 0 ? (
        <Rows spacing="1u">
          <Text size="small" weight="medium" tone="content">
            <FormattedMessage {...messages.emptyTitle} />
          </Text>
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.emptyDescription} />
          </Text>
        </Rows>
      ) : (
        <ActivityLogList
          activityLogs={activityLogs}
          now={now}
          onActorFilter={(actor) => onFiltersChange({ ...filters, actor })}
          links={links}
          density={view}
        />
      )}

      {loadMoreFailed ? (
        <Text size="small" tone="critical" role="alert">
          <FormattedMessage {...messages.loadErrorTitle} />
        </Text>
      ) : null}
      {isLoading || loadFailed ? null : olderNotice}
      {isLoading || loadFailed || (olderNotice && activityLogs.length === 0) ? null : (
        <ListEnd
          things="activity"
          shown={activityLogs.length}
          onShowMore={hasMore ? onLoadMore : undefined}
          isLoadingMore={isLoadingMore}
        />
      )}
    </Rows>
  );
}

function withFilter(
  filters: ActivityLogFilters,
  field: ActivityFilterField,
  value: string | null,
): ActivityLogFilters {
  return field === "actor"
    ? { ...filters, actor: value ?? "" }
    : { ...filters, range: (value ?? "all") as ActivityLogFilters["range"] };
}
