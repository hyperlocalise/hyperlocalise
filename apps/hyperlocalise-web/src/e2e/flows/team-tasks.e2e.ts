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
 * A task given to a team: everyone in the team is told and may claim it, one person ends up owning
 * it, and giving it back tells the others.
 */
import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { myJobsViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/my-jobs-view.messages";
import { nativeJobDetailContentMessages as jobMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  useE2eBrowser,
} from "../fixtures/browser";
import { openSecondBrowser } from "../helpers/access-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  confirmInDialog,
  expectToast,
  jobButton,
  openStaleJobPage,
  readJob,
} from "../helpers/job-page-fixture";
import { addTeammate, switchTo, type Teammate } from "../helpers/job-template-fixture";
import { createTeam } from "../helpers/library-fixture";
import {
  announceChanges,
  expectNotices,
  joinTeam,
  markDone,
  openTask,
  openTaskFromInbox,
  remind,
  requestAs,
  seedPersonTasks,
  type PersonTask,
} from "../helpers/person-task-fixture";
import { uiText } from "../helpers/ui-text";

/** Time for a click to reach the database. */
const SAVED = { timeout: 15_000, interval: 250 };
const UI_TIMEOUT_MS = 30_000;
/** Several people sign in in turn. */
const TEST_TIMEOUT_MS = 300_000;
const HOUR_MS = 60 * 60 * 1000;

/** A signed-in admin with a project, and a team of three people, who all are in its team too. */
async function signInWithTeam(role: OrganizationMembershipRole) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const adminIdentity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(adminIdentity, "Team tasks E2E");
  const { organizationId } = project;
  const people: Teammate[] = [];
  for (const firstName of ["Ana", "Ben", "Chloe"]) {
    people.push(
      await addTeammate(adminIdentity, organizationId, role, { firstName, lastName: "French" }),
    );
  }
  const teamId = await createTeam(organizationId, "French team");
  await joinTeam(teamId, people);
  const [ana, ben, chloe] = people as [Teammate, Teammate, Teammate];
  const admin = { identity: adminIdentity, userId: project.userId };
  return { page, admin, project, teamId, ana, ben, chloe };
}

/** Opens My jobs and returns the person's link to this task under Available to claim. */
async function openAvailable(page: Page, organizationSlug: string, task: PersonTask) {
  // The list shows nothing at all while it loads, so wait for its answer.
  const [answer] = await Promise.all([
    page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === "GET" &&
          url.pathname === `/v1/orgs/${organizationSlug}/jobs` &&
          url.searchParams.get("relationship") === "available"
        );
      },
      { timeout: UI_TIMEOUT_MS },
    ),
    openPage(page, organizationPath(organizationSlug, "/my-jobs"), "page-my-jobs"),
  ]);
  const { jobs } = (await answer.json()) as { jobs: { id: string }[] };
  const link = page
    .getByRole("region", { name: uiText(myJobsViewMessages.availableTitle), exact: true })
    .getByRole("listitem")
    .filter({ hasText: task.title });
  return { listed: jobs.some(({ id }) => id === task.id), link };
}

async function expectAvailable(page: Page, organizationSlug: string, task: PersonTask) {
  const { listed, link } = await openAvailable(page, organizationSlug, task);
  expect(listed).toBe(true);
  await link.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

async function expectNotAvailable(page: Page, organizationSlug: string, task: PersonTask) {
  const { listed, link } = await openAvailable(page, organizationSlug, task);
  expect(listed).toBe(false);
  expect(await link.count()).toBe(0);
}

async function claim(page: Page) {
  await jobButton(page, jobMessages.claimTask).click({ timeout: UI_TIMEOUT_MS });
}

async function expectOwner(task: PersonTask, owner: Teammate | null) {
  await vi.waitFor(async () => {
    expect((await readJob(task.id)).ownerUserId).toBe(owner?.userId ?? null);
  }, SAVED);
}

/** Holds each page's claim until every page has sent one, so that they reach go-svc together. */
async function claimTogether(pages: readonly Page[], task: PersonTask) {
  let sent = 0;
  let release = () => {};
  const everyoneSent = new Promise<void>((resolve) => {
    release = resolve;
  });
  const isClaim = (url: URL) => url.pathname.endsWith(`/jobs/${task.id}/claim`);
  for (const page of pages) {
    await page.route(isClaim, async (route) => {
      if (route.request().method() === "POST") {
        sent += 1;
        if (sent === pages.length) release();
        await everyoneSent;
      }
      await route.continue();
    });
  }
  const answers = await Promise.all(
    pages.map(async (page) => {
      const [response] = await Promise.all([
        page.waitForResponse(
          (candidate) =>
            candidate.request().method() === "POST" && isClaim(new URL(candidate.url())),
          { timeout: UI_TIMEOUT_MS },
        ),
        claim(page),
      ]);
      return response.status();
    }),
  );
  await Promise.all(pages.map((page) => page.unroute(isClaim)));
  return answers;
}

describe("a task given to a team", () => {
  useE2eBrowser();

  it(
    "tells every member when it opens, goes to the one who claims it, and back to the others when given back",
    async () => {
      const { page, admin, project, teamId, ana, ben, chloe } = await signInWithTeam("reviewer");
      const { organizationId, organizationSlug } = project;
      const editor = await addTeammate(admin.identity, organizationId, "translator", {
        firstName: "Eve",
        lastName: "Editor",
      });
      const outsider = await addTeammate(admin.identity, organizationId, "reviewer", {
        firstName: "Omar",
        lastName: "Outsider",
      });
      const [postEdit, proofread] = (await seedPersonTasks(project, admin.userId, [
        { title: "Post-edit the checkout", ownerUserId: editor.userId },
        { title: "Proofread the checkout", claimTeamId: teamId },
      ])) as [PersonTask, PersonTask];

      // Nobody is told about a task that still waits.
      await announceChanges([postEdit, proofread]);
      await expectNotices(project, proofread, []);

      expect((await requestAs(editor, "POST", `/jobs/${postEdit.id}/mark-done`)).status).toBe(200);
      await announceChanges([postEdit, proofread]);
      expect(await readJob(proofread.id)).toMatchObject({
        status: "waiting_for_review",
        ownerUserId: null,
      });
      // Each member of the team once, and nobody else: not the admin, not a reviewer outside it.
      const available = (person: Teammate) => ["job_available", person.userId] as const;
      await expectNotices(project, proofread, [available(ana), available(ben), available(chloe)]);

      await switchTo(page, outsider);
      await expectNotAvailable(page, organizationSlug, proofread);
      for (const member of [ben, chloe, ana]) {
        await switchTo(page, member);
        await expectAvailable(page, organizationSlug, proofread);
      }

      // Ana, signed in last, opens it from her notice and claims it.
      await openTaskFromInbox(page, project, proofread, {
        typeLabel: "jobAvailableType",
        button: "claimTask",
      });
      await claim(page);
      await expectToast(page, uiText(jobMessages.taskClaimed));
      await expectOwner(proofread, ana);
      await announceChanges([proofread]);
      // She claimed it herself, so nobody is told.
      await expectNotices(project, proofread, [available(ana), available(ben), available(chloe)]);
      for (const member of [ben, chloe]) {
        await switchTo(page, member);
        await expectNotAvailable(page, organizationSlug, proofread);
      }

      // Given back: nobody has it, and the others are told again, but not Ana.
      await switchTo(page, ana);
      await openTask(page, project, proofread);
      await jobButton(page, jobMessages.releaseTask).click({ timeout: UI_TIMEOUT_MS });
      await expectToast(page, uiText(jobMessages.taskReleased));
      await expectOwner(proofread, null);
      await announceChanges([proofread]);
      await expectNotices(project, proofread, [
        available(ana),
        available(ben),
        available(ben),
        available(chloe),
        available(chloe),
      ]);

      // Someone else can claim it.
      await switchTo(page, ben);
      await expectAvailable(page, organizationSlug, proofread);
      await openTask(page, project, proofread);
      await claim(page);
      await expectToast(page, uiText(jobMessages.taskClaimed));
      await expectOwner(proofread, ben);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "tells the others once when it is claimed and given back before anyone was told",
    async () => {
      const { admin, project, teamId, ana, ben, chloe } = await signInWithTeam("reviewer");
      const [task] = (await seedPersonTasks(project, admin.userId, [
        { title: "Claimed by mistake", claimTeamId: teamId },
      ])) as [PersonTask];
      const available = [ana, ben, chloe].map(({ userId }) => ["job_available", userId] as const);
      await announceChanges([task]);
      await expectNotices(project, task, available);

      // Both changes wait for the same run of the scheduled job.
      for (const action of ["claim", "release"]) {
        expect((await requestAs(ana, "POST", `/jobs/${task.id}/${action}`)).status).toBe(200);
      }
      await announceChanges([task]);
      await expectNotices(project, task, [
        ...available,
        ["job_available", ben.userId],
        ["job_available", chloe.userId],
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "goes to one of two people who claim it at once, and tells the other",
    async () => {
      const { page, admin, project, teamId, ana, ben } = await signInWithTeam("reviewer");
      const [task] = (await seedPersonTasks(project, admin.userId, [
        { title: "Claimed by two", claimTeamId: teamId },
      ])) as [PersonTask];

      const other = await openSecondBrowser(page);
      try {
        await switchTo(page, ana);
        await loginAsIdentity(other.page, ben.identity);
        const pages = [page, other.page];
        for (const each of pages) {
          await openTask(each, project, task);
          await jobButton(each, jobMessages.claimTask).waitFor({
            state: "visible",
            timeout: UI_TIMEOUT_MS,
          });
        }

        const answers = await claimTogether(pages, task);
        expect(answers.toSorted()).toEqual([200, 409]);
        const anaWon = answers[0] === 200;
        const [winner, winnerPage, loserPage] = anaWon
          ? [ana, page, other.page]
          : [ben, other.page, page];
        await expectToast(winnerPage, uiText(jobMessages.taskClaimed));
        await expectToast(loserPage, uiText(jobMessages.taskAlreadyClaimed));
        await expectOwner(task, winner);
        // One change of owner was recorded, the winner's.
        const claims = await db
          .select({ actorUserId: schema.jobChangeEvents.actorUserId })
          .from(schema.jobChangeEvents)
          .where(
            and(
              eq(schema.jobChangeEvents.jobId, task.id),
              eq(schema.jobChangeEvents.type, "job.assignee_changed"),
            ),
          );
        expect(claims).toEqual([{ actorUserId: winner.userId }]);
        // The page of the one who lost now has nothing to claim.
        await jobButton(loserPage, jobMessages.claimTask).waitFor({
          state: "hidden",
          timeout: UI_TIMEOUT_MS,
        });
      } finally {
        await other.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "tells its maker and the localization managers once when nobody claims it in time",
    async () => {
      const { admin, project, teamId, ana, ben, chloe } = await signInWithTeam("reviewer");
      const manager = await addTeammate(
        admin.identity,
        project.organizationId,
        "localization_manager",
        { firstName: "Mia", lastName: "Manager" },
      );
      const [late, claimed] = [
        ...(await seedPersonTasks(project, admin.userId, [
          { title: "Nobody claims this", claimTeamId: teamId, claimWithinHours: 1 },
        ])),
        ...(await seedPersonTasks(project, admin.userId, [
          { title: "Claimed in time", claimTeamId: teamId, claimWithinHours: 1 },
        ])),
      ] as [PersonTask, PersonTask];
      await announceChanges([late, claimed]);
      expect((await requestAs(ana, "POST", `/jobs/${claimed.id}/claim`)).status).toBe(200);
      const told = [ana, ben, chloe].map(({ userId }) => ["job_available", userId] as const);

      // Still within the hour.
      await remind();
      await expectNotices(project, late, told);

      // Two hours later: as if both tasks had opened then.
      for (const task of [late, claimed]) {
        await db
          .update(schema.jobChangeEvents)
          .set({ occurredAt: new Date(Date.now() - 2 * HOUR_MS) })
          .where(
            and(
              eq(schema.jobChangeEvents.jobId, task.id),
              eq(schema.jobChangeEvents.type, "job.created"),
            ),
          );
      }
      const unclaimed = [
        ["job_unclaimed", admin.userId],
        ["job_unclaimed", manager.userId],
      ] as const;
      await remind();
      await expectNotices(project, late, [...told, ...unclaimed]);
      // The next run says nothing new.
      await remind();
      await expectNotices(project, late, [...told, ...unclaimed]);
      await expectNotices(project, claimed, [], "job_unclaimed");
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "can no longer be claimed by someone removed from the team",
    async () => {
      const { page, admin, project, teamId, ana, ben, chloe } = await signInWithTeam("reviewer");
      const [task] = (await seedPersonTasks(project, admin.userId, [
        { title: "Claimed too late", claimTeamId: teamId },
      ])) as [PersonTask];

      // Ana has the task open when the admin removes her from the team.
      await switchTo(page, ana);
      const unroute = await openStaleJobPage(page, project, task.id);
      await jobButton(page, jobMessages.claimTask).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      const removed = await requestAs(
        admin,
        "DELETE",
        `/teams/${teamId}/members/${ana.identity.workosUserId}`,
      );
      expect(removed.status).toBeLessThan(300);

      await claim(page);
      await expectToast(page, uiText(jobMessages.failedToClaimTask));
      await unroute();
      expect(await requestAs(ana, "POST", `/jobs/${task.id}/claim`)).toMatchObject({
        status: 403,
        body: { error: "not_in_task_audience" },
      });
      await expectOwner(task, null);
      await expectNotAvailable(page, project.organizationSlug, task);

      // Only the people still in the team are told, and may claim it.
      await announceChanges([task]);
      await expectNotices(project, task, [
        ["job_available", ben.userId],
        ["job_available", chloe.userId],
      ]);
      expect((await requestAs(ben, "POST", `/jobs/${task.id}/claim`)).status).toBe(200);
      await expectOwner(task, ben);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "is marked done by its owner, and by no other translator",
    async () => {
      // Reviewers and managers may finish anyone's task, so this team is of translators.
      const { page, admin, project, teamId, ana, ben } = await signInWithTeam("translator");
      const [task] = (await seedPersonTasks(project, admin.userId, [
        { title: "Finished by its owner", claimTeamId: teamId },
      ])) as [PersonTask];

      await switchTo(page, ana);
      await openTask(page, project, task);
      await claim(page);
      await expectToast(page, uiText(jobMessages.taskClaimed));
      await expectOwner(task, ana);

      // Ana's tab still shows the task as hers after it went to Ben.
      const unroute = await openStaleJobPage(page, project, task.id);
      expect((await requestAs(ana, "POST", `/jobs/${task.id}/release`)).status).toBe(200);
      expect((await requestAs(ben, "POST", `/jobs/${task.id}/claim`)).status).toBe(200);
      await jobButton(page, jobMessages.markTaskDone).click({ timeout: UI_TIMEOUT_MS });
      await confirmInDialog(page, jobMessages.markTaskDone);
      await expectToast(page, uiText(jobMessages.taskNotAssignedToYou));
      await unroute();
      expect(await readJob(task.id)).toMatchObject({
        status: "waiting_for_review",
        ownerUserId: ben.userId,
      });

      await switchTo(page, ben);
      await openTask(page, project, task);
      await markDone(page);
      await expectToast(page, uiText(jobMessages.taskMarkedDone));
      expect(await readJob(task.id)).toMatchObject({
        status: "succeeded",
        ownerUserId: ben.userId,
      });
    },
    TEST_TIMEOUT_MS,
  );
});
