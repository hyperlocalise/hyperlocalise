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
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { Text, Title } from "@/components/ui/typography";
import { InboxLocaleChip } from "@/packages/inbox/browsing-inbox/inbox-locale-chip";
import type { InboxIssueNotification } from "@/packages/inbox/browsing-inbox/inbox-notification";
import { inboxNotificationsMessages as messages } from "@/packages/inbox/browsing-inbox/inbox-notifications.messages";

import { UpdatePanelFrame, UpdatePanelHeader } from "./framing-panels/update-panel-frame";

/** The source text of approved strings changed, and the reader looks at their translations again. */
export function SourceChangedPanel({
  notification,
  link,
}: {
  notification: InboxIssueNotification;
  /** To those strings in the editor. */
  link: ReactElement;
}) {
  const intl = useIntl();
  const { payload } = notification;
  const { targetLocale, sourcePaths = [] } = payload;
  const count = payload.stringCount ?? 1;

  return (
    <UpdatePanelFrame label={intl.formatMessage(messages.stringPanelLabel)}>
      <UpdatePanelHeader
        notification={notification}
        icon={<NeedsReviewIcon className="size-4" />}
      />
      <Text size="small" wrapStyle="pretty">
        {intl.formatMessage(messages.sourceChangedPanel, { count })}
      </Text>
      {sourcePaths.length > 1 ? (
        <Rows spacing="0.5u">
          <Title tagName="h3" typographyRole="label-title" tone="subtle">
            {intl.formatMessage(messages.sourceChangedFiles)}
          </Title>
          <List spacing="0.5u">
            {sourcePaths.map((path) => (
              <ListItem key={path}>
                <Text size="small" breakBehavior="anywhere">
                  <bdi>{path}</bdi>
                </Text>
              </ListItem>
            ))}
          </List>
        </Rows>
      ) : null}
      {targetLocale ? <InboxLocaleChip locale={targetLocale} /> : null}
      <Button render={link} size="sm" variant="outline" width="content">
        {intl.formatMessage(messages.openStrings, { count })}
      </Button>
    </UpdatePanelFrame>
  );
}
