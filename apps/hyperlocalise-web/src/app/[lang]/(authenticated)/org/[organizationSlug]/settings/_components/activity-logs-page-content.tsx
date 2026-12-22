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
import { useInfiniteQuery } from "@tanstack/react-query";
import { CaretDownIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { type ImplementedActivityEventType } from "@/lib/activity-log/activity-log-contract";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";

import { ActivityLogEventTypeFilter } from "./activity-log-event-type-filter";
import { ActivityLogList, type ActivityLogItem } from "./activity-log-list";
import { activityLogsPageContentMessages as messages } from "./activity-logs-page-content.messages";
import { SettingsPageBody } from "./settings-page-chrome";

type ActivityLogActorOption = {
  credentialId?: string | null;
  displayName: string;
  keyPrefix?: string | null;
  kind?: string;
  userId: string | null;
};

type ActivityLogResponse = {
  activityLogs: ActivityLogItem[];
  actors: ActivityLogActorOption[];
  nextCursor: string | null;
};

const activityLogsQueryKey = (
  organizationSlug: string,
  eventTypes: ImplementedActivityEventType[],
  actor: string,
  range: string,
) => ["activity-logs", organizationSlug, eventTypes, actor, range] as const;

export function ActivityLogsPageContent({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const [eventTypes, setEventTypes] = useState<ImplementedActivityEventType[]>([]);
  const [actor, setActor] = useState("");
  const [actorLabels, setActorLabels] = useState<Record<string, string>>({});
  const [range, setRange] = useState<"24h" | "7d" | "30d" | "all">("all");
  const [view, setView] = useState<"list" | "compact">("list");
  const [now] = useState(() => Date.now());

  const activityQuery = useInfiniteQuery({
    queryKey: activityLogsQueryKey(organizationSlug, eventTypes, actor, range),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      try {
        return (await goSvcClient.activityLog.list(organizationSlug, {
          actor: actor || undefined,
          cursor: pageParam,
          eventTypes: eventTypes.length ? eventTypes : undefined,
          limit: 50,
          range,
        })) as ActivityLogResponse;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadErrorFallback)));
      }
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const activityLogs = useMemo(
    () => activityQuery.data?.pages.flatMap((page) => page.activityLogs) ?? [],
    [activityQuery.data?.pages],
  );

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
    for (const page of activityQuery.data?.pages ?? []) {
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
  }, [activityQuery.data?.pages, actor, actorLabels, intl]);

  const clearFilters = () => {
    setEventTypes([]);
    setActor("");
    setRange("all");
  };

  return (
    <SettingsPageBody width="wide" data-testid="page-activity-logs">
      <Rows spacing="4u">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            <FormattedMessage {...messages.pageTitle} />
          </h1>
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.pageDescription} />
          </Text>
        </div>

        <section className="space-y-4" aria-label={intl.formatMessage(messages.activityListLabel)}>
          <Row
            spacing="1.5u"
            alignX="spaceBetween"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
          >
            <Row spacing="1u" alignY="center" width="auto">
              <Title tagName="h2" size="xxsmall" tone="content">
                <FormattedMessage {...messages.activityHeading} />
              </Title>
              {activityLogs.length > 0 ? (
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                  {intl.formatMessage(messages.loadedEvents, { count: activityLogs.length })}
                </span>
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
            <ActivityLogEventTypeFilter value={eventTypes} onChange={setEventTypes} />
            <label className="inline-flex h-9 items-center gap-2 rounded-full border border-input bg-background px-3 text-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
              <Text tagName="span" tone="subtle" size="inherit">
                <FormattedMessage {...messages.actorLabel} />
              </Text>
              <select
                id="activity-actor"
                aria-label={intl.formatMessage(messages.actorLabel)}
                value={actor}
                onChange={(event) => setActor(event.target.value)}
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
                size={12}
                className="shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </label>
            <label className="inline-flex h-9 items-center gap-2 rounded-full border border-input bg-background px-3 text-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
              <Text tagName="span" tone="subtle" size="inherit">
                <FormattedMessage {...messages.rangeLabel} />
              </Text>
              <select
                id="activity-range"
                aria-label={intl.formatMessage(messages.rangeLabel)}
                value={range}
                onChange={(event) => setRange(event.target.value as typeof range)}
                className="appearance-none bg-transparent pe-1 font-medium text-foreground outline-none"
              >
                <option value="24h">{intl.formatMessage(messages.range24h)}</option>
                <option value="7d">{intl.formatMessage(messages.range7d)}</option>
                <option value="30d">{intl.formatMessage(messages.range30d)}</option>
                <option value="all">{intl.formatMessage(messages.rangeAll)}</option>
              </select>
              <CaretDownIcon
                size={12}
                className="shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </label>
            {eventTypes.length || actor || range !== "all" ? (
              <Button type="button" variant="link" size="sm" onClick={clearFilters}>
                <FormattedMessage {...messages.clearFilters} />
              </Button>
            ) : null}
          </Box>
          {activityQuery.isLoading ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.loading} />
            </Text>
          ) : activityQuery.isError && !activityQuery.data ? (
            <Rows spacing="1u">
              <Text size="small" weight="medium" tone="critical">
                <FormattedMessage {...messages.loadErrorTitle} />
              </Text>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => activityQuery.refetch()}
              >
                <FormattedMessage {...messages.retry} />
              </Button>
            </Rows>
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
              onActorFilter={setActor}
              organizationSlug={organizationSlug}
              density={view}
            />
          )}
        </section>

        {activityQuery.hasNextPage ? (
          <Rows spacing="1u" alignX="center">
            {activityQuery.isFetchNextPageError ? (
              <Text size="small" tone="critical" role="alert">
                <FormattedMessage {...messages.loadErrorTitle} />
              </Text>
            ) : null}
            <Button
              type="button"
              variant="outline"
              onClick={() => activityQuery.fetchNextPage()}
              disabled={activityQuery.isFetchingNextPage}
            >
              <FormattedMessage {...messages.loadMore} />
            </Button>
          </Rows>
        ) : null}
      </Rows>
    </SettingsPageBody>
  );
}
