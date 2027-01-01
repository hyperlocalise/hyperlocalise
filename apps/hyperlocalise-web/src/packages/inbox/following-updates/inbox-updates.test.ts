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
import { describe, expect, it } from "vite-plus/test";

import {
  arrangeInboxUpdates,
  isJobComment,
  isStringComment,
  type InboxNotification,
} from "./inbox-updates";

const NOW = Date.parse("2026-12-24T12:00:00Z");
const hoursFromNow = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString();

function notification(
  id: string,
  type: string,
  overrides: Partial<Omit<InboxNotification, "task">> & {
    task?: Partial<NonNullable<InboxNotification["task"]>> | null;
  } = {},
): InboxNotification {
  const { task, ...rest } = overrides;
  return {
    id,
    projectId: "project_1",
    jobId: `job_${id}`,
    type,
    payload: { issueTitle: id },
    readAt: null,
    createdAt: hoursFromNow(-1),
    ...rest,
    task:
      task === null
        ? null
        : {
            title: null,
            status: "waiting_for_review",
            dueAt: null,
            targetLocales: ["fr-FR"],
            isReaders: true,
            ...task,
          },
  };
}

/** Each section as "id kind", in order. */
function arrange(...notifications: InboxNotification[]) {
  const { needsYou, replies, news } = arrangeInboxUpdates(notifications, NOW);
  const names = (updates: typeof news) => updates.map(({ id, kind }) => `${id} ${kind}`);
  return { needsYou: names(needsYou), replies: names(replies), news: names(news) };
}

type CommentCase = [
  type: string,
  about: Pick<InboxNotification, "jobId" | "translationCommentId"> & {
    payload?: Partial<InboxNotification["payload"]>;
  },
  expected: boolean,
];

describe("isStringComment", () => {
  it.each<CommentCase>([
    ["comment", { jobId: null, translationCommentId: "comment_1" }, true],
    ["comment", { jobId: "job_1", payload: { externalStringId: "key_1" } }, true],
    ["mentioned", { jobId: "job_1", payload: { translationKeyId: "key_1" } }, true],
    ["comment_resolved", { jobId: "job_1", payload: { externalStringId: "key_1" } }, true],
    ["comment", { jobId: "job_1" }, false],
    ["comment", { jobId: null }, false],
    ["job_assigned", { jobId: "job_1" }, false],
  ])("%s with %j: %s", (type, { payload, ...about }, expected) => {
    const given = { type, ...about, payload: { issueTitle: "Title", ...payload } };
    expect(isStringComment(given)).toBe(expected);
  });
});

describe("isJobComment", () => {
  it.each<CommentCase>([
    ["comment", { jobId: "job_1" }, true],
    ["mentioned", { jobId: "job_1" }, true],
    ["comment", { jobId: "job_1", payload: { externalStringId: "key_1" } }, false],
    ["comment", { jobId: null }, false],
    ["job_assigned", { jobId: "job_1" }, false],
  ])("%s with %j: %s", (type, { payload, ...about }, expected) => {
    const given = { type, ...about, payload: { issueTitle: "Title", ...payload } };
    expect(isJobComment(given)).toBe(expected);
  });
});

describe("arrangeInboxUpdates", () => {
  it("puts late work first, then strings sent back, then work due soon", () => {
    expect(
      arrange(
        notification("given", "job_assigned"),
        notification("soon", "job_due_soon", { task: { dueAt: hoursFromNow(3) } }),
        notification("back", "sent_back", { needsFix: true }),
        notification("late", "job_overdue", { task: { dueAt: hoursFromNow(-2) } }),
        notification("later", "job_overdue", { task: { dueAt: hoursFromNow(-30) } }),
        notification("reply", "query_answered"),
      ),
    ).toEqual({
      needsYou: ["later overdue", "late overdue", "back sentBack", "soon dueSoon"],
      replies: ["reply answered"],
      news: ["given assigned"],
    });
  });

  it("asks for an approval until it is decided or expires, read or not", () => {
    const approval = (
      id: string,
      status: NonNullable<InboxNotification["approval"]>["status"],
      hours: number,
    ) =>
      notification(id, id === "soon" ? "approval_due_soon" : "approval_requested", {
        jobId: null,
        task: null,
        payload: { issueTitle: id, dueAt: hoursFromNow(hours) },
        approval: { status },
        readAt: hoursFromNow(-1),
      });
    expect(
      arrange(
        approval("later", "pending", 20),
        approval("soon", "pending", 2),
        approval("yes", "approved", 2),
        approval("gone", "pending", -1),
        approval("off", "cancelled", 2),
      ),
    ).toEqual({
      needsYou: ["soon approvalWaiting", "later approvalWaiting"],
      replies: [],
      news: ["yes approved", "gone approvalExpired", "off approvalCancelled"],
    });
  });

  it("stops asking for work that is done, fixed, cancelled or due later", () => {
    expect(
      arrange(
        notification("done", "job_overdue", { task: { status: "succeeded" } }),
        notification("off", "job_due_soon", { task: { status: "cancelled" } }),
        notification("moved", "job_overdue", { task: { dueAt: hoursFromNow(72) } }),
        notification("undated", "job_due_soon"),
        notification("fixed", "sent_back", { needsFix: false }),
        notification("mine", "job_available"),
      ),
    ).toEqual({
      needsYou: [],
      replies: [],
      news: [
        "done done",
        "off cancelled",
        "moved dueLater",
        "undated dueLater",
        "fixed changedSince",
        "mine claimed",
      ],
    });
  });

  it("says a task is overdue once its date has passed", () => {
    expect(
      arrange(notification("a", "job_due_soon", { task: { dueAt: hoursFromNow(-1) } })).needsYou,
    ).toEqual(["a overdue"]);
  });

  it("shows one due date update per task, which stands for the older ones", () => {
    const task = { dueAt: hoursFromNow(-1) };
    const { needsYou } = arrangeInboxUpdates(
      [
        notification("overdue", "job_overdue", { jobId: "job", task, readAt: hoursFromNow(0) }),
        notification("soon", "job_due_soon", { jobId: "job", task }),
      ],
      NOW,
    );
    expect(needsYou).toHaveLength(1);
    expect(needsYou[0]).toMatchObject({ notificationIds: ["overdue", "soon"], unread: true });
  });

  it("opens nothing once the task has ended", () => {
    const { replies } = arrangeInboxUpdates(
      [
        notification("open", "query_answered"),
        notification("ended", "query_answered", { task: { status: "succeeded" } }),
      ],
      NOW,
    );
    expect(replies.map(({ opens }) => opens)).toEqual([true, false]);
  });

  it("goes by the kind of update when the server does not send the task", () => {
    expect(
      arrange(
        notification("late", "job_overdue", { task: null }),
        notification("back", "sent_back", { task: null }),
        notification("off", "job_cancelled", { task: null }),
      ),
    ).toEqual({
      needsYou: ["late overdue", "back sentBack"],
      replies: [],
      news: ["off cancelled"],
    });
  });

  it("keeps what tells nothing about its state until it is read", () => {
    const mention = notification("hello", "mentioned", { jobId: null, task: null });
    const declined = notification("no", "job_declined", { readAt: hoursFromNow(0) });
    expect(arrange(mention, declined)).toEqual({
      needsYou: ["hello mentioned"],
      replies: [],
      news: ["no declined"],
    });
    const read = { ...mention, readAt: hoursFromNow(0) };
    expect(arrange(read).replies).toEqual(["hello mentioned"]);
    // Read a moment ago, it doesn't move from under the pointer.
    expect(arrangeInboxUpdates([read], NOW, new Set(["hello"])).needsYou).toHaveLength(1);
  });

  it("asks nothing about a late task that someone else has now", () => {
    expect(
      arrange(
        notification("given-away", "job_overdue", {
          task: { dueAt: hoursFromNow(-2), isReaders: false },
        }),
      ),
    ).toEqual({ needsYou: [], replies: [], news: ["given-away overdue"] });
  });

  it("asks the maker to chase late work and failed jobs until they have read about it", () => {
    const theirs = { dueAt: hoursFromNow(-2), isReaders: false };
    const read = { readAt: hoursFromNow(0) };
    expect(
      arrange(
        notification("fell", "job_failed", { task: { status: "failed", isReaders: false } }),
        notification("late", "job_late", { task: theirs }),
        notification("late-read", "job_late", { task: theirs, ...read }),
        notification("again", "job_failed", { task: { status: "running", isReaders: false } }),
        notification("worked", "job_failed", { task: { status: "succeeded" } }),
      ),
    ).toEqual({
      needsYou: ["late late", "fell failed"],
      replies: [],
      news: ["late-read late", "again restarted", "worked done"],
    });
  });

  it("asks for work when a new due date is close, and is news when it is not", () => {
    expect(
      arrange(
        notification("near", "job_due_changed", { task: { dueAt: hoursFromNow(5) } }),
        notification("far", "job_due_changed", { task: { dueAt: hoursFromNow(90) } }),
      ),
    ).toEqual({ needsYou: ["near dueSoon"], replies: [], news: ["far dueChanged"] });
  });

  it("asks about a project or the workspace until it is read, what is late first", () => {
    const about = (id: string, type: string, dueIn?: number, read = false) =>
      notification(id, type, {
        jobId: null,
        task: null,
        payload: { issueTitle: id, dueAt: dueIn === undefined ? null : hoursFromNow(dueIn) },
        readAt: read ? hoursFromNow(0) : null,
      });
    expect(
      arrange(
        about("low", "ai_credit_low"),
        about("soon", "project_due_soon", 50),
        about("sooner", "project_due_soon", 20),
        about("passed", "project_due_soon", -1),
        about("hook", "webhook_stopped"),
        about("sync", "content_sync_failed"),
        about("empty", "ai_credit_used_up"),
        about("topup", "auto_topup_failed"),
        about("late", "project_overdue", -30),
        about("known", "webhook_stopped", undefined, true),
      ),
    ).toEqual({
      needsYou: [
        "late projectOverdue",
        "passed projectOverdue",
        "empty aiCreditUsedUp",
        "topup autoTopupFailed",
        "sync contentSyncFailed",
        "hook webhookStopped",
        "sooner projectDueSoon",
        "soon projectDueSoon",
        "low aiCreditLow",
      ],
      replies: [],
      news: ["known webhookStopped"],
    });
  });
});
