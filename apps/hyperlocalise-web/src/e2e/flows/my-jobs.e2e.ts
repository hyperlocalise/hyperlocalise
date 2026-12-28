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
/*
 * My jobs as a linguist's work list: what needs them first, what they may claim, and which button
 * each row has.
 */
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { myJobsMessages as messages } from "@/packages/jobs/tracking-jobs/my-jobs.messages";
import { nativeJobDetailContentMessages as jobMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { jobActionsMessages } from "@/packages/jobs/completing-jobs/job-actions.messages";

import { waitForDone } from "../helpers/done-mark";
import { getE2ePage, loginAsAdmin, loginAsIdentity, useE2eBrowser } from "../fixtures/browser";
import { openSecondBrowser } from "../helpers/access-fixture";
import { seedSourceFile } from "../helpers/content-editor-fixture";
import { provisionCrowdinMyJobs } from "../helpers/crowdin-jobs-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { jobButton } from "../helpers/job-page-fixture";
import { addTeammate, switchTo, type Teammate } from "../helpers/job-template-fixture";
import { chooseStatus, searchBox, waitForListQuery } from "../helpers/jobs-list-toolbar";
import { createTeam } from "../helpers/library-fixture";
import {
  expectRowsInOrder,
  expectSections,
  myJobRow,
  myJobsSection,
  myJobsTab,
  openMyJobs,
  seedMyJobs,
  unfoldSection,
  type MyJobSeed,
} from "../helpers/my-jobs-fixture";
import {
  expectAvailable,
  expectNotAvailable,
  joinTeam,
  requestAs,
  seedPersonTasks,
  type PersonTask,
} from "../helpers/person-task-fixture";
import { uiText } from "../helpers/ui-text";
import { nothingFoundTitles } from "@/components/ui/nothing-found.messages";

const UI_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 240_000;
/** How many rows a section shows before its Show more button. */
const ROWS_SHOWN = 10;
/** The most jobs go-svc returns in one list. */
const JOBS_PER_ANSWER = 100;

/** An admin with a project in French, German and Spanish, and a translator in its team. */
async function signInWithLinguist() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "My jobs E2E", {
    targetLocales: ["fr-FR", "de-DE", "es-ES"],
  });
  const linguist = await addTeammate(identity, project.organizationId, "translator", {
    firstName: "Lina",
    lastName: "Linguist",
  });
  const admin = { identity, userId: project.userId };
  const file = await seedSourceFile(project, "locales/checkout.json", [
    { key: "cart.pay", sourceText: "Pay now", text: "Payer" },
  ]);
  /** A post-edit of the file, made by the admin and given to the linguist. */
  const task = (title: string, over: Partial<MyJobSeed> = {}): MyJobSeed => ({
    title,
    status: "waiting_for_review",
    step: "edit",
    makerUserId: admin.userId,
    ownerUserId: linguist.userId,
    file,
    ...over,
  });
  return { page, admin, project, linguist, file, task };
}

function notice(page: Page, message: Parameters<typeof uiText>[0]) {
  return page.getByTestId("page-my-jobs").getByText(uiText(message), { exact: true });
}

describe("My jobs", () => {
  useE2eBrowser();

  // @journey home.jobs.mine
  it(
    "puts failed work first, then the nearest due date, and gives each row the button it needs",
    async () => {
      const { page, admin, project, linguist, task } = await signInWithLinguist();
      const { organizationSlug } = project;
      // Seeded in another order than the page's.
      const [noDate, late, soon, failed, noFile] = await seedMyJobs(project, [
        task("No due date"),
        task("Due next week", { dueInDays: 7 }),
        task("Due tomorrow", { dueInDays: 1, updatedDaysAgo: 3 }),
        task("Failed translation", { status: "failed", step: "translate", updatedDaysAgo: 5 }),
        task("Without a file", { file: undefined, dueInDays: 10 }),
      ]);
      const [running, next, oldWithDate] = await seedMyJobs(project, [
        task("Running translation", { status: "running", step: "translate", dueInDays: 3 }),
        // It opens when the post-edit is done, so there is nothing to do on it yet.
        task("Proofread after it", {
          status: "queued",
          step: "proofread",
          afterJobId: soon,
          dueInDays: 2,
        }),
        // Nobody touched it for 40 days, but its due date keeps it with live work.
        task("Old but due", {
          status: "running",
          step: "translate",
          updatedDaysAgo: 40,
          dueInDays: 1,
        }),
      ]);
      const [oldest, old] = await seedMyJobs(project, [
        task("Quiet for 50 days", { status: "running", step: "translate", updatedDaysAgo: 50 }),
        task("Quiet for 31 days", { status: "running", step: "translate", updatedDaysAgo: 31 }),
      ]);
      const [cancelled, done] = await seedMyJobs(project, [
        task("Cancelled", { status: "cancelled", updatedDaysAgo: 2 }),
        task("Finished", { status: "succeeded", updatedDaysAgo: 1 }),
      ]);
      // Someone else's work is not on the page.
      const [othersJob] = await seedMyJobs(project, [
        task("Not mine", { ownerUserId: admin.userId }),
      ]);

      await switchTo(page, linguist);
      await openMyJobs(page, organizationSlug);
      await expectSections(page, ["attention", "in_progress", "stale", "completed"]);
      await expectRowsInOrder(page, "attention", [failed!, soon!, late!, noFile!, noDate!]);
      await expectRowsInOrder(page, "in_progress", [oldWithDate!, next!, running!]);
      // The other two start folded, with the last updated job on top.
      await expectRowsInOrder(page, "stale", []);
      await expectRowsInOrder(page, "completed", []);
      await unfoldSection(page, "stale");
      await unfoldSection(page, "completed");
      await expectRowsInOrder(page, "stale", [old!, oldest!]);
      await expectRowsInOrder(page, "completed", [done!, cancelled!]);
      expect(await myJobRow(page, othersJob!).count()).toBe(0);

      const button = (jobId: string, message: Parameters<typeof uiText>[0]) =>
        myJobRow(page, jobId).getByRole("link", { name: uiText(message), exact: true });
      for (const [jobId, message] of [
        [failed!, messages.actionViewError],
        [soon!, messages.actionReview],
        // Without a file there is no editor to open.
        [noFile!, messages.actionDetails],
        [running!, messages.actionOpenEditor],
        [done!, messages.actionOpenEditor],
      ] as const) {
        await button(jobId, message).waitFor({ state: "visible" });
      }
      // The title is the only link on these.
      for (const jobId of [next!, cancelled!]) {
        expect(await myJobRow(page, jobId).getByRole("link").count()).toBe(1);
      }

      expect(await button(failed!, messages.actionViewError).getAttribute("href")).toBe(
        `/org/${organizationSlug}/projects/${project.projectId}/jobs/${failed}`,
      );
      await button(soon!, messages.actionReview).click();
      await page.waitForURL((url) => url.pathname.endsWith(`/jobs/${soon}/strings`), {
        timeout: UI_TIMEOUT_MS,
      });
      await page.getByText("Pay now").first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.jobs.mine
  it(
    "shows a file sent to three languages as one row, and keeps the steps of a chain apart",
    async () => {
      const { page, project, linguist, task } = await signInWithLinguist();
      const locales = ["fr-FR", "de-DE", "es-ES"];
      const languageJobs = await seedMyJobs(
        project,
        locales.map((targetLocale) => task("Spring launch", { targetLocale })),
      );
      const [postEdit] = await seedMyJobs(project, [
        task("Post-edit", { status: "succeeded", updatedDaysAgo: 1 }),
      ]);
      const [proofread, secondProofread] = await seedMyJobs(project, [
        task("Proofread", {
          status: "succeeded",
          step: "proofread",
          afterJobId: postEdit,
          updatedDaysAgo: 1,
        }),
        task("Proofread", {
          status: "succeeded",
          step: "proofread",
          afterJobId: postEdit,
          updatedDaysAgo: 1,
        }),
      ]);

      await switchTo(page, linguist);
      await openMyJobs(page, project.organizationSlug);
      const attention = myJobsSection(page, "attention");
      const group = attention.getByRole("button", {
        name: "Spring launch",
      });
      await group.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await expectRowsInOrder(page, "attention", []);
      await group.click();
      await expect
        .poll(() =>
          attention
            .locator("[data-job-id]")
            .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-job-id")).sort()),
        )
        .toEqual([...languageJobs].sort());
      for (const [index, jobId] of languageJobs.entries()) {
        const review = myJobRow(page, jobId).getByRole("link", {
          name: uiText(messages.actionReview),
          exact: true,
        });
        expect(await review.getAttribute("href")).toContain(`targetLocale=${locales[index]}`);
      }

      // Two proofreads of one language are two pieces of work, and so is the post-edit.
      await unfoldSection(page, "completed");
      const completed = myJobsSection(page, "completed");
      await expect.poll(() => completed.locator("[data-job-id]").count()).toBe(3);
      for (const jobId of [postEdit!, proofread!, secondProofread!]) {
        await myJobRow(page, jobId).waitFor({ state: "visible" });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.jobs.mine
  it(
    "moves a claimed task to the person's own list, and takes away work that is given to someone else or cancelled",
    async () => {
      const { page, admin, project, linguist: ana } = await signInWithLinguist();
      const { organizationId, organizationSlug } = project;
      const ben = await addTeammate(admin.identity, organizationId, "translator", {
        firstName: "Ben",
        lastName: "Linguist",
      });
      const teamId = await createTeam(organizationId, "French team");
      await joinTeam(teamId, [ana, ben]);
      const [task] = (await seedPersonTasks(project, admin.userId, [
        { title: "Post-edit the checkout", claimTeamId: teamId },
      ])) as [PersonTask];

      const other = await openSecondBrowser(page);
      try {
        await loginAsIdentity(other.page, ben.identity);
        await switchTo(page, ana);
        await expectAvailable(other.page, organizationSlug, task);
        await expectAvailable(page, organizationSlug, task);
        // Nobody has it, so it is on nobody's own list.
        await notice(page, messages.emptyAssigned).waitFor({ state: "visible" });

        await page
          .getByRole("region", { name: uiText(messages.availableTitle), exact: true })
          .getByRole("listitem")
          .filter({ hasText: task.title })
          .getByRole("link", { name: uiText(messages.availableAction), exact: true })
          .click();
        await jobButton(page, jobActionsMessages.claimTask).click({ timeout: UI_TIMEOUT_MS });
        await waitForDone(page, jobMessages.taskClaimed);
        await expectNotAvailable(page, organizationSlug, task);
        await expectRowsInOrder(page, "attention", [task.id]);
        await expectNotAvailable(other.page, organizationSlug, task);
        await notice(other.page, messages.emptyAssigned).waitFor({ state: "visible" });

        // Given back, it is on offer again.
        expect((await requestAs(ana, "POST", `/jobs/${task.id}/release`)).status).toBe(200);
        await expectAvailable(page, organizationSlug, task);
        await notice(page, messages.emptyAssigned).waitFor({ state: "visible" });

        const giveTo = async (person: Teammate) => {
          const answer = await requestAs(admin, "POST", "/jobs/bulk", {
            action: "update",
            jobIds: [task.id],
            changes: { ownerWorkosUserId: person.identity.workosUserId },
          });
          expect(answer.status, JSON.stringify(answer.body)).toBe(200);
        };
        await giveTo(ana);
        await openMyJobs(page, organizationSlug);
        await expectRowsInOrder(page, "attention", [task.id]);

        // The manager gives it to Ben: it leaves Ana's list for his.
        await giveTo(ben);
        await openMyJobs(page, organizationSlug);
        await notice(page, messages.emptyAssigned).waitFor({
          state: "visible",
          timeout: UI_TIMEOUT_MS,
        });
        await openMyJobs(other.page, organizationSlug);
        await expectRowsInOrder(other.page, "attention", [task.id]);

        // Cancelled, it asks nothing more of him.
        expect((await requestAs(admin, "POST", `/jobs/${task.id}/cancel`, {})).status).toBe(200);
        await openMyJobs(other.page, organizationSlug);
        await expectSections(other.page, ["completed"]);
        await notice(other.page, messages.allCaughtUpTitle).waitFor({ state: "visible" });
        await unfoldSection(other.page, "completed");
        await expectRowsInOrder(other.page, "completed", [task.id]);
        expect(await myJobRow(other.page, task.id).getByRole("link").count()).toBe(1);
      } finally {
        await other.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.jobs.mine
  it(
    "keeps search and filters after a reload, and shows an old open task behind a hundred finished ones",
    async () => {
      const { page, project, linguist, task } = await signInWithLinguist();
      const open = await seedMyJobs(
        project,
        Array.from({ length: ROWS_SHOWN + 2 }, (_, index) =>
          task(`Open task ${index + 1}`, { dueInDays: index + 1, updatedDaysAgo: 5 }),
        ),
      );
      const [failed] = await seedMyJobs(project, [
        task("Broken import", { status: "failed", step: "translate", updatedDaysAgo: 6 }),
      ]);
      // All updated after the open ones, and more than one answer holds.
      await seedMyJobs(
        project,
        Array.from({ length: JOBS_PER_ANSWER + 1 }, (_, index) =>
          task(`Finished task ${index + 1}`, { status: "succeeded", file: undefined }),
        ),
      );

      await switchTo(page, linguist);
      await openMyJobs(page, project.organizationSlug);
      const inOrder = [failed!, ...open];
      await expectRowsInOrder(page, "attention", inOrder.slice(0, ROWS_SHOWN));
      const showMore = myJobsSection(page, "attention").getByRole("button", {
        name: uiText(messages.showMore, { count: inOrder.length - ROWS_SHOWN }),
        exact: true,
      });
      await showMore.click();
      await expectRowsInOrder(page, "attention", inOrder);
      await showMore.waitFor({ state: "hidden" });

      await searchBox(page).fill("Open task 1");
      const found = [open[0]!, ...open.slice(9)];
      await expectRowsInOrder(page, "attention", found);
      await expectSections(page, ["attention"]);
      await waitForListQuery(page, { search: "Open task 1" });
      await page.reload({ waitUntil: "domcontentloaded" });
      await expectRowsInOrder(page, "attention", found);
      expect(await searchBox(page).inputValue()).toBe("Open task 1");

      await searchBox(page).fill("");
      await waitForListQuery(page, {});
      await chooseStatus(page, "failed");
      await expectRowsInOrder(page, "attention", [failed!]);
      await waitForListQuery(page, { status: "failed" });
      await page.reload({ waitUntil: "domcontentloaded" });
      await expectRowsInOrder(page, "attention", [failed!]);
      await expectSections(page, ["attention"]);

      await searchBox(page).fill("Nothing has this name");
      await page
        .getByText(uiText(nothingFoundTitles.jobs, { query: "Nothing has this name" }), {
          exact: true,
        })
        .waitFor({ state: "visible" });
      await expectSections(page, []);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.jobs.mine
  it(
    "opens on Created for someone who only started jobs, and on Assigned for a linguist",
    async () => {
      const { page, project, linguist, task } = await signInWithLinguist();
      const [first, second] = await seedMyJobs(project, [
        task("Post-edit the checkout", { dueInDays: 1 }),
        task("AI translation", { status: "queued", step: "translate", ownerUserId: null }),
      ]);
      const selected = (tab: "assigned" | "created") =>
        expect
          .poll(() => myJobsTab(page, tab).getAttribute("aria-selected"), {
            timeout: UI_TIMEOUT_MS,
          })
          .toBe("true");

      // The admin made both jobs. A queued one is not theirs to start.
      await openMyJobs(page, project.organizationSlug);
      await expectRowsInOrder(page, "attention", [first!]);
      await selected("created");
      await expectRowsInOrder(page, "in_progress", [second!]);
      await myJobsTab(page, "assigned").click();
      await notice(page, messages.emptyAssigned).waitFor({ state: "visible" });
      await waitForListQuery(page, { list: "assigned" });
      // A chosen tab stays open after a reload.
      await page.reload({ waitUntil: "domcontentloaded" });
      await notice(page, messages.emptyAssigned).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      await selected("assigned");

      await switchTo(page, linguist);
      await openMyJobs(page, project.organizationSlug);
      await expectRowsInOrder(page, "attention", [first!]);
      await selected("assigned");
      await myJobsTab(page, "created").click();
      await notice(page, messages.emptyCreated).waitFor({ state: "visible" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.jobs.mine
  it(
    "lists the person's Crowdin tasks beside their own jobs, by due date",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const { organizationSlug, project, tasks, nativeJobIds } =
        await provisionCrowdinMyJobs(identity);

      await openMyJobs(page, organizationSlug);
      const crowdinRow = (taskTitle: string) =>
        page.locator("[data-my-jobs-section] [data-job-id]").filter({ hasText: taskTitle });
      await crowdinRow(tasks.inReview.title).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const titles = (section: "attention" | "in_progress") =>
        myJobsSection(page, section)
          .locator("[data-job-id]")
          .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-job-id")));
      const crowdinId = async (taskTitle: string) =>
        (await crowdinRow(taskTitle).getAttribute("data-job-id"))!;
      // Ours is due tomorrow, Crowdin's in two days, ours in three.
      expect(await titles("attention")).toEqual([
        nativeJobIds.dueTomorrow,
        await crowdinId(tasks.inReview.title),
        nativeJobIds.dueInThreeDays,
      ]);
      expect(await titles("in_progress")).toEqual([await crowdinId(tasks.translate.title)]);
      // A task given to someone else on the same project is not on the page.
      expect(await crowdinRow(tasks.withLeaver.title).count()).toBe(0);
      await crowdinRow(tasks.inReview.title).getByText(project.name).waitFor();
      await crowdinRow(tasks.inReview.title)
        .getByRole("link", { name: uiText(messages.actionReview), exact: true })
        .waitFor();
    },
    TEST_TIMEOUT_MS,
  );
});
