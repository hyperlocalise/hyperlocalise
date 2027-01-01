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
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import type { InboxIssueNotification } from "@/packages/inbox/browsing-inbox/inbox-notification";
import { inboxNotificationsMessages as messages } from "@/packages/inbox/browsing-inbox/inbox-notifications.messages";
import { isJobComment } from "@/packages/inbox/following-updates/inbox-updates";

import { UpdatePanelFrame, UpdatePanelHeader } from "./framing-panels/update-panel-frame";

/** Someone mentioned the reader in a comment on a string or a job, or wrote where they take part. */
export function CommentPanel({
  notification,
  link,
  summary,
}: {
  notification: InboxIssueNotification;
  /** To the string in the editor, or the job. */
  link: ReactElement | null;
  /** Who wrote it and where, as in the list. */
  summary: string;
}) {
  const intl = useIntl();
  const { targetLocale, commentExcerpt } = notification.payload;

  return (
    <UpdatePanelFrame
      label={intl.formatMessage(
        isJobComment(notification) ? messages.jobCommentPanelLabel : messages.stringPanelLabel,
      )}
    >
      <UpdatePanelHeader notification={notification} icon={<ChatTextIcon className="size-4" />} />
      <Rows spacing="1u" textSize="small">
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
      </Rows>
      {link ? (
        <Button render={link} size="sm" variant="outline" width="content">
          {intl.formatMessage(isJobComment(notification) ? messages.openTask : messages.openString)}
        </Button>
      ) : null}
    </UpdatePanelFrame>
  );
}
