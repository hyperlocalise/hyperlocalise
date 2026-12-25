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
import { useInfiniteQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { experimentStatusMessages } from "@/packages/hyperlab/running-experiments/status-badge.messages";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { TypographyP } from "@/components/ui/typography";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import type { ActivityLogItem } from "@/lib/go-svc/go-svc-client.types";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { hyperlabQueryKeys } from "./hyperlab-api";
import { hyperlabMessages as sharedMessages } from "./hyperlab.messages";
import { hyperlabExperimentMessages as messages } from "./hyperlab-experiment.messages";
import { HyperlabLoadError, HyperlabLoadingRows } from "./hyperlab-ui";

const PAGE_SIZE = 25;

const PART_MESSAGES: Record<string, MessageDescriptor> = {
  variants: messages.activityVariants,
  flags: messages.activityFlags,
  packs: messages.activityContent,
};

const STATUS_MESSAGES: Record<string, MessageDescriptor> = {
  draft: experimentStatusMessages.statusDraft,
  active: sharedMessages.statusActive,
  archived: experimentStatusMessages.statusArchived,
};

function entryMessage(item: ActivityLogItem): MessageDescriptor {
  switch (item.eventType) {
    case "hyperlab_experiment_created":
      return messages.activityCreated;
    case "hyperlab_experiment_status_changed":
      return messages.activityStatus;
    default:
      return PART_MESSAGES[String(item.payload.part)] ?? messages.activityUpdated;
  }
}

export function HyperlabExperimentActivity({
  organizationSlug,
  experimentId,
}: {
  organizationSlug: string;
  experimentId: string;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const activityQuery = useInfiniteQuery({
    queryKey: hyperlabQueryKeys.activity(organizationSlug, experimentId),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      client.activityLog.list(organizationSlug, {
        targetKind: "hyperlab_experiment",
        targetId: experimentId,
        range: "all",
        limit: PAGE_SIZE,
        cursor: pageParam,
      }),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: (count, error) =>
      !(error instanceof GoSvcClientError && error.status === 403) && count < 2,
  });

  if (activityQuery.isPending) {
    return <HyperlabLoadingRows />;
  }
  if (activityQuery.isError && !activityQuery.data) {
    const { error } = activityQuery;
    return error instanceof GoSvcClientError && error.status === 403 ? (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.activityForbidden} />
      </TypographyP>
    ) : (
      <HyperlabLoadError error={error} onRetry={() => void activityQuery.refetch()} />
    );
  }

  const items = activityQuery.data.pages.flatMap((page) => page.activityLogs);
  if (items.length === 0) {
    return (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.activityEmpty} />
      </TypographyP>
    );
  }
  return (
    <Rows spacing="1.5u">
      <Box border="standard" borderRadius="panel">
        <Rows tagName="ol" role="list" spacing="0" dividers>
          {items.map((item) => {
            const status = STATUS_MESSAGES[String(item.payload.status)];
            return (
              <Box
                tagName="li"
                key={item.id}
                display="flex"
                flexWrap="wrap"
                alignY="baseline"
                alignX="spaceBetween"
                spacing="1u"
                paddingX="2u"
                paddingY="1.5u"
              >
                <TypographyP size="small" breakBehavior="word" minWidth="0">
                  <FormattedMessage
                    {...entryMessage(item)}
                    values={{
                      actor:
                        typeof item.actor.displayName === "string"
                          ? item.actor.displayName
                          : intl.formatMessage(messages.someone),
                      status: status ? intl.formatMessage(status) : "",
                    }}
                  />
                </TypographyP>
                <time dateTime={item.createdAt} className="text-xs text-muted-foreground">
                  {intl.formatDate(item.createdAt, { dateStyle: "medium", timeStyle: "short" })}
                </time>
              </Box>
            );
          })}
        </Rows>
      </Box>
      {activityQuery.hasNextPage ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          width="content"
          onClick={() => void activityQuery.fetchNextPage()}
          disabled={activityQuery.isFetchingNextPage}
        >
          <FormattedMessage {...messages.loadMore} />
        </Button>
      ) : null}
    </Rows>
  );
}
