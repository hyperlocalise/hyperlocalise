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
import type { IntlShape, MessageDescriptor } from "react-intl";

import { stripMarkdown } from "@/lib/markdown/strip-markdown";
import { inboxBellMessages } from "@/packages/inbox/following-updates/inbox-bell.messages";
import {
  formatNewDueDate,
  formatPlanRequested,
  formatSyncFailed,
  formatUrgent,
} from "@/packages/inbox/following-updates/inbox-update-row";
import {
  approvalStatus,
  isJobComment,
  isStringComment,
  type ApprovalStatus,
} from "@/packages/inbox/following-updates/inbox-updates";
import { formatDayAndTime } from "@/lib/time-zone/format-timestamp";

import type { InboxIssueNotification } from "./inbox-notification";
import { inboxNotificationsMessages } from "./inbox-notifications.messages";

/** What became of a request, in the words of the bell. */
export const APPROVAL_OUTCOMES = {
  approved: inboxBellMessages.approved,
  rejected: inboxBellMessages.rejected,
  changes_requested: inboxBellMessages.changesRequested,
  timed_out: inboxBellMessages.approvalExpired,
  cancelled: inboxBellMessages.approvalCancelled,
} satisfies Record<Exclude<ApprovalStatus, "pending">, MessageDescriptor>;

/** Plain-text secondary line for notification rows (strips mention markdown etc.). */
export function notificationSecondaryText(excerpt: string | undefined, fallback: string): string {
  const source = excerpt?.trim() || fallback;
  return stripMarkdown(source) || source;
}

const REASON_MESSAGES: Record<string, MessageDescriptor> = {
  already_in_glossary: inboxNotificationsMessages.glossaryReasonAlreadyInGlossary,
  wrong_meaning: inboxNotificationsMessages.glossaryReasonWrongMeaning,
  style_guide_conflict: inboxNotificationsMessages.glossaryReasonStyleGuideConflict,
};

/** Why a manager rejected proposed terms: the reason they picked, then their note. */
export function glossaryRejectReasons(
  notification: InboxIssueNotification,
  intl: IntlShape,
): string[] {
  const { reasonCode, reviewNote } = notification.payload;
  const preset = reasonCode ? REASON_MESSAGES[reasonCode] : undefined;
  return [preset ? intl.formatMessage(preset) : "", reviewNote ?? ""].filter(Boolean);
}

/** What a manager decided about proposed terms. */
export function glossaryDecision(notification: InboxIssueNotification, intl: IntlShape): string {
  return intl.formatMessage(
    notification.type === "glossary_proposal_approved"
      ? inboxNotificationsMessages.glossaryProposalApproved
      : inboxNotificationsMessages.glossaryProposalRejected,
    {
      count: notification.payload.proposalCount ?? 1,
      glossary: notification.payload.glossaryName ?? "",
    },
  );
}

/** The list preview of a reviewed glossary proposal: the decision, then why it was rejected. */
export function glossaryProposalSummary(
  notification: InboxIssueNotification,
  intl: IntlShape,
): string {
  const summary = glossaryDecision(notification, intl);
  const [reason] = glossaryRejectReasons(notification, intl);
  return reason
    ? intl.formatMessage(inboxNotificationsMessages.glossaryProposalReason, { summary, reason })
    : summary;
}

/** The list preview of an approval request: until when it waits, or what became of it. */
export function approvalSummary(notification: InboxIssueNotification, intl: IntlShape): string {
  const status = approvalStatus(notification, Date.now());
  return status !== "pending"
    ? intl.formatMessage(APPROVAL_OUTCOMES[status])
    : intl.formatMessage(inboxNotificationsMessages.approvalWaiting, {
        dueAt: formatDayAndTime(notification.payload.dueAt ?? "", intl),
      });
}

export function notificationPreviewText(
  notification: InboxIssueNotification,
  actorName: string,
  intl: IntlShape,
): string {
  switch (notification.type) {
    case "qa_errors_increased":
      return intl.formatMessage(inboxNotificationsMessages.qaErrorsIncreased, {
        count: notification.payload.errorsChange ?? 0,
      });
    case "qa_scan_failed":
      return intl.formatMessage(inboxNotificationsMessages.qaScanFailed);
    case "job_assigned":
      return notification.actor
        ? intl.formatMessage(inboxNotificationsMessages.jobAssigned, { actor: actorName })
        : intl.formatMessage(inboxNotificationsMessages.jobAssignedNoActor);
    case "job_ready_for_review":
      return intl.formatMessage(inboxNotificationsMessages.jobReadyForReview);
    case "job_opened":
      return intl.formatMessage(inboxNotificationsMessages.jobOpened);
    case "job_available":
      return intl.formatMessage(inboxNotificationsMessages.jobAvailable);
    case "job_unclaimed":
      return intl.formatMessage(inboxNotificationsMessages.jobUnclaimed);
    case "job_declined":
      return notification.payload.declineReason
        ? intl.formatMessage(inboxNotificationsMessages.jobDeclinedWithReason, {
            actor: actorName,
            reason: notification.payload.declineReason,
          })
        : intl.formatMessage(inboxNotificationsMessages.jobDeclined, { actor: actorName });
    case "job_completed":
      return intl.formatMessage(inboxNotificationsMessages.jobCompleted);
    case "job_cancelled":
      return intl.formatMessage(inboxNotificationsMessages.jobCancelled);
    case "job_failed":
      return intl.formatMessage(inboxNotificationsMessages.jobFailed);
    case "job_marked_urgent":
      return formatUrgent(notification.payload, intl);
    case "job_due_soon":
    case "job_overdue":
    case "job_due_changed":
    case "job_late":
      if (!notification.payload.dueAt) {
        return intl.formatMessage(inboxBellMessages.dueRemoved);
      }
      if (notification.type === "job_due_changed") {
        return formatNewDueDate(
          notification.payload.dueAt,
          notification.payload.previousDueAt,
          intl,
        );
      }
      return intl.formatMessage(
        notification.type === "job_due_soon"
          ? inboxNotificationsMessages.jobDueSoon
          : notification.type === "job_late"
            ? inboxNotificationsMessages.jobLate
            : inboxNotificationsMessages.jobOverdue,
        {
          actor: actorName,
          dueAt: formatDayAndTime(notification.payload.dueAt, intl),
        },
      );
    case "sent_back":
      return notificationSecondaryText(
        notification.payload.commentExcerpt,
        intl.formatMessage(inboxNotificationsMessages.stringSentBack, {
          actor: actorName,
          key: notification.payload.issueTitle,
        }),
      );
    case "source_changed":
      return intl.formatMessage(inboxBellMessages.sourceChanged, {
        count: notification.payload.stringCount ?? 1,
      });
    case "query_answered":
      return notificationSecondaryText(
        notification.payload.commentExcerpt,
        intl.formatMessage(inboxNotificationsMessages.queryAnswered, { actor: actorName }),
      );
    case "glossary_proposal_approved":
    case "glossary_proposal_rejected":
      return glossaryProposalSummary(notification, intl);
    case "approval_requested":
    case "approval_due_soon":
      return approvalSummary(notification, intl);
    case "glossary_proposals_waiting":
      return intl.formatMessage(inboxBellMessages.termsWaiting, {
        count: notification.payload.proposalCount ?? 1,
      });
    case "run_failed":
      return intl.formatMessage(inboxBellMessages.runFailed);
    case "project_due_soon":
    case "project_overdue":
      return intl.formatMessage(
        notification.type === "project_due_soon"
          ? inboxNotificationsMessages.projectDueSummary
          : inboxNotificationsMessages.projectOverdueSummary,
        {
          dueAt: formatDayAndTime(notification.payload.dueAt ?? "", intl),
          count: notification.payload.openJobCount ?? 1,
        },
      );
    case "ai_credit_low":
      return intl.formatMessage(inboxBellMessages.aiCreditLow);
    case "ai_credit_used_up":
      return intl.formatMessage(inboxBellMessages.aiCreditUsedUp);
    case "auto_topup_failed":
      return intl.formatMessage(inboxBellMessages.autoTopupFailed);
    case "plan_change_requested":
      return formatPlanRequested(notification, intl);
    case "webhook_stopped":
      return intl.formatMessage(inboxBellMessages.webhookStopped);
    case "content_sync_failed":
      return formatSyncFailed(notification.payload, intl);
    case "guideline_source_failed":
      return intl.formatMessage(inboxBellMessages.guidelineSourceFailed);
    // The comment alone would read as a new one.
    case "comment_resolved":
      return commentNotificationSentence(notification, actorName, intl);
    default:
      if (isStringComment(notification) || isJobComment(notification)) {
        return notificationSecondaryText(
          notification.payload.commentExcerpt,
          commentNotificationSentence(notification, actorName, intl),
        );
      }
      return notificationSecondaryText(
        notification.payload.commentExcerpt,
        intl.formatMessage(issueNotificationPreviewMessage(notification.type), {
          actor: actorName,
          issueTitle: notification.payload.issueTitle,
        }),
      );
  }
}

/** Who wrote a comment on a string or a job, and where, without what they wrote. */
export function commentNotificationSentence(
  notification: InboxIssueNotification,
  actorName: string,
  intl: IntlShape,
): string {
  const { type, payload } = notification;
  if (isJobComment(notification)) {
    return intl.formatMessage(
      type === "mentioned"
        ? inboxNotificationsMessages.jobMentioned
        : inboxNotificationsMessages.jobComment,
      { actor: actorName, job: payload.issueTitle },
    );
  }
  return intl.formatMessage(
    type === "comment_resolved"
      ? inboxNotificationsMessages.stringCommentsResolved
      : type === "mentioned"
        ? inboxNotificationsMessages.stringMentioned
        : inboxNotificationsMessages.stringComment,
    { actor: actorName, key: payload.issueTitle },
  );
}

function issueNotificationPreviewMessage(type: InboxIssueNotification["type"]): MessageDescriptor {
  switch (type) {
    case "assigned":
      return inboxNotificationsMessages.assigned;
    case "mentioned":
      return inboxNotificationsMessages.mentioned;
    case "comment":
      return inboxNotificationsMessages.comment;
    case "status_changed":
      return inboxNotificationsMessages.statusChanged;
    case "assignee_changed":
      return inboxNotificationsMessages.assigneeChanged;
    case "source_mistake_raised":
      return inboxNotificationsMessages.sourceMistakeRaised;
    default:
      return inboxNotificationsMessages.comment;
  }
}
