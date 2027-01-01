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

/** A task asks for nothing once it has ended. It closes to vendors then, and so do its strings. */
const ENDED = new Set(["succeeded", "failed", "cancelled"]);
const DAY_MS = 24 * 60 * 60 * 1000;

/** The fields of a notification the bell reads. go-svc limits vendors to their own tasks. */
export type InboxNotification = {
  id: string;
  projectId: string;
  jobId?: string | null;
  translationCommentId?: string | null;
  glossaryId?: string | null;
  type: string;
  payload: {
    issueTitle: string;
    planFeatureId?: string;
    commentExcerpt?: string;
    translationKeyId?: string;
    externalStringId?: string;
    targetLocale?: string | null;
    dueAt?: string | null;
    /** An approval request: the conversation it is answered in. */
    interactionId?: string;
    /** A new due date: the one the reader was last told. */
    previousDueAt?: string | null;
    urgent?: boolean;
    urgentFiles?: { id: string; path: string }[];
    targetLocales?: string[];
    errorsChange?: number;
    /** Changed source text: how many strings need another look, in which files. */
    stringCount?: number;
    sourcePaths?: string[];
    branch?: string;
    /** `content_sync_failed`: the sync, and the service it reads from. */
    contentSyncId?: string;
    syncProvider?: string;
    /** `project_due_soon` and `project_overdue`: jobs that are not done yet. */
    openJobCount?: number;
    /** A failed run, and the workflow or automation it is of. */
    /** `guideline_source_failed`: the guideline. */
    guidelineDocumentId?: string;
    visualWorkflowId?: string;
    automationId?: string;
    runId?: string;
    errorMessage?: string;
    declineReason?: string;
    glossaryName?: string;
    proposalCount?: number;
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
  /** What became of an approval request. Null for every other kind, and from an older go-svc. */
  approval?: {
    status: "pending" | "approved" | "rejected" | "changes_requested" | "timed_out" | "cancelled";
  } | null;
  /** A string sent back still waits for its fix. Null for every other kind. */
  needsFix?: boolean | null;
  readAt: string | null;
  createdAt: string;
};

export type InboxUpdateKind =
  | "overdue"
  | "late"
  | "failed"
  | "restarted"
  | "sentBack"
  | "sourceChanged"
  | "dueSoon"
  | "dueLater"
  | "dueChanged"
  | "urgent"
  | "answered"
  | "assigned"
  | "claimed"
  | "readyForReview"
  | "opened"
  | "available"
  | "changedSince"
  | "done"
  | "cancelled"
  | "unclaimed"
  | "declined"
  | "mentioned"
  | "commented"
  | "commentsResolved"
  | "queryAssigned"
  | "statusChanged"
  | "assigneeChanged"
  | "sourceMistake"
  | "qaErrors"
  | "qaFailed"
  | "termApproved"
  | "termRejected"
  | "termsWaiting"
  | "approvalWaiting"
  | "approved"
  | "rejected"
  | "changesRequested"
  | "approvalExpired"
  | "approvalCancelled"
  | "runFailed"
  | "guidelineSourceFailed"
  | "projectDueSoon"
  | "projectOverdue"
  | "aiCreditLow"
  | "aiCreditUsedUp"
  | "autoTopupFailed"
  | "planRequested"
  | "webhookStopped"
  | "contentSyncFailed";

export type InboxUpdate = {
  id: string;
  /** This update and the older ones it stands for, which are read together with it. */
  notificationIds: string[];
  notification: InboxNotification;
  kind: InboxUpdateKind;
  dueAt: string | null;
  unread: boolean;
  /** Whether a vendor still has a page to open. Members always do. */
  opens: boolean;
};

/** "Needs you" is one view of the Inbox. The other two share the view "Other". */
export type InboxUpdateSection = "needsYou" | "replies" | "news";

const KIND_BY_TYPE: Record<string, InboxUpdateKind | undefined> = {
  job_assigned: "assigned",
  job_ready_for_review: "readyForReview",
  job_opened: "opened",
  job_available: "available",
  job_cancelled: "cancelled",
  sent_back: "sentBack",
  source_changed: "sourceChanged",
  query_answered: "answered",
  job_due_soon: "dueSoon",
  job_overdue: "overdue",
  job_due_changed: "dueChanged",
  job_marked_urgent: "urgent",
  job_late: "late",
  job_failed: "failed",
  job_unclaimed: "unclaimed",
  job_declined: "declined",
  job_completed: "done",
  mentioned: "mentioned",
  comment: "commented",
  comment_resolved: "commentsResolved",
  assigned: "queryAssigned",
  status_changed: "statusChanged",
  assignee_changed: "assigneeChanged",
  source_mistake_raised: "sourceMistake",
  qa_errors_increased: "qaErrors",
  qa_scan_failed: "qaFailed",
  glossary_proposal_approved: "termApproved",
  glossary_proposal_rejected: "termRejected",
  glossary_proposals_waiting: "termsWaiting",
  approval_requested: "approvalWaiting",
  approval_due_soon: "approvalWaiting",
  run_failed: "runFailed",
  guideline_source_failed: "guidelineSourceFailed",
  project_due_soon: "projectDueSoon",
  project_overdue: "projectOverdue",
  ai_credit_low: "aiCreditLow",
  ai_credit_used_up: "aiCreditUsedUp",
  auto_topup_failed: "autoTopupFailed",
  plan_change_requested: "planRequested",
  webhook_stopped: "webhookStopped",
  content_sync_failed: "contentSyncFailed",
};

export type ApprovalStatus = NonNullable<InboxNotification["approval"]>["status"];

const KIND_BY_APPROVAL: Record<ApprovalStatus, InboxUpdateKind> = {
  pending: "approvalWaiting",
  approved: "approved",
  rejected: "rejected",
  changes_requested: "changesRequested",
  timed_out: "approvalExpired",
  cancelled: "approvalCancelled",
};

/** News about words, which stays what it is when the task it came from moves on. */
const ABOUT_WORDS = new Set(["query_answered", "mentioned", "comment", "comment_resolved"]);

const COMMENT_TYPES = new Set(["comment", "comment_resolved", "mentioned"]);

/**
 * A comment on a string, or a mention in one. For someone who reaches the string only through their
 * task it is about that task. A comment on a query is about neither.
 */
export function isStringComment({
  type,
  jobId,
  translationCommentId,
  payload,
}: Pick<InboxNotification, "type" | "jobId" | "translationCommentId" | "payload">): boolean {
  if (translationCommentId) return true;
  return Boolean(
    jobId &&
    COMMENT_TYPES.has(type) &&
    (payload.translationKeyId || payload.externalStringId !== undefined),
  );
}

/** A comment on a job itself, or a mention in one. It names no string. */
export function isJobComment(
  notification: Pick<InboxNotification, "type" | "jobId" | "translationCommentId" | "payload">,
): boolean {
  return Boolean(
    notification.jobId && COMMENT_TYPES.has(notification.type) && !isStringComment(notification),
  );
}

const DUE_TYPES = new Set(["job_due_soon", "job_overdue", "job_due_changed", "job_late"]);
/** Whether a notification is about when its task is due. Only the newest of a task matters. */
export const isDueType = (type: string) => DUE_TYPES.has(type);

/** What became of an approval request by `now`: the list can be older than its deadline. */
export function approvalStatus(
  { approval, payload }: InboxNotification,
  now: number,
): ApprovalStatus {
  const status = approval?.status ?? "pending";
  const expired = payload.dueAt && Date.parse(payload.dueAt) <= now;
  return status === "pending" && expired ? "timed_out" : status;
}

/**
 * What an update says now. A task can be done, or due later, since the update was sent, and then it
 * must not ask for work again.
 */
export function currentUpdateKind(
  notification: InboxNotification,
  now: number,
): InboxUpdateKind | undefined {
  const { type, task, needsFix } = notification;
  const kind = KIND_BY_TYPE[type];
  if (kind === "approvalWaiting") return KIND_BY_APPROVAL[approvalStatus(notification, now)];
  if (ABOUT_WORDS.has(type)) return kind;
  if (kind === "projectDueSoon") {
    const { dueAt } = notification.payload;
    return dueAt && Date.parse(dueAt) <= now ? "projectOverdue" : kind;
  }
  if (type === "sent_back") {
    return needsFix === false || (task && ENDED.has(task.status)) ? "changedSince" : kind;
  }
  if (!task) return kind;
  if (task.status === "cancelled") return "cancelled";
  if (task.status === "succeeded") return "done";
  if (isDueType(type)) {
    const { dueAt } = task;
    if (!dueAt) return "dueLater";
    const left = Date.parse(dueAt) - now;
    // Someone else's task that is late is for its maker to chase, not to do.
    if (left < 0) return type === "job_late" && !task.isReaders ? "late" : "overdue";
    if (left <= DAY_MS) return "dueSoon";
    return type === "job_due_changed" ? "dueChanged" : "dueLater";
  }
  if (type === "job_failed" && task.status !== "failed") return "restarted";
  if ((type === "job_available" || type === "job_unclaimed") && task.isReaders) return "claimed";
  return kind;
}

/** Late first, then what a manager marked as urgent, what someone handed back or a workflow waits for, then what is about to be late. */
const NEEDS_YOU: readonly InboxUpdateKind[] = [
  "overdue",
  "projectOverdue",
  "aiCreditUsedUp",
  "autoTopupFailed",
  "urgent",
  "sentBack",
  "sourceChanged",
  "approvalWaiting",
  "late",
  "failed",
  "runFailed",
  "guidelineSourceFailed",
  "contentSyncFailed",
  "webhookStopped",
  "declined",
  "unclaimed",
  "dueSoon",
  "projectDueSoon",
  "aiCreditLow",
  "planRequested",
  "mentioned",
  "termsWaiting",
];
/** Nothing tells whether these were dealt with, so they ask only until they are read. */
const UNTIL_READ: ReadonlySet<InboxUpdateKind> = new Set([
  "late",
  "failed",
  "runFailed",
  "guidelineSourceFailed",
  "declined",
  "unclaimed",
  "mentioned",
  "sourceChanged",
  "urgent",
  "termsWaiting",
  "projectDueSoon",
  "projectOverdue",
  "aiCreditLow",
  "aiCreditUsedUp",
  "autoTopupFailed",
  "planRequested",
  "webhookStopped",
  "contentSyncFailed",
]);
const REPLIES: ReadonlySet<InboxUpdateKind> = new Set([
  "answered",
  "mentioned",
  "commented",
  "commentsResolved",
]);

const NONE: ReadonlySet<string> = new Set();

/**
 * Whether a notification still waits for its reader to do something. `justRead` holds the ones they
 * read a moment ago, which stay in place until they look away.
 */
export function notificationNeedsReader(
  notification: InboxNotification,
  now: number,
  justRead: ReadonlySet<string> = NONE,
): boolean {
  const kind = currentUpdateKind(notification, now);
  if (!kind || !NEEDS_YOU.includes(kind)) return false;
  if (UNTIL_READ.has(kind)) return !notification.readAt || justRead.has(notification.id);
  // Due dates are the business of whoever has the task now.
  return kind === "sentBack" || (notification.task?.isReaders ?? true);
}

/**
 * Updates by what their reader has to do about them: the work that waits for them, answers and
 * comments, and other news. A task has one update about its due date, the newest.
 */
export function arrangeInboxUpdates(
  notifications: readonly InboxNotification[],
  now: number,
  justRead: ReadonlySet<string> = NONE,
): Record<InboxUpdateSection, InboxUpdate[]> {
  const sections: Record<InboxUpdateSection, InboxUpdate[]> = {
    needsYou: [],
    replies: [],
    news: [],
  };
  const dueByTask = new Map<string, InboxUpdate>();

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
    const kind = currentUpdateKind(notification, now);
    if (!kind) continue;
    const update: InboxUpdate = {
      id: notification.id,
      notificationIds: [notification.id],
      notification,
      kind,
      dueAt: task ? task.dueAt : (payload.dueAt ?? null),
      unread: !notification.readAt,
      opens: task ? !ENDED.has(task.status) : kind !== "cancelled",
    };
    if (isDueType(type) && jobId) dueByTask.set(jobId, update);
    if (notificationNeedsReader(notification, now, justRead)) sections.needsYou.push(update);
    else if (REPLIES.has(kind)) sections.replies.push(update);
    else sections.news.push(update);
  }

  const byDueDate = ({ notification: { type }, kind }: InboxUpdate) =>
    isDueType(type) ||
    kind === "approvalWaiting" ||
    kind === "projectDueSoon" ||
    kind === "projectOverdue";
  const dueTime = (update: InboxUpdate) => (update.dueAt ? Date.parse(update.dueAt) : 0);
  sections.needsYou.sort((a, b) => {
    const byKind = NEEDS_YOU.indexOf(a.kind) - NEEDS_YOU.indexOf(b.kind);
    if (byKind !== 0) return byKind;
    // The rest keep the order they came in, newest first.
    return byDueDate(a) ? dueTime(a) - dueTime(b) : 0;
  });
  return sections;
}
