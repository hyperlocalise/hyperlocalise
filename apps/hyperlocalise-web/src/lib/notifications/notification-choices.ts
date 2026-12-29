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
import type {
  IssueNotificationType,
  NotificationGroup,
  ProjectNotificationLevel,
} from "@/lib/database/schema/issue-sheet";

/**
 * The group each type is chosen by. go-svc hides notifications from the Inbox by the same list
 * (`notification-choices.go`), and a test beside this file compares the two.
 */
export const NOTIFICATION_TYPE_GROUPS: Record<IssueNotificationType, NotificationGroup> = {
  job_assigned: "tasks",
  job_ready_for_review: "tasks",
  job_opened: "tasks",
  job_unclaimed: "tasks",
  job_declined: "tasks",
  job_completed: "tasks",
  job_cancelled: "tasks",
  job_due_soon: "tasks",
  job_overdue: "tasks",
  job_due_changed: "tasks",
  job_marked_urgent: "tasks",
  job_late: "tasks",
  job_failed: "tasks",
  sent_back: "tasks",
  source_changed: "tasks",
  approval_requested: "tasks",
  approval_due_soon: "tasks",
  job_available: "claimable",
  mentioned: "mentions",
  comment: "mentions",
  comment_resolved: "mentions",
  assigned: "queries",
  assignee_changed: "queries",
  status_changed: "queries",
  source_mistake_raised: "queries",
  query_answered: "queries",
  qa_errors_increased: "qa",
  qa_scan_failed: "qa",
  glossary_proposal_approved: "glossaries",
  glossary_proposal_rejected: "glossaries",
  glossary_proposals_waiting: "glossaries",
  guideline_source_failed: "glossaries",
  project_due_soon: "projects",
  project_overdue: "projects",
  run_failed: "workspace",
  ai_credit_low: "workspace",
  ai_credit_used_up: "workspace",
  auto_topup_failed: "workspace",
  plan_change_requested: "workspace",
  webhook_stopped: "workspace",
  content_sync_failed: "workspace",
};

/** What still comes from a project set to "Mentions only": mentions, and work given to the reader. */
export const PERSONAL_NOTIFICATION_TYPES: ReadonlySet<IssueNotificationType> = new Set([
  "mentioned",
  "assigned",
  "job_assigned",
  "job_ready_for_review",
  "job_opened",
  "job_due_soon",
  "job_overdue",
  "job_due_changed",
  "job_marked_urgent",
  "sent_back",
  "approval_requested",
  "approval_due_soon",
]);

/** Whether someone's choices let a notification through to one channel. */
export function letsNotificationThrough(
  type: IssueNotificationType,
  choices: {
    /** The groups that are off for the channel. */
    off: readonly NotificationGroup[];
    /** The level of the notification's project, when it has one that is not "All". */
    projectLevel?: ProjectNotificationLevel | null;
  },
): boolean {
  if (choices.off.includes(NOTIFICATION_TYPE_GROUPS[type])) return false;
  if (choices.projectLevel === "muted") return false;
  return choices.projectLevel !== "mentions" || PERSONAL_NOTIFICATION_TYPES.has(type);
}
