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
import type { IssueNotificationType } from "@/lib/database/schema/issue-sheet";
import { arrangeInboxUpdates } from "@/packages/inbox/following-updates/inbox-updates";

import type { EmailNotificationItem } from "./issue-inbox-notifications-email";
import type { EmailIcon } from "./parts/email-icons";

/** The icon and color of each notification outside the app: those of its row in the Inbox. */
export const NOTIFICATION_ICONS: Record<IssueNotificationType, EmailIcon> = {
  job_assigned: "job-blue",
  job_ready_for_review: "review-amber",
  job_opened: "job-blue",
  job_available: "people-blue",
  job_unclaimed: "warning-amber",
  job_declined: "warning-amber",
  job_completed: "done-green",
  job_cancelled: "stopped-grey",
  job_due_soon: "calendar-amber",
  job_overdue: "overdue-red",
  job_due_changed: "calendar-blue",
  job_marked_urgent: "urgent-amber",
  job_late: "overdue-red",
  job_failed: "failed-red",
  sent_back: "back-amber",
  source_changed: "review-amber",
  approval_requested: "approval-blue",
  approval_due_soon: "calendar-amber",
  mentioned: "chat-blue",
  comment: "chat-grey",
  comment_resolved: "done-green",
  assigned: "user-blue",
  assignee_changed: "people-blue",
  status_changed: "flag-amber",
  source_mistake_raised: "warning-amber",
  query_answered: "query-green",
  qa_errors_increased: "warning-amber",
  qa_scan_failed: "warning-red",
  glossary_proposal_approved: "done-green",
  glossary_proposal_rejected: "failed-red",
  glossary_proposals_waiting: "review-amber",
  guideline_source_failed: "failed-red",
  project_due_soon: "calendar-amber",
  project_overdue: "overdue-red",
  run_failed: "failed-red",
  ai_credit_low: "coins-amber",
  ai_credit_used_up: "coins-red",
  auto_topup_failed: "coins-red",
  plan_change_requested: "billing-amber",
  webhook_stopped: "webhook-red",
  content_sync_failed: "sync-red",
};

const LATE_TYPES: ReadonlySet<IssueNotificationType> = new Set([
  "job_overdue",
  "job_late",
  "project_overdue",
]);

/**
 * Several notifications as the Inbox shows them: what waits for the reader first, the latest work on
 * top, then the rest from new to old. Only the newest update about a job's due date stays.
 */
export function arrangeNotifications(
  /** From old to new. */
  items: readonly EmailNotificationItem[],
  now: Date,
) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const { needsYou, replies, news } = arrangeInboxUpdates(
    items.toReversed().map((item) => ({
      id: item.id,
      projectId: "",
      jobId: item.subjectKind === "job" ? item.groupKey : null,
      type: item.type,
      payload: { issueTitle: item.issueTitle, dueAt: item.dueAt },
      readAt: null,
      createdAt: "",
    })),
    now.getTime(),
  );
  const itemsOf = (updates: typeof news) => updates.map(({ id }) => byId.get(id)!);
  const waiting = itemsOf(needsYou);
  return {
    needsYou: waiting,
    other: itemsOf([...replies, ...news]),
    late: waiting.filter(({ type }) => LATE_TYPES.has(type)).length,
  };
}

/** Whether its date is when something is due, and not an update that has nothing to do with it. */
const HAS_DUE_DATE: ReadonlySet<IssueNotificationType> = new Set([
  "job_assigned",
  "job_ready_for_review",
  "job_opened",
  "job_available",
  "job_unclaimed",
  "job_due_soon",
  "job_overdue",
  "job_due_changed",
  "job_marked_urgent",
  "job_late",
  "approval_requested",
  "approval_due_soon",
  "project_due_soon",
  "project_overdue",
]);

export function showsDueDate({ type, dueAt }: EmailNotificationItem): boolean {
  return Boolean(dueAt) && HAS_DUE_DATE.has(type);
}

/** How many languages an update among others names before "14 more". */
export const LANGUAGES_IN_LIST = 2;

/** The languages to name, and how many are left. One more is named rather than "1 more". */
export function visibleLanguages({ targetLocales = [] }: EmailNotificationItem, limit: number) {
  const shown = targetLocales.length <= limit + 1 ? targetLocales : targetLocales.slice(0, limit);
  return { shown, hidden: targetLocales.length - shown.length };
}
