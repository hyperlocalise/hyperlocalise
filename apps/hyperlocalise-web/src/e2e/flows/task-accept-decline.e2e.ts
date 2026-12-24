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
 *
 * What someone answers to a task given or offered to them: they accept it, or decline it with a
 * reason, and it goes to someone else or back to the people who hand out the work.
 */
import { describe, expect, it } from "vite-plus/test";

import { myJobsViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/my-jobs-view.messages";
import { nativeJobDetailContentMessages as jobMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { taskAnswerMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/task-answer.messages";
import type { OrganizationMembershipRole } from "@/lib/database/types";

import { waitForDone, waitForDoneOrToast } from "../helpers/done-mark";
import { organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { handTaskTo } from "../helpers/editor-actions";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { confirmInDialog, jobButton } from "../helpers/job-page-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import {
  announceChanges,
  expectAvailable,
  expectNotAvailable,
  expectNotices,
  expectOwner,
  openTask,
  openTaskFromInbox,
  requestAs,
  seedPersonTasks,
  type PersonTask,
  type PersonTaskStep,
} from "../helpers/person-task-fixture";
import { uiText } from "../helpers/ui-text";

const UI_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 300_000;
const REASON = "On holiday until Monday";

async function signIn() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Accept or decline E2E");
  const add = (firstName: string, role: OrganizationMembershipRole) =>
    addTeammate(identity, project.organizationId, role, { firstName, lastName: "Answer" });
  const seed = async (step: PersonTaskStep) => {
    const [task] = (await seedPersonTasks(project, project.userId, [step])) as [PersonTask];
    return task;
  };
  return { page, project, admin: { identity, userId: project.userId }, add, seed };
}

describe("answering a task", () => {
  useE2eBrowser();

  // @journey assign.answer
  it(
    "is accepted from My jobs, and its manager sees that",
    async () => {
      const { page, project, admin, add, seed } = await signIn();
      const ana = await add("Ana", "reviewer");
      const task = await seed({ title: "Proofread the cart", ownerUserId: ana.userId });

      await openTask(page, project, task);
      const taskPage = page.getByTestId("page-job-detail");
      await taskPage.getByText(uiText(messages.answerPending)).waitFor({ state: "visible" });
      // The task is not the manager's to answer.
      expect(await jobButton(page, messages.accept).count()).toBe(0);

      await switchTo(page, ana);
      await openPage(page, organizationPath(project.organizationSlug, "/my-jobs"), "page-my-jobs");
      const row = page.locator(`[data-job-id="${task.id}"]`);
      await row
        .getByText(uiText(myJobsViewMessages.acceptOrDecline), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await openTask(page, project, task);
      await jobButton(page, messages.accept).click({ timeout: UI_TIMEOUT_MS });
      await waitForDone(page, messages.accepted);
      await jobButton(page, messages.giveBack).waitFor({ state: "visible" });
      expect(await jobButton(page, messages.accept).count()).toBe(0);
      await expectOwner(task, ana);

      const seen = await requestAs(admin, "GET", `/jobs/${task.id}`);
      expect(seen.body).toMatchObject({ job: { ownerAcceptedAt: expect.any(String) } });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey assign.answer.decline
  it(
    "is declined with a reason, which the managers read in their Inbox",
    async () => {
      const { page, project, admin, add, seed } = await signIn();
      const ana = await add("Ana", "reviewer");
      const manager = await add("Mia", "localization_manager");
      const task = await seed({ title: "Proofread the invoice", ownerUserId: ana.userId });
      await announceChanges([task]);

      await switchTo(page, ana);
      await openTask(page, project, task);
      await jobButton(page, messages.decline).click({ timeout: UI_TIMEOUT_MS });
      await page.getByRole("alertdialog").getByLabel(uiText(messages.reasonLabel)).fill(REASON);
      await confirmInDialog(page, messages.decline);
      await waitForDoneOrToast(page, messages.declined);
      await expectOwner(task, null);
      await announceChanges([task]);
      await expectNotices(project, task, [
        ["job_assigned", ana.userId],
        ["job_declined", admin.userId],
        ["job_declined", manager.userId],
      ]);

      await switchTo(page, manager);
      await openTaskFromInbox(page, project, task, {
        typeLabel: "jobDeclinedType",
        button: "openTask",
      });
      await page
        .getByTestId("page-job-detail")
        .getByText(uiText(messages.declinedByWithReason, { name: ana.displayName, reason: REASON }))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // The manager may still ask her again, which is a new question.
      const { organizationSlug, projectId } = project;
      await handTaskTo(page, { organizationSlug, projectId, taskId: task.id }, ana.identity.email);
      await expectOwner(task, ana);
      await switchTo(page, ana);
      await openTask(page, project, task);
      await jobButton(page, messages.accept).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey assign.answer.group
  it(
    "leaves a group's task to the others, and tells the managers once everyone declined",
    async () => {
      const { page, project, admin, add, seed } = await signIn();
      const ana = await add("Ana", "reviewer");
      const ben = await add("Ben", "reviewer");
      const task = await seed({ title: "Proofread the terms", claimPeople: [ana, ben] });
      await announceChanges([task]);

      await switchTo(page, ana);
      await expectAvailable(page, project.organizationSlug, task);
      await openTask(page, project, task);
      await jobButton(page, jobMessages.claimTask).waitFor({ state: "visible" });
      await jobButton(page, messages.decline).click({ timeout: UI_TIMEOUT_MS });
      await confirmInDialog(page, messages.decline);
      await waitForDoneOrToast(page, messages.declined);
      await expectNotAvailable(page, project.organizationSlug, task);
      await expectNotices(project, task, [], "job_declined");

      await switchTo(page, ben);
      await expectAvailable(page, project.organizationSlug, task);
      expect((await requestAs(ben, "POST", `/jobs/${task.id}/decline`, {})).status).toBe(200);
      await expectNotices(project, task, [["job_declined", admin.userId]], "job_declined");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey assign.answer.auto
  it(
    "goes to the next person when the first one it was given to declines",
    async () => {
      const { project, add, seed } = await signIn();
      const ana = await add("Ana", "reviewer");
      const ben = await add("Ben", "reviewer");
      const task = await seed({
        title: "Proofread the receipt",
        autoAssign: { strategy: "first", people: [ana, ben] },
      });
      await announceChanges([task]);
      await expectOwner(task, ana);

      const declined = await requestAs(ana, "POST", `/jobs/${task.id}/decline`, { reason: REASON });
      expect(declined.status, JSON.stringify(declined.body)).toBe(200);
      await expectOwner(task, ben);
      await announceChanges([task]);
      await expectNotices(project, task, [
        ["job_assigned", ana.userId],
        ["job_assigned", ben.userId],
      ]);
    },
    TEST_TIMEOUT_MS,
  );
});
