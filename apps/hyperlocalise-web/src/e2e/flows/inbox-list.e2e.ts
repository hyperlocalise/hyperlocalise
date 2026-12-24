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
/**
 * The Inbox list: what is unread, the filters, and marking as read. Also links to notifications
 * that their reader can no longer open.
 *
 * Who is told about what is in query-workflow.e2e.ts, job-notifications.e2e.ts and
 * team-tasks.e2e.ts. Settings and emails are in notification-settings.e2e.ts.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { inboxListMessages as listMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/inbox-list.messages";
import { inboxNotificationsMessages as noticeMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/inbox-notifications.messages";
import { issueNotificationService } from "@/lib/projects/issue-sheet/issue-notification-service";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { ACCESS_CHANGE, REFUSED_STATUSES } from "../helpers/access-fixture";
import {
  expectInboxRows,
  expectNotificationUnavailable,
  expectUnreadBadge,
  expectUnreadRows,
  inboxRow,
  openInbox,
  readFilters,
  readInbox,
  readNotice,
} from "../helpers/inbox-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { addTeammate, switchTo, type Teammate } from "../helpers/job-template-fixture";
import { createTeam, setProjectTeam } from "../helpers/library-fixture";
import { requestAs, seedPersonTasks, type PersonTask } from "../helpers/person-task-fixture";
import { addQuery } from "../helpers/query-fixture";
import { uiText } from "../helpers/ui-text";

/** Time for a click to reach the database. */
const SAVED = { timeout: 15_000, interval: 250 };
const UI_TIMEOUT_MS = 30_000;
/** Several people sign in in turn. */
const TEST_TIMEOUT_MS = 300_000;
const HOUR_MS = 60 * 60 * 1000;

/** A signed-in admin with a project, and two people of its team. */
async function signInWithReaders() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Inbox E2E");
  const add = (firstName: string) =>
    addTeammate(identity, project.organizationId, "translator", { firstName, lastName: "Inbox" });
  const reader = await add("Rita");
  const teammate = await add("Tom");
  return { page, admin: { identity }, project, reader, teammate };
}

/**
 * Gives a person a task and tells them twice: that it is theirs, then that it is due soon. The
 * scheduled jobs that do this cover every workspace, so they are left to the serial flows.
 */
async function giveTaskDueSoon(project: NativeProjectFixture, person: Teammate, title: string) {
  const dueAt = new Date(Date.now() + 2 * HOUR_MS);
  const [task] = (await seedPersonTasks(project, project.userId, [
    { title, ownerUserId: person.userId, dueAt },
  ])) as [PersonTask];
  for (const type of ["job_assigned", "job_due_soon"] as const) {
    const ids = await issueNotificationService.notifyJob({
      organizationId: project.organizationId,
      projectId: project.projectId,
      jobId: task.id,
      actorUserId: null,
      recipientUserIds: [person.userId],
      type,
      dedupeKeyFor: () => `e2e:${type}:${randomUUID()}`,
      payload: {
        issueTitle: title,
        projectId: project.projectId,
        jobKind: "proofread",
        dueAt: dueAt.toISOString(),
      },
    });
    expect(ids).toHaveLength(1);
  }
}

async function chooseReadFilter(page: Page, message: MessageDescriptor) {
  const button = readFilters(page).getByRole("button", { name: uiText(message), exact: true });
  await button.click();
  await vi.waitFor(async () => {
    expect(await button.getAttribute("aria-pressed")).toBe("true");
  }, SAVED);
}

async function chooseTypeFilter(page: Page, message: MessageDescriptor) {
  await page.getByRole("button", { name: uiText(listMessages.filterTypeAria) }).click();
  await page.getByRole("menuitemradio", { name: uiText(message), exact: true }).click();
  await page.keyboard.press("Escape");
  await page.getByRole("menu").waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

/** Opens a row and waits until its notification is in the address. */
async function openRow(page: Page, title: string) {
  await inboxRow(page, title).click();
  await page.waitForURL((url) => /\/inbox\/notifications\/[0-9a-f-]{36}$/.test(url.pathname), {
    timeout: UI_TIMEOUT_MS,
  });
}

/** Waits until exactly these of a person's notifications are saved as read. */
async function expectReadTitles(person: Teammate, titles: readonly string[]) {
  await vi.waitFor(async () => {
    const read = (await readInbox(person.userId)).filter((notice) => notice.read);
    expect(read.map(({ title }) => title).toSorted()).toEqual(titles.toSorted());
  }, SAVED);
}

describe("inbox list", () => {
  useE2eBrowser();

  // @journey home.inbox
  it(
    "counts what is unread, filters by read state and type, and keeps what was read after a reload",
    async () => {
      const { page, project, reader, teammate } = await signInWithReaders();
      const { organizationSlug } = project;
      const [first, second, task] = [
        "Unclear button label",
        "Missing context",
        "Proofread checkout",
      ];
      // Oldest first: the list shows the newest on top.
      await addQuery(project, { title: first!, assigneeUserId: reader.userId });
      await addQuery(project, { title: second!, assigneeUserId: reader.userId });
      await giveTaskDueSoon(project, reader, task!);
      await addQuery(project, { title: "Not for Rita", assigneeUserId: teammate.userId });
      expect((await readInbox(reader.userId)).map(({ type }) => type)).toEqual([
        "assigned",
        "assigned",
        "job_assigned",
        "job_due_soon",
      ]);

      await switchTo(page, reader);
      await openInbox(page, organizationSlug);
      // Four notifications in three rows: both about the task share one.
      await expectInboxRows(page, [task!, second!, first!]);
      await expectUnreadRows(page, [task!, second!, first!]);
      await expectUnreadBadge(page, organizationSlug, 4);
      await inboxRow(page, task!)
        .getByText(uiText(listMessages.earlierUpdates, { count: 1 }))
        .waitFor({ state: "visible" });
      // Looking at the list reads nothing.
      await expectReadTitles(reader, []);

      await openRow(page, first!);
      await expectReadTitles(reader, [first!]);
      await expectUnreadRows(page, [task!, second!]);
      await expectUnreadBadge(page, organizationSlug, 3);

      await openInbox(page, organizationSlug);
      await expectInboxRows(page, [task!, second!, first!]);
      await expectUnreadRows(page, [task!, second!]);
      await expectUnreadBadge(page, organizationSlug, 3);

      await chooseReadFilter(page, listMessages.filterReadUnread);
      await expectInboxRows(page, [task!, second!]);
      await chooseReadFilter(page, listMessages.filterReadRead);
      await expectInboxRows(page, [first!]);
      await chooseReadFilter(page, listMessages.filterReadAll);
      await chooseTypeFilter(page, noticeMessages.assignedType);
      await expectInboxRows(page, [second!, first!]);
      await chooseReadFilter(page, listMessages.filterReadUnread);
      await expectInboxRows(page, [second!]);
      await chooseTypeFilter(page, noticeMessages.commentType);
      await expectInboxRows(page, []);
      await page
        .getByText(uiText(listMessages.filterEmpty), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("button", { name: uiText(listMessages.clearFilters), exact: true })
        .click();
      await expectInboxRows(page, [task!, second!, first!]);

      // The task's row stands for both of its notifications.
      await openRow(page, task!);
      await expectReadTitles(reader, [first!, task!, task!]);
      await expectUnreadRows(page, [second!]);
      await expectUnreadBadge(page, organizationSlug, 1);

      const markAllRead = page.getByRole("button", {
        name: uiText(noticeMessages.markAllRead),
        exact: true,
      });
      await markAllRead.click();
      await expectReadTitles(reader, [first!, second!, task!, task!]);
      await expectUnreadRows(page, []);
      await expectUnreadBadge(page, organizationSlug, 0);
      await markAllRead.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await openInbox(page, organizationSlug);
      await expectInboxRows(page, [task!, second!, first!]);
      await expectUnreadRows(page, []);
      await expectUnreadBadge(page, organizationSlug, 0);

      // Only their own.
      expect(await readNotice(teammate.userId, "Not for Rita")).toMatchObject({ read: false });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.inbox.gone
  it(
    "says so when the project of an old notification is out of reach or its query was deleted",
    async () => {
      const { page, admin, project, reader } = await signInWithReaders();
      const { organizationId, organizationSlug } = project;
      const moved = await provisionNativeProjectFixture(admin.identity, "Moved away E2E");
      const forReader = { assigneeUserId: reader.userId };
      const kept = await addQuery(project, { title: "Still here", ...forReader });
      const deleted = await addQuery(project, { title: "Deleted later", ...forReader });
      const hidden = await addQuery(moved, { title: "Out of reach", ...forReader });
      const [keptNotice, deletedNotice, hiddenNotice] = await Promise.all(
        [kept, deleted, hidden].map(({ title }) => readNotice(reader.userId, title)),
      );

      await switchTo(page, reader);
      await openInbox(page, organizationSlug);
      await expectInboxRows(page, [hidden.title, deleted.title, kept.title]);
      await expectUnreadBadge(page, organizationSlug, 3);

      // The project goes to a team the reader is not in.
      await setProjectTeam(moved.projectId, await createTeam(organizationId, "Another team"));
      const statusFor = async (path: string) => (await requestAs(reader, "GET", path)).status;
      await vi.waitFor(async () => {
        expect(REFUSED_STATUSES).toContain(await statusFor(`/notifications/${hiddenNotice!.id}`));
        expect(REFUSED_STATUSES).toContain(
          await statusFor(`/projects/${moved.projectId}/issue-sheet/${hidden.id}`),
        );
      }, ACCESS_CHANGE);
      await openInbox(page, organizationSlug, hiddenNotice!.id);
      await expectNotificationUnavailable(page);
      expect(await page.getByText(hidden.title).count()).toBe(0);
      await expectInboxRows(page, [deleted.title, kept.title]);
      await expectUnreadBadge(page, organizationSlug, 2);
      expect(await readNotice(reader.userId, hidden.title)).toMatchObject({ read: false });

      // Deleting a query takes its notifications with it.
      const path = `/projects/${project.projectId}/issue-sheet/${deleted.id}`;
      expect((await requestAs(admin, "DELETE", path)).status).toBeLessThan(300);
      expect((await readInbox(reader.userId)).map(({ title }) => title)).toEqual([
        kept.title,
        hidden.title,
      ]);
      await openInbox(page, organizationSlug, deletedNotice!.id);
      await expectNotificationUnavailable(page);
      await expectInboxRows(page, [kept.title]);
      await expectUnreadBadge(page, organizationSlug, 1);

      // The rest of the Inbox still works.
      await inboxRow(page, kept.title).click();
      await page.waitForURL((url) => url.pathname.endsWith(`/notifications/${keptNotice!.id}`), {
        timeout: UI_TIMEOUT_MS,
      });
      await expectReadTitles(reader, [kept.title]);
      await expectUnreadBadge(page, organizationSlug, 0);
    },
    TEST_TIMEOUT_MS,
  );
});
