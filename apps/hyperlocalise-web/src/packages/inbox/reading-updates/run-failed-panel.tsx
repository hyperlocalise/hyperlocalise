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

import { Alert } from "@/components/ui/alert";
import { FailedIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/typography";
import type { InboxIssueNotification } from "@/packages/inbox/browsing-inbox/inbox-notification";
import { inboxNotificationsMessages as messages } from "@/packages/inbox/browsing-inbox/inbox-notifications.messages";
import { inboxBellMessages } from "@/packages/inbox/following-updates/inbox-bell.messages";

import { UpdatePanelFrame, UpdatePanelHeader } from "./framing-panels/update-panel-frame";

/** Runs of a workflow or automation the reader made fail. */
export function RunFailedPanel({
  notification,
  link,
}: {
  notification: InboxIssueNotification;
  /** To the run. */
  link: ReactElement | null;
}) {
  const intl = useIntl();
  const { payload } = notification;

  return (
    <UpdatePanelFrame label={intl.formatMessage(messages.runFailedPanelLabel)}>
      <UpdatePanelHeader notification={notification} icon={<FailedIcon className="size-4" />} />
      <Text size="small" wrapStyle="pretty">
        {intl.formatMessage(
          payload.visualWorkflowId
            ? messages.workflowRunFailedPanel
            : messages.automationRunFailedPanel,
        )}
      </Text>
      {payload.errorMessage ? (
        <Alert announce="static" intent="destructive" size="compact">
          <Text size="small" breakBehavior="anywhere">
            <bdi>{payload.errorMessage}</bdi>
          </Text>
        </Alert>
      ) : null}
      {link ? (
        <Button render={link} size="sm" variant="outline" width="content">
          {intl.formatMessage(inboxBellMessages.openRun)}
        </Button>
      ) : null}
    </UpdatePanelFrame>
  );
}
