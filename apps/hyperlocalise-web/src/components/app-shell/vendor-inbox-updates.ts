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

/** A task closes to a vendor once it has ended, and so do its strings. */
const ENDED = new Set(["succeeded", "failed", "cancelled"]);
const DAY_MS = 24 * 60 * 60 * 1000;

/** The fields of an Inbox notification a vendor's Inbox reads. go-svc limits vendors to their tasks. */
export type VendorNotification = {
  id: string;
  projectId: string;
  jobId?: string | null;
  type: string;
  payload: {
    issueTitle: string;
    commentExcerpt?: string;
    translationKeyId?: string;
    targetLocale?: string | null;
    dueAt?: string | null;
    targetLocales?: string[];
  };
  actor?: {
    userId: string;
    displayName: string;
    avatarUrl?: string | null;
    kind?: "user" | "agent";
  } | null;
  /** The task as it is now. Missing from a go-svc that does not send it yet. */
  task?: {
    title: string | null;
    status: string;
    dueAt: string | null;
    targetLocales: string[];
    /** The reader owns the task: they claimed it, or were given it. */
    isReaders: boolean;
  } | null;
  /** A string sent back still waits for its fix. Null for every other kind. */
  needsFix?: boolean | null;
  readAt: string | null;
  createdAt: string;
};

export type VendorUpdateKind =
  | "overdue"
  | "sentBack"
  | "dueSoon"
  | "dueLater"
  | "answered"
  | "assigned"
  | "claimed"
  | "readyForReview"
  | "opened"
  | "available"
  | "changedSince"
  | "done"
  | "cancelled";

export type VendorUpdate = {
  id: string;
  /** This update and the older ones it stands for, which are read together with it. */
  notificationIds: string[];
  notification: VendorNotification;
  kind: VendorUpdateKind;
  dueAt: string | null;
  unread: boolean;
  /** Whether there is still a page to open. */
  opens: boolean;
};

export type VendorUpdateSection = "needsYou" | "answers" | "tasks";

const KIND_BY_TYPE: Record<string, VendorUpdateKind | undefined> = {
  job_assigned: "assigned",
  job_ready_for_review: "readyForReview",
  job_opened: "opened",
  job_available: "available",
  job_cancelled: "cancelled",
  sent_back: "sentBack",
  query_answered: "answered",
  job_due_soon: "dueSoon",
  job_overdue: "overdue",
};

const isDueType = (type: string) => type === "job_due_soon" || type === "job_overdue";

/**
 * What an update says now. A task can be done, or due later, since the update was sent, and then it
 * must not ask for work again.
 */
function currentKind(
  notification: VendorNotification,
  dueAt: string | null,
  now: number,
): VendorUpdateKind | undefined {
  const { type, task, needsFix } = notification;
  const kind = KIND_BY_TYPE[type];
  if (type === "query_answered") return kind;
  if (type === "sent_back") {
    return needsFix === false || (task && ENDED.has(task.status)) ? "changedSince" : kind;
  }
  if (!task) return kind;
  if (task.status === "cancelled") return "cancelled";
  if (task.status === "succeeded") return "done";
  if (isDueType(type)) {
    if (!dueAt) return "dueLater";
    const left = Date.parse(dueAt) - now;
    if (left < 0) return "overdue";
    return left <= DAY_MS ? "dueSoon" : "dueLater";
  }
  if (type === "job_available" && task.isReaders) return "claimed";
  return kind;
}

/** Late first, then what someone handed back, then what is about to be late. */
const NEEDS_YOU: readonly VendorUpdateKind[] = ["overdue", "sentBack", "dueSoon"];

/**
 * A vendor's updates by what they have to do about them: the work that waits for them, answers to
 * their queries, and news about their tasks. A task has one update about its due date, the newest.
 */
export function arrangeVendorUpdates(
  notifications: readonly VendorNotification[],
  now: number,
): Record<VendorUpdateSection, VendorUpdate[]> {
  const sections: Record<VendorUpdateSection, VendorUpdate[]> = {
    needsYou: [],
    answers: [],
    tasks: [],
  };
  const dueByTask = new Map<string, VendorUpdate>();

  for (const notification of notifications) {
    const { type, jobId, task, payload } = notification;
    if (isDueType(type) && jobId) {
      const newer = dueByTask.get(jobId);
      if (newer) {
        newer.notificationIds.push(notification.id);
        newer.unread ||= !notification.readAt;
        continue;
      }
    }
    const dueAt = task ? task.dueAt : (payload.dueAt ?? null);
    const kind = currentKind(notification, dueAt, now);
    if (!kind) continue;
    const update: VendorUpdate = {
      id: notification.id,
      notificationIds: [notification.id],
      notification,
      kind,
      dueAt,
      unread: !notification.readAt,
      opens: task ? !ENDED.has(task.status) : kind !== "cancelled",
    };
    if (isDueType(type) && jobId) dueByTask.set(jobId, update);
    if (NEEDS_YOU.includes(kind)) sections.needsYou.push(update);
    else if (kind === "answered") sections.answers.push(update);
    else sections.tasks.push(update);
  }

  const dueTime = (update: VendorUpdate) => (update.dueAt ? Date.parse(update.dueAt) : 0);
  sections.needsYou.sort((a, b) => {
    const byKind = NEEDS_YOU.indexOf(a.kind) - NEEDS_YOU.indexOf(b.kind);
    if (byKind !== 0) return byKind;
    // Strings sent back keep the order they came in, newest first.
    return a.kind === "sentBack" ? 0 : dueTime(a) - dueTime(b);
  });
  return sections;
}
