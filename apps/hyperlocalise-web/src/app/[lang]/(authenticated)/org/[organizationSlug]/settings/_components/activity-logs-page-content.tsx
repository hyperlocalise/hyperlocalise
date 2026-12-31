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
import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { PlanHistoryLimit } from "@/components/billing/plan-button";
import { workspaceActivityLogLinks } from "@/components/activity-log/workspace-activity-log-links";
import { Rows } from "@/components/ui/layout/rows";
import { PageHeader } from "@/components/ui/page-header";
import { activityHiddenAfterDays } from "@/lib/activity-log/activity-history-limit";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { SettingsPageBody } from "@/packages/workspace/browsing-settings/settings-layout";
import {
  ActivityLog,
  ALL_ACTIVITY,
  type ActivityLogFilters,
  type ActivityLogPage,
} from "@/packages/workspace/following-activity/activity-log";
import { activityLogsPageContentMessages as messages } from "@/packages/workspace/following-activity/activity-logs.messages";

import { ActivityLogExportButton } from "./activity-log-export-button";

const activityLogsQueryKey = (
  organizationSlug: string,
  { eventTypes, actor, range }: ActivityLogFilters,
) => ["activity-logs", organizationSlug, eventTypes, actor, range] as const;

export function ActivityLogsPageContent({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const [filters, setFilters] = useState(ALL_ACTIVITY);

  const activityQuery = useInfiniteQuery({
    queryKey: activityLogsQueryKey(organizationSlug, filters),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      try {
        return (await goSvcClient.activityLog.list(organizationSlug, {
          actor: filters.actor || undefined,
          cursor: pageParam,
          eventTypes: filters.eventTypes.length ? filters.eventTypes : undefined,
          limit: 50,
          range: filters.range,
        })) as ActivityLogPage & { nextCursor: string | null };
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadErrorFallback)));
      }
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const pages = activityQuery.data?.pages;
  const historyDays = pages?.[0]?.historyDays ?? null;
  const hiddenAfter = activityHiddenAfterDays(pages);

  return (
    <SettingsPageBody width="wide" data-testid="page-activity-logs">
      <Rows spacing="4u">
        <PageHeader
          titleVisibility="visible"
          title={<FormattedMessage {...messages.pageTitle} />}
          description={
            historyDays === null ? (
              <FormattedMessage {...messages.pageDescription} />
            ) : (
              <FormattedMessage
                {...messages.pageDescriptionWithDays}
                values={{ days: historyDays }}
              />
            )
          }
          actions={
            <ActivityLogExportButton
              organizationSlug={organizationSlug}
              historyDays={historyDays}
            />
          }
        />
        <ActivityLog
          pages={pages ?? []}
          filters={filters}
          links={workspaceActivityLogLinks(organizationSlug)}
          isLoading={activityQuery.isLoading}
          loadFailed={activityQuery.isError && !activityQuery.data}
          hasMore={activityQuery.hasNextPage}
          isLoadingMore={activityQuery.isFetchingNextPage}
          loadMoreFailed={activityQuery.isFetchNextPageError}
          olderNotice={
            hiddenAfter === null ? undefined : (
              <PlanHistoryLimit organizationSlug={organizationSlug} days={hiddenAfter} />
            )
          }
          onFiltersChange={setFilters}
          onRetry={() => void activityQuery.refetch()}
          onLoadMore={() => void activityQuery.fetchNextPage()}
        />
      </Rows>
    </SettingsPageBody>
  );
}
