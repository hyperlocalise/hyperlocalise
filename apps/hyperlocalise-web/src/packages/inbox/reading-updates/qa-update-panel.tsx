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
import { IconTile } from "@/components/ui/icon-tile";
import { WarningIcon } from "@phosphor-icons/react/ssr";
import type { ReactElement } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { RelativeTime } from "@/components/ui/relative-time";

import type { InboxIssueNotification } from "@/packages/inbox/browsing-inbox/inbox-notification";
import { inboxNotificationsMessages as messages } from "@/packages/inbox/browsing-inbox/inbox-notifications.messages";

export function QaUpdatePanel({
  notification,
  link,
}: {
  notification: InboxIssueNotification;
  /** To the quality page of the project. */
  link: ReactElement;
}) {
  const intl = useIntl();
  const failed = notification.type === "qa_scan_failed";
  const errorCount = notification.payload.errorCount ?? 0;

  return (
    <Box
      tagName="section"
      aria-label={intl.formatMessage(messages.qaPanelLabel)}
      display="flex"
      height="full"
      minHeight="0"
      flexSize="grow"
      flexDirection="column"
      overflow="scrollY"
      paddingX="3u"
      paddingY="2u"
    >
      <Box display="flex" maxWidth="form" flexDirection="column" spacing="2u">
        <Row spacing="1.5u" alignY="start">
          <IconTile tone={failed ? "warning" : "destructive"} size="lg">
            <WarningIcon className="size-4" />
          </IconTile>
          <Rows spacing="0.5u" minWidth="0">
            <Title tagName="h2" typographyRole="card-title" wrapStyle="pretty" tone="content">
              {notification.payload.issueTitle}
            </Title>
            <Text size="small" tone="subtle">
              {intl.formatMessage(
                failed ? messages.qaScanFailedType : messages.qaErrorsIncreasedType,
              )}
              {" · "}
              <RelativeTime value={notification.createdAt} format="compact" />
            </Text>
          </Rows>
        </Row>
        <div className="flex flex-col gap-1 text-sm leading-6 text-pretty text-foreground">
          {failed ? (
            <Text size="inherit">{intl.formatMessage(messages.qaPanelScanFailed)}</Text>
          ) : (
            <>
              <Text size="inherit">
                {intl.formatMessage(messages.qaPanelErrorsIncreased, {
                  count: notification.payload.errorsChange ?? 0,
                })}
              </Text>
              {errorCount > 0 ? (
                <Text tone="subtle" size="inherit">
                  {intl.formatMessage(messages.qaPanelErrorTotal, { count: errorCount })}
                </Text>
              ) : null}
            </>
          )}
        </div>
        <Button render={link} size="sm" variant="outline" width="content">
          {intl.formatMessage(messages.reviewQa)}
        </Button>
      </Box>
    </Box>
  );
}
