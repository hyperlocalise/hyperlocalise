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
import { createIntl } from "react-intl";

import { getInboxJobDue } from "./inbox-job-due";
import { buildInboxIndexItems } from "./inbox-list";
import {
  groupInboxIndexItems,
  notificationAsOfNow,
  relatedJobNotifications,
  sectionInboxRows,
  stripTitleLocaleSuffix,
} from "./inbox-list-grouping";
import type { InboxIssueNotification } from "./inbox-notifications-api";

const intl = createIntl({ locale: "en-US", messages: {} });

function notification(
  overrides: Partial<InboxIssueNotification> & Pick<InboxIssueNotification, "id" | "createdAt">,
): InboxIssueNotification {
  return {
    organizationId: "org-1",
    projectId: "proj-1",
    issueId: null,
    jobId: null,
    priority: null,
    type: "job_assigned",
    payload: { issueTitle: "Post-edit page.json (de-DE)", projectId: "proj-1" },
    actor: null,
    readAt: null,
    ...overrides,
  };
}

describe("groupInboxIndexItems", () => {
  it("collapses notifications about one task into a row led by the newest", () => {
    const items = buildInboxIndexItems(
      [],
      [
        notification({
          id: "a",
          jobId: "job-1",
          type: "job_assigned",
          createdAt: "2026-12-04T10:00:00Z",
          readAt: "2026-12-04T11:00:00Z",
        }),
        notification({
          id: "b",
          jobId: "job-1",
          type: "job_overdue",
          createdAt: "2026-12-06T10:00:00Z",
          readAt: "2026-12-06T11:00:00Z",
        }),
        notification({
          id: "c",
          jobId: "job-1",
          type: "job_due_soon",
          createdAt: "2026-12-05T10:00:00Z",
        }),
        notification({
          id: "d",
          jobId: "job-2",
          createdAt: "2026-12-05T12:00:00Z",
          readAt: "2026-12-05T13:00:00Z",
        }),
        notification({
          id: "e",
          createdAt: "2026-12-03T12:00:00Z",
          readAt: "2026-12-03T13:00:00Z",
        }),
      ],
    );

    const rows = groupInboxIndexItems(items);

    expect(
      rows.map((row) => (row.kind === "notification" ? row.notification.id : row.conversation.id)),
    ).toEqual(["b", "d", "e"]);
    const first = rows[0];
    expect(first?.kind === "notification" && first.earlier.map((entry) => entry.id)).toEqual([
      "c",
      "a",
    ]);
    // An older unread update keeps the whole task unread.
    expect(first?.kind === "notification" && first.isUnread).toBe(true);
    expect(rows[1]?.kind === "notification" && rows[1].isUnread).toBe(false);
  });
});

describe("sectionInboxRows", () => {
  it("puts what waits for the reader first, read or not, then splits the rest by day", () => {
    // Pago Pago is eleven hours behind UTC, so its December 6 starts at 11:00 UTC.
    const now = new Date("2026-12-07T02:00:00Z");
    const rows = groupInboxIndexItems(
      buildInboxIndexItems(
        [],
        [
          notification({
            id: "overdue",
            jobId: "job-1",
            type: "job_overdue",
            createdAt: "2026-12-06T20:00:00Z",
          }),
          notification({
            id: "read-overdue",
            jobId: "job-2",
            type: "job_overdue",
            createdAt: "2026-12-06T11:00:00Z",
            readAt: "2026-12-06T21:00:00Z",
          }),
          notification({
            id: "yesterday",
            jobId: "job-3",
            createdAt: "2026-12-06T10:59:00Z",
          }),
          notification({
            id: "old",
            jobId: "job-4",
            createdAt: "2026-12-05T10:59:00Z",
          }),
        ],
      ),
    );

    const sections = sectionInboxRows(rows, "Pacific/Pago_Pago", { now });

    expect(
      sections.map((section) => [
        section.id,
        section.rows.map((row) => (row.kind === "notification" ? row.notification.id : "")),
      ]),
    ).toEqual([
      ["needsYou", ["overdue", "read-overdue"]],
      ["yesterday", ["yesterday"]],
      ["earlier", ["old"]],
    ]);
  });
});

describe("notificationAsOfNow", () => {
  it("says what the task is now, not what it was when the notification was sent", () => {
    const now = new Date("2026-12-07T02:00:00Z");
    const task = (status: string, dueAt: string | null) => ({
      title: null,
      status,
      dueAt,
      targetLocales: [],
      isReaders: true,
    });
    const overdue = notification({
      id: "a",
      jobId: "job-1",
      type: "job_overdue",
      createdAt: "2026-12-06T10:00:00Z",
    });
    const typeWith = (current: ReturnType<typeof task>) =>
      notificationAsOfNow({ ...overdue, task: current }, now).type;
    expect(typeWith(task("succeeded", null))).toBe("job_completed");
    expect(typeWith(task("cancelled", null))).toBe("job_cancelled");
    expect(typeWith(task("running", "2026-12-20T10:00:00Z"))).toBe("job_due_changed");
    expect(typeWith(task("running", "2026-12-07T10:00:00Z"))).toBe("job_due_soon");
    expect(typeWith(task("running", "2026-12-06T10:00:00Z"))).toBe("job_overdue");
    // Late in someone else's hands is news to whoever made the task, not work of their own.
    const late = { ...overdue, type: "job_late" as const };
    const theirs = { ...task("running", "2026-12-06T10:00:00Z"), isReaders: false };
    expect(notificationAsOfNow({ ...late, task: theirs }, now).type).toBe("job_late");
    // An older go-svc does not send the task.
    expect(notificationAsOfNow(overdue, now)).toBe(overdue);
  });
});

describe("relatedJobNotifications", () => {
  it("returns every notification for the same task, newest first", () => {
    const all = [
      notification({ id: "a", jobId: "job-1", createdAt: "2026-12-04T10:00:00Z" }),
      notification({ id: "b", jobId: "job-2", createdAt: "2026-12-05T10:00:00Z" }),
      notification({ id: "c", jobId: "job-1", createdAt: "2026-12-06T10:00:00Z" }),
    ];
    expect(relatedJobNotifications(all, all[0]!).map((entry) => entry.id)).toEqual(["c", "a"]);
    const loose = notification({ id: "x", createdAt: "2026-12-06T10:00:00Z" });
    expect(relatedJobNotifications(all, loose)).toEqual([loose]);
  });
});

describe("stripTitleLocaleSuffix", () => {
  it("drops a locale suffix that the chips already show", () => {
    expect(stripTitleLocaleSuffix("Post-edit page-1-0-1.json (de-DE)", ["de-DE"])).toBe(
      "Post-edit page-1-0-1.json",
    );
    expect(stripTitleLocaleSuffix("Translation task · de-DE, fr-FR", ["de-DE", "fr-FR"])).toBe(
      "Translation task",
    );
  });

  it("keeps titles whose suffix is not the task's locales", () => {
    expect(stripTitleLocaleSuffix("Homepage (beta)", ["de-DE"])).toBe("Homepage (beta)");
    expect(stripTitleLocaleSuffix("Post-edit page.json (de-DE)", [])).toBe(
      "Post-edit page.json (de-DE)",
    );
  });
});

describe("getInboxJobDue", () => {
  const now = new Date("2026-12-06T12:00:00Z");

  it("marks past due dates overdue in red", () => {
    expect(getInboxJobDue("2026-12-06T06:00:00Z", intl, now)).toEqual({
      label: "Overdue by 6h",
      tone: "red",
      isOverdue: true,
    });
  });

  it("marks due dates within a day amber and later ones neutral", () => {
    expect(getInboxJobDue("2026-12-06T15:00:00Z", intl, now)?.tone).toBe("amber");
    expect(getInboxJobDue("2026-12-09T12:00:00Z", intl, now)).toMatchObject({
      label: "Due in 3d",
      tone: "neutral",
    });
  });

  it("returns null without a usable due date", () => {
    expect(getInboxJobDue(null, intl, now)).toBeNull();
    expect(getInboxJobDue("not a date", intl, now)).toBeNull();
  });
});
