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
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { StatusDot } from "@/components/ui/status-dot";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { inboxBellMessages as messages } from "./inbox-bell.messages";

/** The dot of an unread update. It marks the update read without opening it. */
export function UnreadDot({ unread, onRead }: { unread: boolean; onRead: () => void }) {
  const intl = useIntl();
  // Once pressed it stays in place, without its dot, so a keyboard doesn't lose its place.
  const [wasUnread, setWasUnread] = useState(unread);
  if (unread && !wasUnread) setWasUnread(true);

  // As wide as the dot's button, so read and unread rows line up.
  if (!wasUnread) return <Box flexSize="fixed" paddingStart="3u" />;
  return (
    <Tooltip disabled={!unread}>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            shape="pill"
            disabled={!unread}
            focusableWhenDisabled
            aria-label={intl.formatMessage(messages.markRead)}
            className="z-10 data-disabled:opacity-0"
            onClick={onRead}
          >
            <StatusDot tone="primary" />
          </Button>
        }
      />
      <TooltipContent>
        <FormattedMessage {...messages.markRead} />
      </TooltipContent>
    </Tooltip>
  );
}
