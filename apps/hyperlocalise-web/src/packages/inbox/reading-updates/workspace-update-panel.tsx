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
import { formatPlanUsed } from "@/packages/inbox/following-updates/plan-request.messages";
import { formatPlanRequested } from "@/packages/inbox/following-updates/inbox-update-row";
import { inboxBellMessages } from "@/packages/inbox/following-updates/inbox-bell.messages";

import { UpdatePanelFrame, UpdatePanelHeader } from "./framing-panels/update-panel-frame";

type WorkspaceUpdateType = Extract<
  InboxNotificationType,
  | "project_due_soon"
  | "project_overdue"
  | "ai_credit_low"
  | "ai_credit_used_up"
  | "auto_topup_failed"
  | "plan_change_requested"
  | "webhook_stopped"
  | "content_sync_failed"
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
    auto_topup_failed: {
      text: inboxBellMessages.autoTopupFailed,
      action: inboxBellMessages.openBilling,
    },
    plan_change_requested: {
      text: messages.planRequestPlan,
      action: inboxBellMessages.changePlan,
    },
    webhook_stopped: {
      text: messages.webhookStoppedPanel,
      action: inboxBellMessages.openWebhooks,
    },
    content_sync_failed: {
      text: messages.contentSyncFailedPanel,
      action: inboxBellMessages.openSync,
    },
  };

type WorkspaceUpdate = InboxIssueNotification & { type: WorkspaceUpdateType };

/** Whether a notification is about a whole project or the workspace, so that this panel shows it. */
export function isWorkspaceUpdate(
  notification: InboxIssueNotification,
): notification is WorkspaceUpdate {
  return Object.hasOwn(UPDATES, notification.type);
}

/** What someone asks for, and how much of it is used. */
function PlanRequestText({ notification }: { notification: WorkspaceUpdate }) {
  const intl = useIntl();
  const { planFeatureId = "", planName, planUsed = 0, planLimit = 0 } = notification.payload;
  const used = planName
    ? formatPlanUsed(intl, {
        featureId: planFeatureId,
        used: planUsed,
        limit: planLimit,
        plan: planName,
      })
    : null;
  return (
    <>
      <Text size="small" weight="medium" wrapStyle="pretty">
        {formatPlanRequested(notification, intl)}
      </Text>
      {planName ? (
        <Text size="small" wrapStyle="pretty">
          {used ?? intl.formatMessage(messages.planRequestPlan, { plan: planName })}
        </Text>
      ) : null}
    </>
  );
}

/** A project's due date, AI credit, a top-up that failed, someone who asks for a bigger plan, a webhook that was switched off, or a sync that failed. */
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
      {type === "plan_change_requested" ? (
        <PlanRequestText notification={notification} />
      ) : (
        <Text size="small" wrapStyle="pretty">
          {intl.formatMessage(text, { count: payload.openJobCount ?? 1 })}
        </Text>
      )}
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
