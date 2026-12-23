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
import Link from "next/link";
import { WarningIcon } from "@phosphor-icons/react/ssr";
import { useIntl } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { RelativeTime } from "@/components/ui/relative-time";

import type { InboxIssueNotification } from "./inbox-notifications-api";
import { inboxNotificationsMessages as messages } from "./inbox-notifications.messages";

export function InboxQaNotificationPanel({
  notification,
  organizationSlug,
}: {
  notification: InboxIssueNotification;
  organizationSlug: string;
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
      paddingY="2.5u"
    >
      <Box display="flex" maxWidth="form" flexDirection="column" spacing="2u">
        <Row spacing="1.5u" alignY="start">
          <span
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-lg",
              failed ? "bg-warning-muted text-warning" : "bg-destructive-muted text-destructive",
            )}
          >
            <WarningIcon className="size-4" />
          </span>
          <Rows spacing="0.25u" minWidth="0">
            <Title
              tagName="h2"
              typographyRole="card-title"
              weight="medium"
              wrapStyle="pretty"
              tone="content"
            >
              {notification.payload.issueTitle}
            </Title>
            <Text size="xsmall" tone="subtle">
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
        <Button
          render={<Link href={buildProjectPath(organizationSlug, notification.projectId, "qa")} />}
          size="sm"
          variant="outline"
          width="content"
        >
          {intl.formatMessage(messages.reviewQa)}
        </Button>
      </Box>
    </Box>
  );
}
