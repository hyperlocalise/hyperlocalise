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
import { FormattedMessage } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { issueWatchControlMessages as messages } from "./issue-watch-control.messages";

export type IssueSubscriber = {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
};

const MAX_VISIBLE_SUBSCRIBERS = 3;

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function SubscriberAvatar({ subscriber }: { subscriber: IssueSubscriber }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Avatar data-slot="avatar" size="sm" role="img" aria-label={subscriber.displayName} />
        }
      >
        {subscriber.avatarUrl ? <AvatarImage src={subscriber.avatarUrl} alt="" /> : null}
        <AvatarFallback identity={subscriber.userId}>
          {initials(subscriber.displayName)}
        </AvatarFallback>
      </TooltipTrigger>
      <TooltipContent>{subscriber.displayName}</TooltipContent>
    </Tooltip>
  );
}

/** Who hears about a query, and the button to be one of them. */
export function IssueWatchControl({
  isWatching,
  subscribers,
  disabled = false,
  failureNotice,
  onWatchingChange,
}: {
  isWatching: boolean;
  subscribers: IssueSubscriber[];
  disabled?: boolean;
  failureNotice?: ReactNode;
  onWatchingChange: (isWatching: boolean) => void;
}) {
  const visibleSubscribers = subscribers.slice(0, MAX_VISIBLE_SUBSCRIBERS);
  const hiddenSubscriberCount = Math.max(0, subscribers.length - visibleSubscribers.length);

  return (
    <Rows spacing="1u">
      <Row spacing="1u" alignX="end" alignY="center" width="auto">
        <Button
          type="button"
          variant="link"
          size="xs"
          disabled={disabled}
          tone="muted"
          weight="regular"
          onClick={() => onWatchingChange(!isWatching)}
        >
          <FormattedMessage {...(isWatching ? messages.unsubscribe : messages.subscribe)} />
        </Button>
        {subscribers.length > 0 ? (
          <AvatarGroup>
            {visibleSubscribers.map((subscriber) => (
              <SubscriberAvatar key={subscriber.userId} subscriber={subscriber} />
            ))}
            {hiddenSubscriberCount > 0 ? (
              <AvatarGroupCount>+{hiddenSubscriberCount}</AvatarGroupCount>
            ) : null}
          </AvatarGroup>
        ) : null}
      </Row>
      {failureNotice}
    </Rows>
  );
}
