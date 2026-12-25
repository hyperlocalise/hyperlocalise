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
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { issueAssigneePickerMessages } from "@/packages/queries/tracking-queries/issue-assignee-picker.messages";
import { myTeamMessages } from "@/packages/workspace/managing-team/my-team.messages";
import { jobDetailAssigneeFieldMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-detail-assignee-field.messages";
import { jobStatusDialogsMessages } from "@/packages/jobs/completing-jobs/job-status-dialogs.messages";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openDialog,
  openPage,
  provisionPerson,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { openSecondBrowser } from "../helpers/access-fixture";
import { sayAvailability } from "../helpers/availability";
import { SAVED } from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { displayNameOfEmail } from "../helpers/job-page-fixture";
import {
  acceptInvitation,
  openWorkspacePicker,
  readMembership,
  readTeamNames,
} from "../helpers/members";
import { uiText } from "../helpers/ui-text";
import {
  makeVendorTeamManager,
  provisionTeamTaskFixture,
  readTaskOwner,
  type TeamTaskFixture,
} from "../helpers/vendor-task-fixture";

const TEST_TIMEOUT_MS = 300_000;

function isMyJobs(organizationSlug: string) {
  return (url: URL) => url.pathname.endsWith(`/org/${organizationSlug}/my-jobs`);
}

function taskPath(organizationSlug: string, task: TeamTaskFixture) {
  return organizationPath(organizationSlug, `/projects/${task.projectId}/jobs/${task.taskId}`);
}

/** Invites a person to the manager's vendor team on My team, which must be open. */
async function inviteToTeam(page: Page, email: string) {
  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: uiText(myTeamMessages.invite) }),
    uiText(myTeamMessages.inviteTitle),
  );
  // Translator is the role the dialog starts on.
  await dialog.getByRole("textbox").fill(email);
  await dialog.getByRole("button", { name: uiText(myTeamMessages.send) }).click();
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });
}

/**
 * Opens a team task's page as its team's manager and picks an owner in its owner field: the person
 * with this email, or no one. A person who is away is shown as `Away until` a day.
 */
async function handTaskTo(
  page: Page,
  organizationSlug: string,
  task: TeamTaskFixture,
  owner: { email: string; isAway?: boolean } | null,
) {
  await page.goto(e2eUrl(taskPath(organizationSlug, task)), {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  await page
    .getByRole("button", { name: uiText(issueAssigneePickerMessages.triggerAria) })
    .click({ timeout: 30_000 });
  const option = owner
    ? page.getByRole("option").filter({ hasText: await displayNameOfEmail(owner.email) })
    : page.getByRole("option", { name: uiText(jobDetailAssigneeFieldMessages.notHandedOut) });
  if (owner?.isAway) {
    await option.getByText(/^Away until /).waitFor({ state: "visible", timeout: 30_000 });
  }
  await option.click({ timeout: 30_000 });
}

/** Opens the task's page and expects to be sent back to My jobs. */
async function expectSentBack(page: Page, organizationSlug: string, task: TeamTaskFixture) {
  for (const suffix of ["", "/strings"]) {
    await page.goto(e2eUrl(taskPath(organizationSlug, task) + suffix), {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });
    await page.waitForURL(isMyJobs(organizationSlug), { timeout: 30_000 });
  }
}

/** Opens My jobs and returns whether it lists the task. */
async function myJobsLists(page: Page, organizationSlug: string, task: TeamTaskFixture) {
  await openPage(page, organizationPath(organizationSlug, "/my-jobs"), "page-my-jobs");
  await waitForSettledPage(page);
  return (await page.getByText(task.taskTitle).count()) > 0;
}

describe("a vendor team's manager", () => {
  useE2eBrowser();

  // @journey assign.agency
  // @journey people.agency.invite
  // @journey assign.away.agency
  it(
    "invites a freelancer, sees when they are away, hands them a task, and takes it back",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const slug = admin.organizationSlug;
      const manager = await provisionWorkspaceMember(admin, "reviewer", {
        firstName: "Vendor",
        lastName: "Manager",
      });
      const freelancer: EmulatorIdentity = await provisionPerson();

      // Signed in first, as in the vendor flows: the first sign-in sets up their teams.
      await page.context().clearCookies();
      await loginAsIdentity(page, manager);
      const team = await makeVendorTeamManager(manager);

      // The manager invites the freelancer from My team.
      await openPage(page, organizationPath(slug, "/my-team"), "page-my-team");
      await inviteToTeam(page, freelancer.email);
      const row = page.getByRole("listitem").filter({ hasText: freelancer.email });
      await row
        .getByText(uiText(myTeamMessages.invited), { exact: true })
        .waitFor({ state: "visible", timeout: 30_000 });
      const invited = await readMembership(slug, freelancer.email);
      expect(invited).toMatchObject({ role: "translator", accepted: false });
      expect(await readTeamNames(invited!.userId)).toEqual([team.name]);

      const freelancerBrowser = await openSecondBrowser(page);
      try {
        const freelancerPage = freelancerBrowser.page;

        // The freelancer accepts and lands in the workspace as a vendor, in the team only.
        await openWorkspacePicker(freelancerPage, freelancer);
        await acceptInvitation(freelancerPage, admin);
        await freelancerPage.waitForURL(isMyJobs(slug), { timeout: 30_000 });
        const member = await readMembership(slug, freelancer.email);
        expect(member).toMatchObject({
          role: "translator",
          accepted: true,
          workosUserId: freelancer.workosUserId,
        });
        expect(await readTeamNames(member!.userId)).toEqual([team.name]);

        // A task given to the team is the manager's to hand out, not yet the freelancer's.
        const task = await provisionTeamTaskFixture(admin, team.teamId);
        expect(await myJobsLists(freelancerPage, slug, task)).toBe(false);
        await expectSentBack(freelancerPage, slug, task);

        // The manager sees that the freelancer is away, and can still hand it to them.
        await sayAvailability(freelancerPage, slug, member!, "away");
        await openPage(page, organizationPath(slug, "/my-team"), "page-my-team");
        await row.getByText(/^Away until /).waitFor({ state: "visible", timeout: 30_000 });
        await handTaskTo(page, slug, task, { email: freelancer.email, isAway: true });
        await vi.waitFor(async () => {
          expect(await readTaskOwner(task.taskId)).toBe(member!.userId);
        }, SAVED);
        expect(await myJobsLists(freelancerPage, slug, task)).toBe(true);
        await freelancerPage.goto(e2eUrl(taskPath(slug, task)), {
          waitUntil: "domcontentloaded",
          timeout: 60_000,
        });
        await freelancerPage
          .getByRole("button", { name: uiText(jobStatusDialogsMessages.markTaskDone) })
          .waitFor({ state: "visible", timeout: 30_000 });

        // Taken back, it is no one's, and the freelancer can no longer open it.
        await handTaskTo(page, slug, task, null);
        await vi.waitFor(async () => {
          expect(await readTaskOwner(task.taskId)).toBeNull();
        }, SAVED);
        expect(await myJobsLists(freelancerPage, slug, task)).toBe(false);
        await expectSentBack(freelancerPage, slug, task);
      } finally {
        await freelancerBrowser.close();
      }
    },
    TEST_TIMEOUT_MS,
  );
});
