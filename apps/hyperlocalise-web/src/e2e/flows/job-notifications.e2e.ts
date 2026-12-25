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
 * Who hears about a task for people, and when: its owner when it is given, opens, is due soon or
 * overdue, and its maker when it is done or cancelled. Each once, and never about their own action.
 * Tasks given to a team are in team-tasks.e2e.ts.
 */
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { issueAssigneePickerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-assignee-picker.messages";
import { jobDetailAssigneeFieldMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-detail-assignee-field.messages";
import { jobDetailTaskViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-detail-task-view.messages";
import { jobUrgentFieldMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-urgent-field.messages";
import { nativeJobDetailContentMessages as jobMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { jobStatusDialogsMessages } from "@/packages/jobs/completing-jobs/job-status-dialogs.messages";
import { urgentBadgeMessages } from "@/packages/jobs/tracking-jobs/urgent-badge.messages";

import { waitForDone, waitForDoneOrToast } from "../helpers/done-mark";
import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { editorRow, seedSourceFile, seedStringsTask } from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  chooseJobAction,
  confirmInDialog,
  jobButton,
  readJob,
  readStatuses,
} from "../helpers/job-page-fixture";
import { addTeammate, switchTo, type Teammate } from "../helpers/job-template-fixture";
import {
  announceChanges,
  expectNotices,
  markDone,
  openTask,
  openTaskFromInbox,
  readNoticesOf,
  remind,
  requestAs,
  seedPersonTasks,
  type PersonTask,
} from "../helpers/person-task-fixture";
import { uiText } from "../helpers/ui-text";

/** Time for a click to reach the database. */
const SAVED = { timeout: 15_000, interval: 250 };
const UI_TIMEOUT_MS = 30_000;
const PAGE_TIMEOUT_MS = 60_000;
/** Several people sign in in turn. */
const TEST_TIMEOUT_MS = 300_000;
const HOUR_MS = 60 * 60 * 1000;
/** Long enough for the reminder job to run before the task is due, short enough to wait out. */
const DUE_IN_MS = 20_000;

/**
 * A signed-in admin with a project, and three people of its team. The maker of the tasks is not
 * the admin, so it shows who is told about what the admin does.
 */
async function signInWithPeople() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const adminIdentity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(adminIdentity, "Job notifications E2E");
  const add = (role: Parameters<typeof addTeammate>[2], firstName: string) =>
    addTeammate(adminIdentity, project.organizationId, role, { firstName, lastName: "Notified" });
  const maker = await add("developer", "Maker");
  const editor = await add("translator", "Editor");
  const reviewer = await add("reviewer", "Reviewer");
  const admin: Teammate = { identity: adminIdentity, userId: project.userId, displayName: "" };
  return { page, admin, project, maker, editor, reviewer };
}

/** Gives the task on the open page to a person, with its Assignees field. */
async function assignOnPage(page: Page, task: PersonTask, person: Teammate) {
  await page
    .getByRole("button", { name: uiText(issueAssigneePickerMessages.triggerAria) })
    .click({ timeout: UI_TIMEOUT_MS });
  await page
    .getByRole("option")
    .filter({ hasText: person.displayName })
    .or(page.getByRole("option").filter({ hasText: person.identity.email }))
    .first()
    .click({ timeout: UI_TIMEOUT_MS });
  await waitForDone(page, doneMarkMessages.saved);
  await vi.waitFor(async () => {
    expect((await readJob(task.id)).ownerUserId).toBe(person.userId);
  }, SAVED);
}

describe("job notifications", () => {
  useE2eBrowser();

  // @journey assign.person > manage.reassign
  it(
    "tell a new owner, and stop telling the old one after a reassignment",
    async () => {
      const { page, admin, project, maker, editor, reviewer } = await signInWithPeople();
      const [task] = (await seedPersonTasks(project, maker.userId, [
        { title: "Given and taken away", dueAt: new Date(Date.now() + 2 * HOUR_MS) },
      ])) as [PersonTask];

      await openTask(page, project, task);
      await assignOnPage(page, task, editor);
      await announceChanges([task]);
      await expectNotices(project, task, [["job_assigned", editor.userId]]);

      // Then to someone else. The due reminder and the cancellation are for them only.
      await assignOnPage(page, task, reviewer);
      await announceChanges([task]);
      await remind();
      await openTask(page, project, task);
      await chooseJobAction(page, jobStatusDialogsMessages.cancelJob);
      await confirmInDialog(page, jobStatusDialogsMessages.cancelJob);
      await waitForDone(page, jobMessages.jobCancelled);
      await announceChanges([task]);
      await expectNotices(project, task, [
        ["job_assigned", editor.userId],
        ["job_assigned", reviewer.userId],
        ["job_due_soon", reviewer.userId],
        ["job_cancelled", reviewer.userId],
        ["job_cancelled", maker.userId],
      ]);

      // Both open the cancelled task from their Inbox.
      for (const person of [reviewer, maker]) {
        await switchTo(page, person);
        await openTaskFromInbox(page, project, task, {
          typeLabel: "jobCancelledType",
          button: "openTask",
        });
      }

      // The admin gives a task to themselves: not worth a notice.
      const [own] = (await seedPersonTasks(project, maker.userId, [
        { title: "Taken by the admin" },
      ])) as [PersonTask];
      await switchTo(page, admin);
      const taken = await requestAs(admin, "POST", "/jobs/bulk", {
        action: "update",
        jobIds: [own.id],
        changes: { ownerWorkosUserId: admin.identity.workosUserId },
      });
      expect(taken.status).toBe(200);
      expect((await readJob(own.id)).ownerUserId).toBe(admin.userId);
      await announceChanges([own]);
      await expectNotices(project, own, []);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey edit.done > review.done
  it(
    "tell the reviewer when the edit is finished, and the maker as each step is done",
    async () => {
      const { page, project, maker, editor, reviewer } = await signInWithPeople();
      const [edit, proofread] = (await seedPersonTasks(project, maker.userId, [
        { title: "Edit the landing page", ownerUserId: editor.userId },
        { title: "Proofread the landing page", ownerUserId: reviewer.userId },
      ])) as [PersonTask, PersonTask];
      await announceChanges([edit, proofread]);
      await expectNotices(project, edit, [["job_assigned", editor.userId]]);
      await expectNotices(project, proofread, [["job_assigned", reviewer.userId]]);

      // The editor starts from the notice and finishes the edit.
      await switchTo(page, editor);
      await openTaskFromInbox(page, project, edit, {
        typeLabel: "jobAssignedType",
        button: "startTask",
      });
      await markDone(page);
      await waitForDoneOrToast(page, jobMessages.taskMarkedDone);
      await announceChanges([edit, proofread]);
      expect(await readStatuses([edit.id, proofread.id])).toEqual([
        "succeeded",
        "waiting_for_review",
      ]);
      // The proofread's notice is "Task open": it waited for the edit.
      await expectNotices(project, proofread, [
        ["job_assigned", reviewer.userId],
        ["job_opened", reviewer.userId],
      ]);
      // The editor is not told about their own Mark done.
      const editNotices = [
        ["job_assigned", editor.userId],
        ["job_completed", maker.userId],
      ] as const;
      await expectNotices(project, edit, editNotices);

      // The reviewer does the last step.
      await switchTo(page, reviewer);
      await openTaskFromInbox(page, project, proofread, {
        typeLabel: "jobOpenedType",
        button: "startTask",
      });
      await markDone(page);
      await waitForDoneOrToast(page, jobMessages.taskMarkedDone);
      await announceChanges([edit, proofread]);
      await expectNotices(project, proofread, [
        ["job_assigned", reviewer.userId],
        ["job_opened", reviewer.userId],
        ["job_completed", maker.userId],
      ]);
      await expectNotices(project, edit, editNotices);

      await switchTo(page, maker);
      await openTaskFromInbox(page, project, proofread, {
        typeLabel: "jobCompletedType",
        button: "openTask",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey manage.due.reminders
  it(
    "remind the owner once before the due date and once after it, and again for a new date",
    async () => {
      const { page, admin, project, maker, editor } = await signInWithPeople();
      const [finished] = (await seedPersonTasks(project, maker.userId, [
        {
          title: "Finished before it is due",
          ownerUserId: editor.userId,
          dueAt: new Date(Date.now() + HOUR_MS),
        },
      ])) as [PersonTask];
      const [cancelled] = (await seedPersonTasks(project, maker.userId, [
        {
          title: "Cancelled before it is due",
          ownerUserId: editor.userId,
          dueAt: new Date(Date.now() + HOUR_MS),
        },
      ])) as [PersonTask];
      const [later] = (await seedPersonTasks(project, maker.userId, [
        {
          title: "Due next week",
          ownerUserId: editor.userId,
          dueAt: new Date(Date.now() + 7 * 24 * HOUR_MS),
        },
      ])) as [PersonTask];
      expect((await requestAs(editor, "POST", `/jobs/${finished.id}/mark-done`)).status).toBe(200);
      expect((await requestAs(admin, "POST", `/jobs/${cancelled.id}/cancel`)).status).toBe(200);

      const dueAt = Date.now() + DUE_IN_MS;
      const [task] = (await seedPersonTasks(project, maker.userId, [
        { title: "Due very soon", ownerUserId: editor.userId, dueAt: new Date(dueAt) },
      ])) as [PersonTask];
      const reminders = async (of: PersonTask) =>
        (await readNoticesOf(of))
          .filter(({ type }) => type === "job_due_soon" || type === "job_overdue")
          .map(({ type, recipientUserId }) => ({ type, recipientUserId }));
      const dueSoon = { type: "job_due_soon", recipientUserId: editor.userId };
      const overdue = { type: "job_overdue", recipientUserId: editor.userId };

      await remind();
      await remind();
      // If this fails with an overdue notice, the reminder job took longer than the time given.
      expect(await reminders(task)).toEqual([dueSoon]);

      // Its date passes.
      await vi.waitFor(() => expect(Date.now()).toBeGreaterThan(dueAt + 1_000), {
        timeout: DUE_IN_MS + 5_000,
        interval: 250,
      });
      await remind();
      await remind();
      expect(await reminders(task)).toEqual([dueSoon, overdue]);
      await switchTo(page, editor);
      await openTaskFromInbox(page, project, task, {
        typeLabel: "jobOverdueType",
        button: "openTask",
      });

      // A new date reminds again, once.
      const moved = await requestAs(admin, "POST", "/jobs/bulk", {
        action: "update",
        jobIds: [task.id],
        changes: { dueAt: new Date(Date.now() + 3 * HOUR_MS).toISOString() },
      });
      expect(moved.status).toBe(200);
      await remind();
      await remind();
      expect(await reminders(task)).toEqual([dueSoon, overdue, dueSoon]);
      await openTaskFromInbox(page, project, task, {
        typeLabel: "jobDueSoonType",
        button: "openTask",
      });

      // Nothing for a finished or cancelled task, or one due later than a day from now.
      for (const quiet of [finished, cancelled, later]) {
        expect(await reminders(quiet), quiet.title).toEqual([]);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey manage.urgent > manage.urgent.file
  it(
    "tell the owner when a job, or one file of it, becomes urgent",
    async () => {
      const { page, admin, project, editor } = await signInWithPeople();
      const [later, soon] = (await seedPersonTasks(project, admin.userId, [
        { title: "Later page", ownerUserId: editor.userId },
        { title: "Next page", ownerUserId: editor.userId },
      ])) as [PersonTask, PersonTask];
      const checkout = await seedSourceFile(project, "locales/urgent-checkout.json", [
        { key: "urgent.pay", sourceText: "Pay in full" },
        { key: "urgent.card", sourceText: "Card number" },
      ]);
      const home = await seedSourceFile(project, "locales/urgent-home.json", [
        { key: "urgent.welcome", sourceText: "Welcome home" },
      ]);
      const title = "Release strings";
      const task: PersonTask = {
        id: await seedStringsTask(project, {
          ownerUserId: editor.userId,
          title,
          keyIds: [...Object.values(checkout.keyIds), ...Object.values(home.keyIds)],
        }),
        title,
      };

      // The whole job, from its page.
      await openTask(page, project, later);
      await jobButton(page, jobUrgentFieldMessages.mark).click();
      await waitForDone(page, doneMarkMessages.saved);
      await announceChanges([later, soon, task]);
      const urgentNotices = (of: PersonTask) => readNoticesOf(of, "job_marked_urgent");
      expect(await urgentNotices(later)).toMatchObject([{ recipientUserId: editor.userId }]);

      // One file of a job on chosen strings.
      const filesTab = page.getByRole("tab", { name: uiText(jobDetailTaskViewMessages.filesTab) });
      await openTask(page, project, task);
      await filesTab.click({ timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("button", {
          name: uiText(jobUrgentFieldMessages.markFileAria, { file: home.sourcePath }),
        })
        .click({ timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("button", {
          name: uiText(jobUrgentFieldMessages.unmarkFileAria, { file: home.sourcePath }),
        })
        .waitFor({ timeout: UI_TIMEOUT_MS });
      await announceChanges([task]);
      expect(await urgentNotices(task)).toMatchObject([{ recipientUserId: editor.userId }]);

      // The translator sees which file it is, can't change it, and opens its strings.
      await switchTo(page, editor);
      await openTaskFromInbox(page, project, task, {
        typeLabel: "jobUrgentType",
        button: "openTask",
      });
      await filesTab.click({ timeout: UI_TIMEOUT_MS });
      const files = page
        .getByTestId("page-job-detail")
        .getByRole("listitem")
        .filter({ hasText: /urgent-(home|checkout)/ });
      await expect.poll(() => files.count(), { timeout: UI_TIMEOUT_MS }).toBe(2);
      const homeName = home.sourcePath.split("/").at(-1)!;
      expect(await files.first().textContent()).toContain(homeName);
      expect(await files.first().innerText()).toContain(uiText(urgentBadgeMessages.urgent));
      expect(await files.last().innerText()).not.toContain(uiText(urgentBadgeMessages.urgent));
      expect(await jobButton(page, jobUrgentFieldMessages.mark).count()).toBe(0);
      await files.first().getByRole("link", { name: homeName }).click();
      await page.waitForURL((url) => url.searchParams.get("sourcePath") === home.sourcePath, {
        timeout: PAGE_TIMEOUT_MS,
      });
      await editorRow(page, "Welcome home").waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await editorRow(page, "Pay in full").count()).toBe(0);
      const refused = await requestAs(editor, "PUT", `/jobs/${task.id}/urgent`, { urgent: true });
      expect(refused.status).toBe(403);

      // Taking the mark off tells nobody.
      const read = await requestAs(admin, "GET", `/jobs/${task.id}`);
      const { job } = read.body as { job: { files: { id: string; path: string }[] } };
      const homeFile = job.files.find(({ path }) => path === home.sourcePath)!;
      const unmarked = await requestAs(admin, "PUT", `/jobs/${task.id}/urgent`, {
        urgent: false,
        sourceFileId: homeFile.id,
      });
      expect(unmarked.status, JSON.stringify(unmarked.body)).toBe(200);
      await announceChanges([task]);
      expect(await urgentNotices(task)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );
});
