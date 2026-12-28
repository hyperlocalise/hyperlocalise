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
import { CaretDownIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { Text, Title } from "@/components/ui/typography";
import type { ImplementedActivityEventType } from "@/lib/activity-log/activity-log-contract";

import { ActivityLogEventTypeFilter } from "./activity-log-event-type-filter";
import { ActivityLogList, type ActivityLogItem, type ActivityLogLinks } from "./activity-log-list";
import { activityLogsPageContentMessages as messages } from "./activity-logs.messages";

/** One load of the log, with everyone who did something in it. */
export type ActivityLogPage = {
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
  onFiltersChange: (filters: ActivityLogFilters) => void;
  onRetry: () => void;
  onLoadMore: () => void;
}) {
  const intl = useIntl();
  const { eventTypes, actor, range } = filters;
  const [actorLabels, setActorLabels] = useState<Record<string, string>>({});
  const [view, setView] = useState<"list" | "compact">("list");
  const [now] = useState(() => Date.now());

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

  return (
    <>
      <Rows
        tagName="section"
        spacing="2u"
        aria-label={intl.formatMessage(messages.activityListLabel)}
      >
        <Row
          spacing="1.5u"
          alignX="spaceBetween"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
        >
          <Row spacing="1u" alignY="center" width="auto">
            <Title tagName="h2" typographyRole="group-title" tone="content">
              <FormattedMessage {...messages.activityHeading} />
            </Title>
            {activityLogs.length > 0 ? (
              <Box
                tagName="span"
                borderRadius="full"
                background="muted"
                paddingX="1u"
                paddingY="0.25u"
                textSize="xsmall"
                textTone="subtle"
              >
                {intl.formatMessage(messages.loadedEvents, { count: activityLogs.length })}
              </Box>
            ) : null}
          </Row>
          <Box
            role="group"
            aria-label={intl.formatMessage(messages.viewSettings)}
            display="flex"
            alignY="center"
            spacing="0.5u"
            borderRadius="full"
            background="muted"
            padding="0.5u"
          >
            <Button
              type="button"
              variant="pill"
              size="xs"
              aria-pressed={view === "list"}
              onClick={() => setView("list")}
            >
              <FormattedMessage {...messages.listView} />
            </Button>
            <Button
              type="button"
              variant="pill"
              size="xs"
              aria-pressed={view === "compact"}
              onClick={() => setView("compact")}
            >
              <FormattedMessage {...messages.compactView} />
            </Button>
          </Box>
        </Row>

        <Box
          display="flex"
          flexWrap="wrap"
          alignY="center"
          spacing="1u"
          border="bottom"
          paddingBottom="2u"
        >
          <ActivityLogEventTypeFilter
            value={eventTypes}
            onChange={(eventTypes) => onFiltersChange({ ...filters, eventTypes })}
          />
          <label className="inline-flex h-9 items-center gap-2 rounded-full border border-input bg-background px-3 text-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-inset focus-within:ring-ring/50">
            <Text tagName="span" tone="subtle" size="inherit">
              <FormattedMessage {...messages.actorLabel} />
            </Text>
            <select
              id="activity-actor"
              aria-label={intl.formatMessage(messages.actorLabel)}
              value={actor}
              onChange={(event) => onFiltersChange({ ...filters, actor: event.target.value })}
              className="max-w-44 appearance-none bg-transparent pe-1 font-medium text-foreground outline-none"
            >
              <option value="">{intl.formatMessage(messages.allActors)}</option>
              <option value="system">{intl.formatMessage(messages.systemActor)}</option>
              <option value="agent">{intl.formatMessage(messages.agentActor)}</option>
              <option value="api_key">{intl.formatMessage(messages.apiKeyActor)}</option>
              {actorOptions.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <CaretDownIcon
              size={14}
              className="shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          </label>
          <label className="inline-flex h-9 items-center gap-2 rounded-full border border-input bg-background px-3 text-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-inset focus-within:ring-ring/50">
            <Text tagName="span" tone="subtle" size="inherit">
              <FormattedMessage {...messages.rangeLabel} />
            </Text>
            <select
              id="activity-range"
              aria-label={intl.formatMessage(messages.rangeLabel)}
              value={range}
              onChange={(event) =>
                onFiltersChange({ ...filters, range: event.target.value as typeof range })
              }
              className="appearance-none bg-transparent pe-1 font-medium text-foreground outline-none"
            >
              <option value="24h">{intl.formatMessage(messages.range24h)}</option>
              <option value="7d">{intl.formatMessage(messages.range7d)}</option>
              <option value="30d">{intl.formatMessage(messages.range30d)}</option>
              <option value="all">{intl.formatMessage(messages.rangeAll)}</option>
            </select>
            <CaretDownIcon
              size={14}
              className="shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          </label>
          {eventTypes.length || actor || range !== "all" ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={() => onFiltersChange(ALL_ACTIVITY)}
            >
              <FormattedMessage {...messages.clearFilters} />
            </Button>
          ) : null}
        </Box>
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
        ) : activityLogs.length === 0 ? (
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
      </Rows>

      {hasMore ? (
        <Rows spacing="1u" alignX="center">
          {loadMoreFailed ? (
            <Text size="small" tone="critical" role="alert">
              <FormattedMessage {...messages.loadErrorTitle} />
            </Text>
          ) : null}
          <Button type="button" variant="outline" onClick={onLoadMore} disabled={isLoadingMore}>
            <FormattedMessage {...messages.loadMore} />
          </Button>
        </Rows>
      ) : null}
    </>
  );
}
