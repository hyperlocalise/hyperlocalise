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

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { conversationPanelMessages } from "@/packages/inbox/following-conversations/conversation-panel.messages";
import { inboxListMessages as listMessages } from "@/packages/inbox/browsing-inbox/inbox-list.messages";
import { inboxNotificationsMessages as noticeMessages } from "@/packages/inbox/browsing-inbox/inbox-notifications.messages";
import { replyComposerMessages } from "@/packages/inbox/following-conversations/reply-composer.messages";
import { chatDockMessages } from "@/components/app-shell/chat-dock/chat-dock.messages";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import {
  nothingFoundFilterTitles,
  nothingFoundMessages,
} from "@/components/ui/nothing-found.messages";
import { db, schema } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import { issueNotificationService } from "@/lib/projects/issue-sheet/issue-notification-service";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { ACCESS_CHANGE, REFUSED_STATUSES } from "../helpers/access-fixture";
import { toggleFilter } from "../helpers/filter-menu";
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
  seedNotices,
  showInboxView,
} from "../helpers/inbox-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { addTeammate, switchTo, type Teammate } from "../helpers/job-template-fixture";
import { createTeam, setProjectTeam } from "../helpers/library-fixture";
import { requestAs, seedPersonTasks, type PersonTask } from "../helpers/person-task-fixture";
import { addQuery } from "../helpers/query-fixture";
import { pickViewIcon, savedView, saveViewButton, viewForm } from "../helpers/saved-views";
import { uiText } from "../helpers/ui-text";

/** Time for a click to reach the database. */
const SAVED = { timeout: 15_000, interval: 250 };
const UI_TIMEOUT_MS = 30_000;
/** Several people sign in in turn. */
const TEST_TIMEOUT_MS = 300_000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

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

/** Waits until the view Other has exactly these sections, each with a row for each title, in order. */
async function expectSections(
  page: Page,
  sections: readonly (readonly [heading: MessageDescriptor, titles: readonly string[]])[],
) {
  await vi.waitFor(async () => {
    const shown = await page
      .locator('[role="group"][aria-labelledby^="inbox-section-"]')
      .evaluateAll((groups) =>
        groups.map((group) => ({
          heading: document.getElementById(group.getAttribute("aria-labelledby")!)?.textContent,
          rows: [...group.querySelectorAll("[data-inbox-row]")].map((row) => row.textContent),
        })),
      );
    expect(shown).toEqual(
      sections.map(([heading, titles]) => ({
        heading: expect.stringContaining(uiText(heading)),
        rows: titles.map((title) => expect.stringContaining(title)),
      })),
    );
  }, SAVED);
}

async function chooseReadFilter(page: Page, message: MessageDescriptor) {
  const button = readFilters(page).getByRole("button", { name: uiText(message), exact: true });
  await button.click();
  await vi.waitFor(async () => {
    expect(await button.getAttribute("aria-pressed")).toBe("true");
  }, SAVED);
}

/** Picks a kind of notification, or one that is on to take it off. */
async function toggleNotificationFilter(page: Page, message: MessageDescriptor) {
  await toggleFilter(page, uiText(listMessages.filterTypeGroupNotifications), uiText(message));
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
      // Four notifications in three rows: both about the task, which is due soon, share one.
      await expectInboxRows(page, [task!]);
      await expectUnreadRows(page, [task!]);
      await expectUnreadBadge(page, organizationSlug, 4);
      await inboxRow(page, task!)
        .getByText(uiText(listMessages.earlierUpdates, { count: 1 }))
        .waitFor({ state: "visible" });
      await showInboxView(page, "other");
      await expectInboxRows(page, [second!, first!]);
      await expectUnreadRows(page, [second!, first!]);
      // Looking at the list reads nothing.
      await expectReadTitles(reader, []);

      await openRow(page, first!);
      await expectReadTitles(reader, [first!]);
      await expectUnreadRows(page, [second!]);
      await expectUnreadBadge(page, organizationSlug, 3);

      await openInbox(page, organizationSlug);
      await expectInboxRows(page, [task!]);
      await showInboxView(page, "other");
      await expectInboxRows(page, [second!, first!]);
      await expectUnreadRows(page, [second!]);
      await expectUnreadBadge(page, organizationSlug, 3);

      await chooseReadFilter(page, listMessages.filterReadUnread);
      await expectInboxRows(page, [second!]);
      await chooseReadFilter(page, listMessages.filterReadRead);
      await expectInboxRows(page, [first!]);
      await chooseReadFilter(page, listMessages.filterReadAll);
      await toggleNotificationFilter(page, listMessages.filterTypeQueries);
      await expectInboxRows(page, [second!, first!]);
      await chooseReadFilter(page, listMessages.filterReadUnread);
      await expectInboxRows(page, [second!]);
      await toggleNotificationFilter(page, listMessages.filterTypeGlossary);
      await expectInboxRows(page, []);
      await page
        .getByText(uiText(nothingFoundFilterTitles.inbox), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("button", { name: uiText(nothingFoundMessages.clearFilters), exact: true })
        // The empty list's own, below the one in the row of active filters.
        .last()
        .click();
      await expectInboxRows(page, [second!, first!]);

      // The task's row stands for both of its notifications. It is still due, so it stays.
      await showInboxView(page, "needsYou");
      await openRow(page, task!);
      await expectReadTitles(reader, [first!, task!, task!]);
      await expectInboxRows(page, [task!]);
      await expectUnreadRows(page, []);
      await showInboxView(page, "other");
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
      await expectInboxRows(page, [task!]);
      await expectUnreadRows(page, []);
      await showInboxView(page, "other");
      await expectInboxRows(page, [second!, first!]);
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

  // @journey home.inbox.order
  it(
    "shows overdue work first until it is done, and the rest under its day",
    async () => {
      const { page, project, reader } = await signInWithReaders();
      const { organizationSlug } = project;
      const [task] = (await seedPersonTasks(project, project.userId, [
        {
          title: "Late proofread",
          ownerUserId: reader.userId,
          dueAt: new Date(Date.now() - 5 * DAY_MS),
        },
      ])) as [PersonTask];
      await seedNotices(project, reader, [
        { title: task.title, jobId: task.id, type: "job_assigned", ageMs: 9 * DAY_MS },
        { title: task.title, jobId: task.id, type: "job_overdue", ageMs: 5 * DAY_MS },
      ]);
      const query = await addQuery(project, { title: "What does this mean?" });
      await seedNotices(project, reader, [
        { title: "Asked last week", issueId: query.id, ageMs: 4 * DAY_MS },
        { title: "Asked yesterday", issueId: query.id, ageMs: DAY_MS },
        { title: "Asked just now", issueId: query.id, ageMs: 0 },
      ]);

      await switchTo(page, reader);
      await openInbox(page, organizationSlug);
      await expectInboxRows(page, [task.title]);
      await showInboxView(page, "other");
      await expectSections(page, [
        [listMessages.sectionToday, ["Asked just now"]],
        [listMessages.sectionYesterday, ["Asked yesterday"]],
        [listMessages.sectionEarlier, ["Asked last week"]],
      ]);

      // Reading about it does not finish it.
      await showInboxView(page, "needsYou");
      await openRow(page, task.title);
      await expectReadTitles(reader, [task.title, task.title]);
      await expectInboxRows(page, [task.title]);

      // The panel tells what happened, newest first, and leads to the task.
      const panel = page.getByRole("region", { name: uiText(noticeMessages.jobPanelLabel) });
      await panel.getByText(uiText(noticeMessages.jobHistory), { exact: true }).waitFor();
      const history = await panel.getByRole("listitem").allTextContents();
      expect(history).toEqual([
        expect.stringContaining(uiText(noticeMessages.jobOverdueType)),
        expect.stringContaining(uiText(noticeMessages.jobAssignedType)),
      ]);
      await panel.getByRole("link", { name: uiText(noticeMessages.openTask), exact: true }).click();
      await page.waitForURL((url) => url.pathname.includes(`/jobs/${task.id}`), {
        timeout: UI_TIMEOUT_MS,
      });

      // Once it is done, nothing waits for them, and it goes under the day of its last news.
      await updateJobs(db, {
        set: { status: "succeeded", completedAt: new Date() },
        where: eq(schema.jobs.id, task.id),
      });
      await openInbox(page, organizationSlug);
      await expectSections(page, [
        [listMessages.sectionToday, ["Asked just now"]],
        [listMessages.sectionYesterday, ["Asked yesterday"]],
        [listMessages.sectionEarlier, ["Asked last week", task.title]],
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.inbox.more
  it(
    "loads older notifications on request or for a filter, each once, also when one arrives",
    async () => {
      const { page, project, reader } = await signInWithReaders();
      const { organizationSlug } = project;
      const query = await addQuery(project, { title: "A long discussion" });
      // Newest first. The list loads 50 at a time.
      const titles = Array.from({ length: 53 }, (_, index) => `Update ${100 + index}`);
      await seedNotices(
        project,
        reader,
        titles.map((title, index) => ({
          title,
          issueId: query.id,
          type: index === 52 ? "mentioned" : "assigned",
          ageMs: (index + 1) * 60_000,
        })),
      );
      const loadMore = page.getByRole("button", {
        name: uiText(noticeMessages.loadMore),
        exact: true,
      });

      await switchTo(page, reader);
      await openInbox(page, organizationSlug);
      await expectInboxRows(page, titles.slice(0, 50));
      await expectUnreadBadge(page, organizationSlug, 53);

      // The only mention is on the second page: the filter finds it without a click.
      await toggleNotificationFilter(page, listMessages.filterTypeMentions);
      await expectInboxRows(page, [titles[52]!]);

      await openInbox(page, organizationSlug);
      await expectInboxRows(page, titles.slice(0, 50));
      // One more arrives while the list is open, so the second page starts one later.
      await seedNotices(project, reader, [
        { title: "Just arrived", issueId: query.id, type: "comment", ageMs: 0 },
      ]);
      await loadMore.click();
      await loadMore.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await vi.waitFor(async () => {
        const rows = await page.locator('a[data-inbox-row^="notification:"]').allTextContents();
        const shown = titles.map((title) => rows.filter((row) => row.includes(title)).length);
        expect(shown).toEqual(titles.map((_, index) => (index === 52 ? 0 : 1)));
      }, SAVED);
      // The unread mention waits for an answer.
      await showInboxView(page, "needsYou");
      await expectInboxRows(page, [titles[52]!]);
      await openInbox(page, organizationSlug);
      await expectInboxRows(page, ["Just arrived", ...titles.slice(0, 49)]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.inbox.keys
  it(
    "filters by a query's priority, and moves through the list with j and k",
    async () => {
      const { page, project, reader } = await signInWithReaders();
      const { organizationSlug } = project;
      const forReader = { assigneeUserId: reader.userId };
      await addQuery(project, { title: "Whenever you can", ...forReader });
      await addQuery(project, { title: "Quite important", priority: "P1", ...forReader });
      await addQuery(project, { title: "Stops the release", priority: "P0", ...forReader });
      const all = ["Stops the release", "Quite important", "Whenever you can"];

      await switchTo(page, reader);
      await openInbox(page, organizationSlug);
      await expectInboxRows(page, all);
      const togglePriority = (name: string) =>
        toggleFilter(page, uiText(listMessages.filterPriority), name);
      await togglePriority("P0");
      await expectInboxRows(page, ["Stops the release"]);
      await togglePriority(uiText(listMessages.filterPriorityNone));
      await expectInboxRows(page, ["Whenever you can"]);
      await togglePriority(uiText(listMessages.filterPriorityNone));
      await expectInboxRows(page, all);
      await expectReadTitles(reader, []);

      // The newest is open. Each key opens the row beside it, which reads it.
      const expectOpen = async (title: string) => {
        const { id } = await readNotice(reader.userId, title);
        await page.waitForURL((url) => url.pathname.endsWith(`/notifications/${id}`), {
          timeout: UI_TIMEOUT_MS,
        });
      };
      await page.keyboard.press("j");
      await expectOpen("Quite important");
      await expectReadTitles(reader, ["Quite important"]);
      await page.keyboard.press("j");
      await expectOpen("Whenever you can");
      // The last row: there is nothing further down.
      await page.keyboard.press("j");
      await page.keyboard.press("k");
      await expectOpen("Quite important");
      await page.keyboard.press("k");
      await expectOpen("Stops the release");
      await expectReadTitles(reader, all);
      await expectUnreadBadge(page, organizationSlug, 0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.inbox.save
  // @journey home.jobs.same
  it(
    "saves the filters as a view, and opens it again after a reload",
    async () => {
      const { page, project, reader, teammate } = await signInWithReaders();
      const { organizationSlug } = project;
      const forReader = { assigneeUserId: reader.userId };
      await addQuery(project, { title: "Whenever you can", ...forReader });
      await addQuery(project, { title: "Stops the release", priority: "P0", ...forReader });
      await addQuery(project, { title: "Stops the launch", priority: "P0", ...forReader });
      const all = ["Stops the launch", "Stops the release", "Whenever you can"];

      await switchTo(page, reader);
      await openInbox(page, organizationSlug);
      await openRow(page, "Stops the launch");
      await expectReadTitles(reader, ["Stops the launch"]);
      await toggleFilter(page, uiText(listMessages.filterPriority), "P0");
      await chooseReadFilter(page, listMessages.filterReadUnread);
      await expectInboxRows(page, ["Stops the release"]);

      await saveViewButton(page).click();
      const newView = viewForm(page);
      await newView.name.fill("Urgent and new");
      await pickViewIcon(page, { icon: "warning", color: "Butter" });
      await newView.create.click();
      await savedView(page, "Urgent and new", { open: true }).waitFor();

      await openInbox(page, organizationSlug);
      await expectInboxRows(page, all);
      await savedView(page, "Urgent and new").click();
      await savedView(page, "Urgent and new", { open: true }).waitFor();
      await expectInboxRows(page, ["Stops the release"]);

      // Each person has their own.
      await switchTo(page, teammate);
      await openInbox(page, organizationSlug);
      await page
        .getByRole("button", { name: uiText(viewToolbarMessages.newView), exact: true })
        .waitFor();
      expect(await savedView(page, "Urgent and new").count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.inbox.chat
  it(
    "keeps a request to the assistant in the list, where its own person can go on with it",
    async () => {
      const { page, project, reader, teammate } = await signInWithReaders();
      const { organizationSlug } = project;
      await addQuery(project, { title: "About a button", assigneeUserId: reader.userId });
      const request = `Prepare the spring release ${randomUUID().slice(0, 8)}`;
      const conversations = page.locator('a[data-inbox-row^="conversation:"]');

      await switchTo(page, reader);
      await page.goto(e2eUrl(organizationPath(organizationSlug, "/inbox/new")), {
        waitUntil: "domcontentloaded",
      });
      await page
        .getByPlaceholder(uiText(chatDockMessages.emptyComposer))
        .fill(request, { timeout: 60_000 });
      await page.getByRole("button", { name: uiText(replyComposerMessages.sendReply) }).click();
      await page.getByText(`Mock reply to: ${request}`).first().waitFor({ timeout: 60_000 });

      await openInbox(page, organizationSlug);
      await expectInboxRows(page, ["About a button"]);
      await vi.waitFor(async () => {
        expect(await conversations.count()).toBe(1);
      }, SAVED);
      await toggleFilter(
        page,
        uiText(listMessages.filterTypeGroupConversations),
        uiText(listMessages.filterTypeConversations),
      );
      await expectInboxRows(page, []);
      await conversations.click();
      await page.waitForURL((url) => /\/inbox\/[0-9a-f-]{36}$/.test(url.pathname), {
        timeout: UI_TIMEOUT_MS,
      });
      await page.getByText(`Mock reply to: ${request}`).first().waitFor({ timeout: 60_000 });
      const composer = page.getByPlaceholder(uiText(replyComposerMessages.defaultPlaceholder));
      await composer.fill("And the summer one");
      await page.getByRole("button", { name: uiText(replyComposerMessages.sendReply) }).click();
      await page.getByText("Mock reply to: And the summer one").first().waitFor({
        timeout: 60_000,
      });

      // Someone else's Inbox does not have it, and the link tells them nothing.
      const chatUrl = page.url();
      await switchTo(page, teammate);
      await page.goto(chatUrl, { waitUntil: "domcontentloaded" });
      await page
        .getByText(uiText(conversationPanelMessages.conversationNotFoundTitle), { exact: true })
        .waitFor({ state: "visible", timeout: 60_000 });
      expect(await conversations.count()).toBe(0);
      expect(await page.getByText(request).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );
});
