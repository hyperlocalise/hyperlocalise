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
import { calendarDaysBetween } from "@/lib/time-zone/calendar-day";

import {
  currentUpdateKind,
  isDueType,
  notificationNeedsReader,
} from "@/packages/inbox/following-updates/inbox-updates";

import type { Conversation } from "@/packages/inbox/following-conversations/conversation";

import type { InboxIndexItem } from "./inbox-list-filters";
import type { InboxIssueNotification } from "./inbox-notification";

/** Conversations and notifications, newest first. An approval request is both, and is listed once. */
export function buildInboxIndexItems(
  conversations: Conversation[],
  notifications: InboxIssueNotification[],
): InboxIndexItem[] {
  const notified = new Set(notifications.map(({ payload }) => payload.interactionId));
  const items: InboxIndexItem[] = [
    ...conversations
      .filter(({ id }) => !notified.has(id))
      .map((conversation) => ({
        kind: "conversation" as const,
        conversation,
        sortAt: conversation.lastMessageAt || conversation.createdAt,
      })),
    ...notifications.map((notification) => ({
      kind: "notification" as const,
      notification,
      sortAt: notification.createdAt,
    })),
  ];

  return items.toSorted((left, right) => {
    const byTime = right.sortAt.localeCompare(left.sortAt);
    if (byTime !== 0) {
      return byTime;
    }
    const leftId = left.kind === "conversation" ? left.conversation.id : left.notification.id;
    const rightId = right.kind === "conversation" ? right.conversation.id : right.notification.id;
    return rightId.localeCompare(leftId);
  });
}

/** One row of the inbox list: a conversation, or a notification with older ones about the same task. */
export type InboxListRow =
  | {
      kind: "conversation";
      conversation: Extract<InboxIndexItem, { kind: "conversation" }>["conversation"];
      sortAt: string;
    }
  | {
      kind: "notification";
      /** The newest notification in the group; the row shows and links to it. */
      notification: InboxIssueNotification;
      /** Older notifications about the same task, newest first. */
      earlier: InboxIssueNotification[];
      isUnread: boolean;
      sortAt: string;
    };

export type InboxListSectionId = "needsYou" | "today" | "yesterday" | "earlier";

export type InboxListSection = { id: InboxListSectionId; rows: InboxListRow[] };

/**
 * Collapses notifications about the same task into one row led by the newest. Expects items sorted
 * newest first, as `buildInboxIndexItems` returns them, and keeps that order.
 */
export function groupInboxIndexItems(items: InboxIndexItem[]): InboxListRow[] {
  const rows: InboxListRow[] = [];
  const rowByJobId = new Map<string, Extract<InboxListRow, { kind: "notification" }>>();

  for (const item of items) {
    if (item.kind === "conversation") {
      rows.push(item);
      continue;
    }
    const { notification } = item;
    const jobId = notification.jobId;
    const existing = jobId ? rowByJobId.get(jobId) : undefined;
    if (existing) {
      existing.earlier.push(notification);
      existing.isUnread ||= notification.readAt == null;
      continue;
    }
    const row: Extract<InboxListRow, { kind: "notification" }> = {
      kind: "notification",
      notification,
      earlier: [],
      isUnread: notification.readAt == null,
      sortAt: item.sortAt,
    };
    rows.push(row);
    if (jobId) {
      rowByJobId.set(jobId, row);
    }
  }
  return rows;
}

/** Every notification a row stands for, newest first. */
export function rowNotifications(row: InboxListRow): InboxIssueNotification[] {
  return row.kind === "notification" ? [row.notification, ...row.earlier] : [];
}

/**
 * Splits rows into the ones that wait for their reader, then Today, Yesterday and Earlier in
 * `timeZone`. Empty sections are left out. `justRead` holds notifications that keep their place
 * though they are read now, such as the open one.
 */
export function sectionInboxRows(
  rows: InboxListRow[],
  timeZone: string,
  { now = new Date(), justRead }: { now?: Date; justRead?: ReadonlySet<string> } = {},
): InboxListSection[] {
  const sections: Record<InboxListSectionId, InboxListRow[]> = {
    needsYou: [],
    today: [],
    yesterday: [],
    earlier: [],
  };

  for (const row of rows) {
    if (
      rowNotifications(row).some((notification) =>
        notificationNeedsReader(notification, now.getTime(), justRead),
      )
    ) {
      sections.needsYou.push(row);
      continue;
    }
    const daysAgo = Number.isNaN(Date.parse(row.sortAt))
      ? Infinity
      : calendarDaysBetween(row.sortAt, now, timeZone);
    if (daysAgo > 1) {
      sections.earlier.push(row);
    } else if (daysAgo === 1) {
      sections.yesterday.push(row);
    } else {
      sections.today.push(row);
    }
  }

  return (["needsYou", "today", "yesterday", "earlier"] as const)
    .filter((id) => sections[id].length > 0)
    .map((id) => ({ id, rows: sections[id] }));
}

/**
 * A notification with the news it has now. A task can be done, or due at another time, since it was
 * sent, and then a red "Overdue" is wrong. So is "Expires soon" once an approval was decided.
 */
export function notificationAsOfNow(
  notification: InboxIssueNotification,
  now: Date = new Date(),
): InboxIssueNotification {
  const { task, type } = notification;
  if (type === "approval_due_soon") {
    return currentUpdateKind(notification, now.getTime()) === "approvalWaiting"
      ? notification
      : { ...notification, type: "approval_requested" };
  }
  if (!task || !isDueType(type)) {
    return notification;
  }
  const kind = currentUpdateKind(notification, now.getTime());
  const payload = { ...notification.payload, dueAt: task.dueAt };
  switch (kind) {
    case "done":
      return { ...notification, payload, type: "job_completed" };
    case "cancelled":
      return { ...notification, payload, type: "job_cancelled" };
    case "overdue":
      return { ...notification, payload, type: "job_overdue" };
    case "late":
      return { ...notification, payload, type: "job_late" };
    case "dueSoon":
      return { ...notification, payload, type: "job_due_soon" };
    default:
      return { ...notification, payload, type: "job_due_changed" };
  }
}

/** Every loaded notification about the same task as `notification`, newest first, itself included. */
export function relatedJobNotifications(
  notifications: InboxIssueNotification[],
  notification: InboxIssueNotification,
): InboxIssueNotification[] {
  if (!notification.jobId) {
    return [notification];
  }
  return notifications
    .filter((candidate) => candidate.jobId === notification.jobId)
    .toSorted((left, right) => right.createdAt.localeCompare(left.createdAt));
}

/**
 * Drops a trailing locale suffix from a task title when the locales are shown as chips instead,
 * for example "Post-edit page.json (de-DE)" or "Translation task · de-DE, fr-FR".
 */
export function stripTitleLocaleSuffix(title: string, locales: string[]): string {
  if (locales.length === 0) {
    return title;
  }
  const joined = locales
    .map((locale) => locale.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(",\\s*");
  const stripped = title.replace(
    new RegExp(`\\s*(?:\\((?:${joined})\\)|·\\s*(?:${joined}))$`, "i"),
    "",
  );
  return stripped.trim() || title;
}
