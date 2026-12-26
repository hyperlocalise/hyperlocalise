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
import type { ReactElement } from "react";
import { useIntl } from "react-intl";

import { NeedsReviewIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/typography";
import type { InboxIssueNotification } from "@/packages/inbox/browsing-inbox/inbox-notification";
import { inboxNotificationsMessages as messages } from "@/packages/inbox/browsing-inbox/inbox-notifications.messages";
import { inboxBellMessages } from "@/packages/inbox/following-updates/inbox-bell.messages";

import { UpdatePanelFrame, UpdatePanelHeader } from "./framing-panels/update-panel-frame";

/** People proposed glossary terms, and the reader can approve or reject them. */
export function GlossaryReviewPanel({
  notification,
  link,
}: {
  notification: InboxIssueNotification;
  /** To the proposed terms. */
  link: ReactElement | null;
}) {
  const intl = useIntl();
  const { payload } = notification;

  return (
    <UpdatePanelFrame label={intl.formatMessage(messages.glossaryPanelLabel)}>
      <UpdatePanelHeader
        notification={notification}
        icon={<NeedsReviewIcon className="size-4" />}
      />
      <Text size="small" wrapStyle="pretty">
        {intl.formatMessage(inboxBellMessages.termsWaiting, {
          count: payload.proposalCount ?? 1,
        })}
      </Text>
      {link ? (
        <Button render={link} size="sm" variant="outline" width="content">
          {intl.formatMessage(messages.reviewProposals)}
        </Button>
      ) : null}
    </UpdatePanelFrame>
  );
}
