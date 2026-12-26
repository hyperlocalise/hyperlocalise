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
import { useIntl, type MessageDescriptor } from "react-intl";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DueDate } from "@/components/ui/due-date";
import { Text } from "@/components/ui/typography";
import { getNotificationListItemVisual } from "@/packages/inbox/browsing-inbox/inbox-list-item-visuals";
import type {
  InboxIssueNotification,
  InboxNotificationType,
} from "@/packages/inbox/browsing-inbox/inbox-notification";
import { inboxNotificationsMessages as messages } from "@/packages/inbox/browsing-inbox/inbox-notifications.messages";
import { inboxBellMessages } from "@/packages/inbox/following-updates/inbox-bell.messages";

import { UpdatePanelFrame, UpdatePanelHeader } from "./framing-panels/update-panel-frame";

type WorkspaceUpdateType = Extract<
  InboxNotificationType,
  | "project_due_soon"
  | "project_overdue"
  | "ai_credit_low"
  | "ai_credit_used_up"
  | "webhook_stopped"
  | "content_sync_failed"
  | "ux_audit_changed"
>;

/** What happened, and the button to where it is dealt with. */
const UPDATES: Record<WorkspaceUpdateType, { text: MessageDescriptor; action: MessageDescriptor }> =
  {
    project_due_soon: { text: messages.openJobsLeft, action: inboxBellMessages.openProject },
    project_overdue: { text: messages.openJobsLeft, action: inboxBellMessages.openProject },
    ai_credit_low: { text: messages.aiCreditLowPanel, action: inboxBellMessages.openBilling },
    ai_credit_used_up: {
      text: messages.aiCreditUsedUpPanel,
      action: inboxBellMessages.openBilling,
    },
    webhook_stopped: {
      text: messages.webhookStoppedPanel,
      action: inboxBellMessages.openWebhooks,
    },
    content_sync_failed: {
      text: messages.contentSyncFailedPanel,
      action: inboxBellMessages.openSync,
    },
    ux_audit_changed: {
      text: messages.uxAuditChangedPanel,
      action: inboxBellMessages.openUxAudit,
    },
  };

type WorkspaceUpdate = InboxIssueNotification & { type: WorkspaceUpdateType };

/** Whether a notification is about a whole project or the workspace, so that this panel shows it. */
export function isWorkspaceUpdate(
  notification: InboxIssueNotification,
): notification is WorkspaceUpdate {
  return Object.hasOwn(UPDATES, notification.type);
}

/**
 * A project's due date, AI credit, a webhook that was switched off, a sync that failed, or a weekly
 * UX audit.
 */
export function WorkspaceUpdatePanel({
  notification,
  reason = null,
  link,
}: {
  notification: WorkspaceUpdate;
  /** Why it failed, as a sentence, when that is known. */
  reason?: string | null;
  /** To where the reader deals with it. */
  link: ReactElement | null;
}) {
  const intl = useIntl();
  const { payload, type } = notification;
  const { text, action } = UPDATES[type];
  const { typeIcon: TypeIcon, typeIconLabel } = getNotificationListItemVisual(type, intl);

  return (
    <UpdatePanelFrame label={typeIconLabel}>
      <UpdatePanelHeader notification={notification} icon={<TypeIcon className="size-4" />} />
      {payload.dueAt ? (
        <Text size="small">
          <DueDate value={payload.dueAt} />
        </Text>
      ) : null}
      <Text size="small" wrapStyle="pretty">
        {intl.formatMessage(text, {
          count: payload.openJobCount ?? 1,
          newCount: payload.newProblemCount ?? 0,
          fixedCount: payload.fixedProblemCount ?? 0,
        })}
      </Text>
      {reason ? (
        <Alert announce="static" intent="destructive" size="compact">
          <Text size="small">{reason}</Text>
        </Alert>
      ) : null}
      {link ? (
        <Button render={link} size="sm" variant="outline" width="content">
          {intl.formatMessage(action)}
        </Button>
      ) : null}
    </UpdatePanelFrame>
  );
}
