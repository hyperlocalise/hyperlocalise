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

import type { InboxIndexItem } from "./inbox-list-filters";
import type { InboxIssueNotification } from "./inbox-notifications-api";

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

export type InboxListSectionId = "attention" | "today" | "yesterday" | "earlier";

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

/** Whether a row belongs in "Needs attention": an unread task whose latest news is that it is overdue. */
export function inboxRowNeedsAttention(row: InboxListRow): boolean {
  return row.kind === "notification" && row.isUnread && row.notification.type === "job_overdue";
}

/**
 * Splits rows into "Needs attention" first, then Today, Yesterday and Earlier in `timeZone`.
 * Empty sections are left out.
 */
export function sectionInboxRows(
  rows: InboxListRow[],
  timeZone: string,
  now: Date = new Date(),
): InboxListSection[] {
  const sections: Record<InboxListSectionId, InboxListRow[]> = {
    attention: [],
    today: [],
    yesterday: [],
    earlier: [],
  };

  for (const row of rows) {
    if (inboxRowNeedsAttention(row)) {
      sections.attention.push(row);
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

  return (["attention", "today", "yesterday", "earlier"] as const)
    .filter((id) => sections[id].length > 0)
    .map((id) => ({ id, rows: sections[id] }));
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
