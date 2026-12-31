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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import {
  Timeline,
  TimelineEntry,
  TimelineSkeleton,
  type TimelineAction,
} from "@/components/ui/timeline";
import { Text, TypographyP } from "@/components/ui/typography";
import { experimentStatusMessages } from "@/packages/hyperlab/running-experiments/status-badge.messages";
import { HyperlabLoadError } from "@/packages/hyperlab/showing-pages/load-error";
import type { Loaded } from "@/packages/hyperlab/showing-pages/loaded";
import { activityLogTimelineActor } from "@/packages/workspace/following-activity/activity-log-actor";

import { experimentActivityMessages as messages } from "./experiment-activity.messages";

/** One thing that happened to an experiment. */
export type ExperimentActivityEntry = {
  id: string;
  createdAt: string;
  eventType: string;
  /** Null when nobody is named. */
  actor: Record<string, unknown> | null;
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

/** Which mark a new status gets. */
const STATUS_ACTIONS: Partial<Record<string, TimelineAction>> = {
  draft: "send_back",
  active: "done",
  archived: "hide",
};

function entryAction({ eventType, status }: ExperimentActivityEntry): TimelineAction {
  if (eventType === "hyperlab_experiment_created") return "add";
  return STATUS_ACTIONS[status ?? ""] ?? "edit";
}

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
  olderNotice,
  now,
}: {
  entries: Loaded<readonly ExperimentActivityEntry[]>;
  /** This person may not see what others did. */
  isForbidden: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
  /** Why older changes don't show, such as a `PlanHistoryNotice`. */
  olderNotice?: ReactNode;
  /** Fixes today, for stories and tests. */
  now?: number;
}) {
  const intl = useIntl();

  if (entries.isPending) {
    return <TimelineSkeleton />;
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
    if (olderNotice) return olderNotice;
    return (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.activityEmpty} />
      </TypographyP>
    );
  }
  return (
    <Rows spacing="1.5u">
      <Timeline
        items={items}
        keyOf={({ id }) => id}
        timeOf={({ createdAt }) => createdAt}
        now={now}
      >
        {(item) => {
          const status = STATUS_MESSAGES[item.status ?? ""];
          return (
            <TimelineEntry
              actor={
                item.actor
                  ? activityLogTimelineActor(item.actor)
                  : { kind: "system", name: intl.formatMessage(messages.someone) }
              }
              action={entryAction(item)}
              at={item.createdAt}
              title={(actor) => (
                <FormattedMessage
                  {...entryMessage(item)}
                  values={{
                    actor,
                    status: status ? (
                      <Text tagName="span" weight="medium" size="inherit">
                        <FormattedMessage {...status} />
                      </Text>
                    ) : (
                      ""
                    ),
                  }}
                />
              )}
            />
          );
        }}
      </Timeline>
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
      ) : (
        olderNotice
      )}
    </Rows>
  );
}
