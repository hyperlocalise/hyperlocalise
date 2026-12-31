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
import {
  ArrowUUpLeftIcon,
  BriefcaseIcon,
  CalendarBlankIcon,
  ChatTextIcon,
  CodeIcon,
  CoinsIcon,
  CreditCardIcon,
  EnvelopeIcon,
  FlagIcon,
  PlayIcon,
  SlackLogoIcon,
  UserCheckIcon,
  UserIcon,
  UsersIcon,
  WarningIcon,
  WebhooksLogoIcon,
  XCircleIcon,
  type Icon,
} from "@phosphor-icons/react";
import {
  CancelledIcon,
  ChatIcon,
  DoneIcon,
  FailedIcon,
  NeedsReviewIcon,
  OverdueIcon,
  QueriesIcon,
  SyncIcon,
  UrgentIcon,
} from "@/components/ui/app-icons";
import type { SemanticIntent } from "@/components/ui/semantic-intent";
import type { IconTileTone } from "@/components/ui/icon-tile";
import type { IntlShape } from "react-intl";

import { assertNever } from "@/lib/primitives/assert-never/assert-never";

import { inboxNotificationsMessages } from "./inbox-notifications.messages";
import type { InboxIssueNotification } from "./inbox-notification";
import {
  getSourceLabel,
  type Conversation,
} from "@/packages/inbox/following-conversations/conversation";

/** Icon colors tuned for `bg-card` badge backgrounds in light and dark themes. */
const inboxBadgeIconBlue = "text-info";
const inboxBadgeIconPurple = "text-category-2";
const inboxBadgeIconAmber = "text-warning";
const inboxBadgeIconGreen = "text-success";
const inboxBadgeIconNeutral = "text-foreground";
const inboxBadgeIconPrimary = "text-primary";
const inboxBadgeIconRed = "text-destructive";

/** The colour family a list item's type is drawn in, shared by the list and the detail panel. */
export type InboxTone = "blue" | "purple" | "amber" | "green" | "red" | "neutral";

/** Tinted surfaces for each tone: `tile` for avatars, `text` for bare icons. */
export const INBOX_TONE_CLASS_NAMES: Record<InboxTone, { tile: string; text: string }> = {
  blue: {
    tile: "bg-info-muted text-info",
    text: "text-info",
  },
  purple: {
    tile: "bg-category-2-muted text-category-2",
    text: "text-category-2",
  },
  amber: {
    tile: "bg-warning-muted text-warning",
    text: "text-warning",
  },
  green: {
    tile: "bg-success-muted text-success",
    text: "text-success",
  },
  red: {
    tile: "bg-destructive-muted text-destructive",
    text: "text-destructive",
  },
  neutral: { tile: "bg-muted text-foreground", text: "" },
};

/** The same tones on an `IconTile`. */
export const INBOX_ICON_TILE_TONES = {
  blue: "info",
  purple: "category-2",
  amber: "warning",
  green: "success",
  red: "destructive",
  neutral: "content",
} as const satisfies Record<InboxTone, IconTileTone>;

/** The same tones on a `Badge`, which has no purple. */
export const INBOX_BADGE_INTENTS = {
  blue: "info",
  purple: "neutral",
  amber: "warning",
  green: "success",
  red: "destructive",
  neutral: "neutral",
} as const satisfies Record<InboxTone, SemanticIntent>;

export type InboxListItemVisual = {
  typeIcon: Icon;
  typeIconLabel: string;
  /** Tailwind color classes applied directly to the badge icon. */
  badgeClassName: string;
  tone: InboxTone;
};

export function getConversationListItemVisual(
  source: Conversation["source"],
  intl: IntlShape,
): InboxListItemVisual {
  const typeIconLabel = getSourceLabel(source, intl);

  switch (source) {
    case "chat_ui":
      return {
        typeIcon: ChatIcon,
        typeIconLabel,
        badgeClassName: inboxBadgeIconBlue,
        tone: "blue",
      };
    case "web_chat":
      return {
        typeIcon: ChatIcon,
        typeIconLabel,
        badgeClassName: inboxBadgeIconPurple,
        tone: "purple",
      };
    case "email_agent":
      return {
        typeIcon: EnvelopeIcon,
        typeIconLabel,
        badgeClassName: inboxBadgeIconAmber,
        tone: "amber",
      };
    case "github_agent":
      return {
        typeIcon: CodeIcon,
        typeIconLabel,
        badgeClassName: inboxBadgeIconNeutral,
        tone: "neutral",
      };
    case "slack_agent":
      return {
        typeIcon: SlackLogoIcon,
        typeIconLabel,
        badgeClassName: inboxBadgeIconGreen,
        tone: "green",
      };
    case "workflow_approval":
      return {
        typeIcon: UserCheckIcon,
        typeIconLabel,
        badgeClassName: inboxBadgeIconPrimary,
        tone: "blue",
      };
    default:
      return assertNever(source);
  }
}

export function getNotificationListItemVisual(
  type: InboxIssueNotification["type"],
  intl: IntlShape,
): InboxListItemVisual {
  switch (type) {
    case "assigned":
      return {
        typeIcon: UserIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.assignedType),
        badgeClassName: inboxBadgeIconPrimary,
        tone: "blue",
      };
    case "mentioned":
      return {
        typeIcon: ChatTextIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.mentionedType),
        badgeClassName: inboxBadgeIconBlue,
        tone: "blue",
      };
    case "comment":
      return {
        typeIcon: ChatTextIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.commentType),
        badgeClassName: inboxBadgeIconNeutral,
        tone: "neutral",
      };
    case "comment_resolved":
      return {
        typeIcon: DoneIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.commentResolvedType),
        badgeClassName: inboxBadgeIconGreen,
        tone: "green",
      };
    case "status_changed":
      return {
        typeIcon: FlagIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.statusChangedType),
        badgeClassName: inboxBadgeIconAmber,
        tone: "amber",
      };
    case "assignee_changed":
      return {
        typeIcon: UsersIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.assigneeChangedType),
        badgeClassName: inboxBadgeIconPurple,
        tone: "purple",
      };
    case "source_mistake_raised":
      return {
        typeIcon: WarningIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.sourceMistakeRaisedType),
        badgeClassName: inboxBadgeIconAmber,
        tone: "amber",
      };
    case "qa_errors_increased":
      return {
        typeIcon: WarningIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.qaErrorsIncreasedType),
        badgeClassName: inboxBadgeIconAmber,
        tone: "amber",
      };
    case "qa_scan_failed":
      return {
        typeIcon: WarningIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.qaScanFailedType),
        badgeClassName: inboxBadgeIconRed,
        tone: "red",
      };
    case "job_assigned":
      return {
        typeIcon: BriefcaseIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.jobAssignedType),
        badgeClassName: inboxBadgeIconPrimary,
        tone: "blue",
      };
    case "job_ready_for_review":
      return {
        typeIcon: NeedsReviewIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.jobReadyForReviewType),
        badgeClassName: inboxBadgeIconGreen,
        tone: "green",
      };
    case "job_opened":
      return {
        typeIcon: PlayIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.jobOpenedType),
        badgeClassName: inboxBadgeIconBlue,
        tone: "blue",
      };
    case "job_available":
      return {
        typeIcon: UsersIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.jobAvailableType),
        badgeClassName: inboxBadgeIconPurple,
        tone: "purple",
      };
    case "job_unclaimed":
      return {
        typeIcon: WarningIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.jobUnclaimedType),
        badgeClassName: inboxBadgeIconAmber,
        tone: "amber",
      };
    case "job_declined":
      return {
        typeIcon: WarningIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.jobDeclinedType),
        badgeClassName: inboxBadgeIconAmber,
        tone: "amber",
      };
    case "job_completed":
      return {
        typeIcon: DoneIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.jobCompletedType),
        badgeClassName: inboxBadgeIconGreen,
        tone: "green",
      };
    case "job_cancelled":
      return {
        typeIcon: CancelledIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.jobCancelledType),
        badgeClassName: inboxBadgeIconRed,
        tone: "red",
      };
    case "job_due_soon":
      return {
        typeIcon: CalendarBlankIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.jobDueSoonType),
        badgeClassName: inboxBadgeIconAmber,
        tone: "amber",
      };
    case "sent_back":
      return {
        typeIcon: ArrowUUpLeftIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.sentBackType),
        badgeClassName: inboxBadgeIconAmber,
        tone: "amber",
      };
    case "source_changed":
      return {
        typeIcon: NeedsReviewIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.sourceChangedType),
        badgeClassName: inboxBadgeIconAmber,
        tone: "amber",
      };
    case "query_answered":
      return {
        typeIcon: QueriesIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.queryAnsweredType),
        badgeClassName: inboxBadgeIconGreen,
        tone: "green",
      };
    case "job_overdue":
      return {
        typeIcon: OverdueIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.jobOverdueType),
        badgeClassName: inboxBadgeIconRed,
        tone: "red",
      };
    case "job_due_changed":
      return {
        typeIcon: CalendarBlankIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.jobDueChangedType),
        badgeClassName: inboxBadgeIconBlue,
        tone: "blue",
      };
    case "job_marked_urgent":
      return {
        typeIcon: UrgentIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.jobUrgentType),
        badgeClassName: inboxBadgeIconAmber,
        tone: "amber",
      };
    case "job_late":
      return {
        typeIcon: OverdueIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.jobLateType),
        badgeClassName: inboxBadgeIconRed,
        tone: "red",
      };
    case "job_failed":
      return {
        typeIcon: FailedIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.jobFailedType),
        badgeClassName: inboxBadgeIconRed,
        tone: "red",
      };
    case "glossary_proposals_waiting":
      return {
        typeIcon: NeedsReviewIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.glossaryProposalsWaitingType),
        badgeClassName: inboxBadgeIconBlue,
        tone: "blue",
      };
    case "run_failed":
      return {
        typeIcon: FailedIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.runFailedType),
        badgeClassName: inboxBadgeIconRed,
        tone: "red",
      };
    case "guideline_source_failed":
      return {
        typeIcon: FailedIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.guidelineSourceFailedType),
        badgeClassName: inboxBadgeIconRed,
        tone: "red",
      };
    case "project_due_soon":
      return {
        typeIcon: CalendarBlankIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.projectDueSoonType),
        badgeClassName: inboxBadgeIconAmber,
        tone: "amber",
      };
    case "project_overdue":
      return {
        typeIcon: OverdueIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.projectOverdueType),
        badgeClassName: inboxBadgeIconRed,
        tone: "red",
      };
    case "ai_credit_low":
      return {
        typeIcon: CoinsIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.aiCreditLowType),
        badgeClassName: inboxBadgeIconAmber,
        tone: "amber",
      };
    case "ai_credit_used_up":
      return {
        typeIcon: CoinsIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.aiCreditUsedUpType),
        badgeClassName: inboxBadgeIconRed,
        tone: "red",
      };
    case "auto_topup_failed":
      return {
        typeIcon: CoinsIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.autoTopupFailedType),
        badgeClassName: inboxBadgeIconRed,
        tone: "red",
      };
    case "plan_change_requested":
      return {
        typeIcon: CreditCardIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.planRequestType),
        badgeClassName: inboxBadgeIconAmber,
        tone: "amber",
      };
    case "webhook_stopped":
      return {
        typeIcon: WebhooksLogoIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.webhookStoppedType),
        badgeClassName: inboxBadgeIconRed,
        tone: "red",
      };
    case "content_sync_failed":
      return {
        typeIcon: SyncIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.contentSyncFailedType),
        badgeClassName: inboxBadgeIconRed,
        tone: "red",
      };
    case "glossary_proposal_approved":
      return {
        typeIcon: DoneIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.glossaryProposalApprovedType),
        badgeClassName: inboxBadgeIconGreen,
        tone: "green",
      };
    case "glossary_proposal_rejected":
      return {
        typeIcon: XCircleIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.glossaryProposalRejectedType),
        badgeClassName: inboxBadgeIconRed,
        tone: "red",
      };
    case "approval_requested":
      return {
        typeIcon: UserCheckIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.approvalRequestedType),
        badgeClassName: inboxBadgeIconPrimary,
        tone: "blue",
      };
    case "approval_due_soon":
      return {
        typeIcon: UserCheckIcon,
        typeIconLabel: intl.formatMessage(inboxNotificationsMessages.approvalDueSoonType),
        badgeClassName: inboxBadgeIconAmber,
        tone: "amber",
      };
    default:
      return assertNever(type);
  }
}
