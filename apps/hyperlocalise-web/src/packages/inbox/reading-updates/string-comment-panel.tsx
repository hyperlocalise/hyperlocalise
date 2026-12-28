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
import { ChatTextIcon } from "@phosphor-icons/react/ssr";
import type { ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import type { InboxIssueNotification } from "@/packages/inbox/browsing-inbox/inbox-notification";
import { inboxNotificationsMessages as messages } from "@/packages/inbox/browsing-inbox/inbox-notifications.messages";

import { UpdatePanelFrame, UpdatePanelHeader } from "./framing-panels/update-panel-frame";

/** Someone mentioned the reader in a string comment, or commented on their string or in their thread. */
export function StringCommentPanel({
  notification,
  link,
  summary,
}: {
  notification: InboxIssueNotification;
  /** To the string in the editor. */
  link: ReactElement | null;
  /** Who wrote it and where, as in the list. */
  summary: string;
}) {
  const intl = useIntl();
  const { targetLocale, commentExcerpt } = notification.payload;

  return (
    <UpdatePanelFrame label={intl.formatMessage(messages.stringPanelLabel)}>
      <UpdatePanelHeader notification={notification} icon={<ChatTextIcon className="size-4" />} />
      <div className="flex flex-col gap-2 text-sm leading-6 text-pretty text-foreground">
        <Text size="inherit">{summary}</Text>
        {commentExcerpt ? (
          <Box borderRadius="standard" background="muted" paddingX="1.5u" paddingY="1u">
            <Text tagName="blockquote" size="inherit" tone="content">
              {commentExcerpt}
            </Text>
          </Box>
        ) : null}
        {targetLocale ? (
          <Text size="xsmall" tone="subtle">
            <FormattedMessage
              {...messages.stringLocale}
              values={{ locale: <Language locale={targetLocale} show="code" /> }}
            />
          </Text>
        ) : null}
      </div>
      {link ? (
        <Button render={link} size="sm" variant="outline" width="content">
          {intl.formatMessage(messages.openString)}
        </Button>
      ) : null}
    </UpdatePanelFrame>
  );
}
