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
import { createElement } from "react";
import { useIntl, type IntlShape } from "react-intl";

import { approvalStatus } from "@/components/app-shell/inbox-bell/inbox-updates";
import { IconTile } from "@/components/ui/icon-tile";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { RelativeTime } from "@/components/ui/relative-time";
import { Text, Title } from "@/components/ui/typography";

import { APPROVAL_OUTCOMES, HumanApprovalPanel } from "./human-approval-panel";
import { notificationAsOfNow } from "./inbox-list-grouping";
import { getNotificationListItemVisual, INBOX_ICON_TILE_TONES } from "./inbox-list-item-visuals";
import type { InboxIssueNotification } from "./inbox-notifications-api";
import { inboxNotificationsMessages as messages } from "./inbox-notifications.messages";

/** The list preview of an approval request: until when it waits, or what became of it. */
export function approvalSummary(notification: InboxIssueNotification, intl: IntlShape): string {
  const status = approvalStatus(notification, Date.now());
  return status !== "pending"
    ? intl.formatMessage(APPROVAL_OUTCOMES[status])
    : intl.formatMessage(messages.approvalWaiting, {
        dueAt: intl.formatDate(notification.payload.dueAt ?? undefined, {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }),
      });
}

/** An approval request with the workflow that asks, and the buttons to decide. */
export function InboxApprovalPanel({
  notification,
  organizationSlug,
}: {
  notification: InboxIssueNotification;
  organizationSlug: string;
}) {
  const intl = useIntl();
  const visual = getNotificationListItemVisual(notificationAsOfNow(notification).type, intl);
  const { interactionId } = notification.payload;

  return (
    <Box
      tagName="section"
      aria-label={intl.formatMessage(messages.approvalPanelLabel)}
      display="flex"
      height="full"
      minHeight="0"
      flexSize="grow"
      flexDirection="column"
    >
      <Box paddingX="3u" paddingTop="2u">
        <Row spacing="1.5u" alignY="start">
          <IconTile tone={INBOX_ICON_TILE_TONES[visual.tone]} size="lg">
            {createElement(visual.typeIcon, { size: 16 })}
          </IconTile>
          <Rows spacing="0.5u" minWidth="0">
            <Title tagName="h2" typographyRole="card-title" wrapStyle="pretty" tone="content">
              {notification.payload.issueTitle}
            </Title>
            <Text size="small" tone="subtle">
              {visual.typeIconLabel}
              {" · "}
              <RelativeTime value={notification.createdAt} format="compact" />
            </Text>
          </Rows>
        </Row>
      </Box>
      {interactionId ? (
        <HumanApprovalPanel interactionId={interactionId} organizationSlug={organizationSlug} />
      ) : (
        <Box paddingX="3u" paddingY="2u">
          <Text size="small">{approvalSummary(notification, intl)}</Text>
        </Box>
      )}
    </Box>
  );
}
