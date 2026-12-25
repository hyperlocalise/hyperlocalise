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
import { useIntl } from "react-intl";

import { IconTile } from "@/components/ui/icon-tile";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { RelativeTime } from "@/components/ui/relative-time";
import { Text, Title } from "@/components/ui/typography";
import {
  getNotificationListItemVisual,
  INBOX_ICON_TILE_TONES,
} from "@/packages/inbox/browsing-inbox/inbox-list-item-visuals";
import type { InboxIssueNotification } from "@/packages/inbox/browsing-inbox/inbox-notification";

/** The frame every update opens in. */
export function UpdatePanelFrame({
  label,
  spacing = "2u",
  children,
}: {
  label: string;
  spacing?: "2u" | "3u";
  children: ReactNode;
}) {
  return (
    <Box
      tagName="section"
      aria-label={label}
      display="flex"
      height="full"
      minHeight="0"
      flexSize="grow"
      flexDirection="column"
      overflow="scrollY"
      paddingX="3u"
      paddingY="2u"
    >
      <Box display="flex" maxWidth="form" flexDirection="column" spacing={spacing}>
        {children}
      </Box>
    </Box>
  );
}

/** What the update is about, what happened and when. */
export function UpdatePanelHeader({
  notification,
  icon,
}: {
  notification: InboxIssueNotification;
  icon: ReactNode;
}) {
  const intl = useIntl();
  const visual = getNotificationListItemVisual(notification.type, intl);
  return (
    <Row spacing="1.5u" alignY="start" width="auto">
      <IconTile tone={INBOX_ICON_TILE_TONES[visual.tone]} size="lg">
        {icon}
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
  );
}
