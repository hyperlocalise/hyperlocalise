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
import type { InboxIssueNotification } from "./inbox-notification";
import type { Conversation } from "@/packages/inbox/following-conversations/conversation";

export const INBOX_READ_FILTERS = ["all", "unread", "read"] as const;

export type InboxReadFilter = (typeof INBOX_READ_FILTERS)[number];

export const INBOX_PRIORITY_FILTERS = ["all", "P0", "P1", "P2", "none"] as const;

export type InboxPriorityFilter = (typeof INBOX_PRIORITY_FILTERS)[number];

export const INBOX_TYPE_FILTERS = [
  "all",
  "conversations",
  "chat_ui",
  "email_agent",
  "github_agent",
  "slack_agent",
  "web_chat",
  "notifications",
  "mentions",
  "tasks",
  "queries",
  "qa",
  "glossary",
  "guidelines",
  "approvals",
  "automations",
  "workspace",
] as const;

export type InboxTypeFilter = (typeof INBOX_TYPE_FILTERS)[number];

export const INBOX_CONVERSATION_TYPE_FILTERS = [
  "conversations",
  "chat_ui",
  "email_agent",
  "github_agent",
  "slack_agent",
  "web_chat",
] as const satisfies readonly InboxTypeFilter[];

export const INBOX_NOTIFICATION_TYPE_FILTERS = [
  "notifications",
  "mentions",
  "tasks",
  "queries",
  "qa",
  "glossary",
  "guidelines",
  "approvals",
  "automations",
  "workspace",
] as const satisfies readonly InboxTypeFilter[];

const FILTER_BY_NOTIFICATION_TYPE: Record<InboxIssueNotification["type"], InboxTypeFilter> = {
  mentioned: "mentions",
  comment: "mentions",
  comment_resolved: "mentions",
  job_assigned: "tasks",
  job_ready_for_review: "tasks",
  job_opened: "tasks",
  job_available: "tasks",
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
  assigned: "queries",
  status_changed: "queries",
  assignee_changed: "queries",
  source_mistake_raised: "queries",
  query_answered: "queries",
  qa_errors_increased: "qa",
  qa_scan_failed: "qa",
  glossary_proposal_approved: "glossary",
  glossary_proposal_rejected: "glossary",
  glossary_proposals_waiting: "glossary",
  approval_requested: "approvals",
  approval_due_soon: "approvals",
  run_failed: "automations",
  guideline_source_failed: "guidelines",
  project_due_soon: "tasks",
  project_overdue: "tasks",
  ai_credit_low: "workspace",
  ai_credit_used_up: "workspace",
  auto_topup_failed: "workspace",
  plan_change_requested: "workspace",
  webhook_stopped: "workspace",
  content_sync_failed: "workspace",
};

export type InboxIndexItem =
  | { kind: "conversation"; conversation: Conversation; sortAt: string }
  | { kind: "notification"; notification: InboxIssueNotification; sortAt: string };

export type InboxListFilters = {
  priority: InboxPriorityFilter;
  read: InboxReadFilter;
  type: InboxTypeFilter;
};

export const DEFAULT_INBOX_LIST_FILTERS: InboxListFilters = {
  priority: "all",
  read: "all",
  type: "all",
};

export function isInboxListFiltersActive(filters: InboxListFilters): boolean {
  return filters.priority !== "all" || filters.read !== "all" || filters.type !== "all";
}

export function inboxItemMatchesReadFilter(item: InboxIndexItem, read: InboxReadFilter): boolean {
  if (read === "all") {
    return true;
  }
  if (item.kind === "conversation") {
    return read === "read";
  }
  const isUnread = item.notification.readAt == null;
  return read === "unread" ? isUnread : !isUnread;
}

export function inboxItemMatchesTypeFilter(item: InboxIndexItem, type: InboxTypeFilter): boolean {
  if (type === "all") {
    return true;
  }
  if (type === "conversations") {
    return item.kind === "conversation";
  }
  if (type === "notifications") {
    return item.kind === "notification";
  }
  if (item.kind === "conversation") {
    return item.conversation.source === type;
  }
  return FILTER_BY_NOTIFICATION_TYPE[item.notification.type] === type;
}

export function inboxItemMatchesPriorityFilter(
  item: InboxIndexItem,
  priority: InboxPriorityFilter,
): boolean {
  if (priority === "all") {
    return true;
  }
  if (item.kind === "conversation") {
    return false;
  }
  if (priority === "none") {
    return item.notification.priority === null;
  }
  return item.notification.priority === priority;
}

export function filterInboxIndexItems(
  items: InboxIndexItem[],
  filters: InboxListFilters,
): InboxIndexItem[] {
  if (!isInboxListFiltersActive(filters)) {
    return items;
  }
  return items.filter(
    (item) =>
      inboxItemMatchesPriorityFilter(item, filters.priority) &&
      inboxItemMatchesReadFilter(item, filters.read) &&
      inboxItemMatchesTypeFilter(item, filters.type),
  );
}
