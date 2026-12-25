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
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { TypographyP } from "@/components/ui/typography";
import { experimentStatusMessages } from "@/packages/hyperlab/running-experiments/status-badge.messages";
import { HyperlabLoadError } from "@/packages/hyperlab/showing-pages/load-error";
import type { Loaded } from "@/packages/hyperlab/showing-pages/loaded";
import { HyperlabLoadingRows } from "@/packages/hyperlab/showing-pages/loading-rows";

import { experimentActivityMessages as messages } from "./experiment-activity.messages";

/** One thing that happened to an experiment. */
export type ExperimentActivityEntry = {
  id: string;
  createdAt: string;
  eventType: string;
  /** Null when nobody is named. */
  actorName: string | null;
  /** The part that changed, such as `flags`. */
  part?: string;
  status?: string;
};

const PART_MESSAGES: Record<string, MessageDescriptor> = {
  variants: messages.activityVariants,
  flags: messages.activityFlags,
  packs: messages.activityContent,
};

const STATUS_MESSAGES: Record<string, MessageDescriptor> = {
  draft: experimentStatusMessages.statusDraft,
  active: messages.statusActive,
  archived: experimentStatusMessages.statusArchived,
};

function entryMessage(item: ExperimentActivityEntry): MessageDescriptor {
  switch (item.eventType) {
    case "hyperlab_experiment_created":
      return messages.activityCreated;
    case "hyperlab_experiment_status_changed":
      return messages.activityStatus;
    default:
      return PART_MESSAGES[item.part ?? ""] ?? messages.activityUpdated;
  }
}

/** Who changed an experiment, and when, newest first. */
export function HyperlabExperimentActivity({
  entries,
  isForbidden,
  hasMore,
  isLoadingMore,
  onLoadMore,
}: {
  entries: Loaded<readonly ExperimentActivityEntry[]>;
  /** This person may not see what others did. */
  isForbidden: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
}) {
  const intl = useIntl();

  if (entries.isPending) {
    return <HyperlabLoadingRows />;
  }
  if (!entries.data) {
    return isForbidden ? (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.activityForbidden} />
      </TypographyP>
    ) : (
      <HyperlabLoadError error={entries.error} onRetry={entries.onRetry} />
    );
  }

  const items = entries.data;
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
            const status = STATUS_MESSAGES[item.status ?? ""];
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
                      actor: item.actorName ?? intl.formatMessage(messages.someone),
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
      {hasMore ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          width="content"
          onClick={onLoadMore}
          disabled={isLoadingMore}
        >
          <FormattedMessage {...messages.loadMore} />
        </Button>
      ) : null}
    </Rows>
  );
}
