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
import { and, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { inboxNotificationsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/inbox-notifications.messages";
import { createJobDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/create-job-dialog.messages";
import { createJobHumanStepsSectionMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/create-job-human-steps-section.messages";
import { jobsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-page-content.messages";
import { jobComesAfterFieldMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-comes-after-field.messages";
import { nativeJobDetailContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { jobTemplateDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/job-template-dialog.messages";
import { jobTemplatesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/job-templates-page-content.messages";
import { jobTemplateAssignmentFieldsMessages } from "@/components/job-templates/job-template-assignment-fields.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openDialog,
  openPage,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { runCron } from "../helpers/cron";
import type { EmulatorIdentity, PersonName } from "../helpers/emulator-identity";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { uploadFileInBrowser } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const PAGE_TIMEOUT_MS = 60_000;
/** Time for a click to reach the database. */
const SAVED = { timeout: 15_000, interval: 250 };
/** The import and the AI translation each wait for background work, and three people sign in. */
const TEST_TIMEOUT_MS = 480_000;

const SOURCE_FILE_NAME = "checkout.json";
const SOURCE_FILE = `{ "pay": "Pay now" }\n`;
const TEMPLATE_NAME = "Hand-over E2E";

type Teammate = { identity: EmulatorIdentity; userId: string; displayName: string };

/** A new member of the project's team, who has not signed in yet. */
async function addTeammate(
  owner: EmulatorIdentity,
  organizationId: string,
  role: OrganizationMembershipRole,
  name: PersonName,
): Promise<Teammate> {
  const identity = await provisionWorkspaceMember(owner, role, name);
  const [user] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.workosUserId, identity.workosUserId));
  await ensureDefaultWorkspaceTeamMembership({ organizationId, userId: user!.id });
  return { identity, userId: user!.id, displayName: `${name.firstName} ${name.lastName}` };
}

async function switchTo(page: Page, teammate: Teammate) {
  await page.context().clearCookies();
  await loginAsIdentity(page, teammate.identity);
}

/** Opens a select and picks an option, which shows outside the dialog. */
async function chooseOption(page: Page, trigger: Locator, name: string) {
  await trigger.click();
  const option = page.getByRole("option", { name, exact: true });
  await option.click();
  await option.waitFor({ state: "hidden" });
}

/** Makes a template on the settings page: AI translation, a post-edit, then a proofread. */
async function createTemplate(
  page: Page,
  organizationSlug: string,
  people: { postEditor: Teammate; proofreader: Teammate },
) {
  await page.goto(e2eUrl(organizationPath(organizationSlug, "/settings/job-templates")), {
    waitUntil: "domcontentloaded",
    timeout: PAGE_TIMEOUT_MS,
  });
  // A new template starts as MTPE, which has these steps.
  const dialog = await openDialog(
    page,
    page.getByRole("button", {
      name: uiText(jobTemplatesPageContentMessages.addButton),
      exact: true,
    }),
    uiText(jobTemplateDialogMessages.createTitle),
  );
  await dialog
    .getByRole("textbox", { name: uiText(jobTemplateDialogMessages.nameLabel), exact: true })
    .fill(TEMPLATE_NAME);

  for (const [index, person] of [people.postEditor, people.proofreader].entries()) {
    const step = dialog.getByRole("listitem", {
      name: uiText(jobTemplateDialogMessages.stepHeading, { index: index + 1 }),
      exact: true,
    });
    await chooseOption(
      page,
      step.getByLabel(uiText(jobTemplateAssignmentFieldsMessages.modeLabel), { exact: true }),
      uiText(jobTemplateAssignmentFieldsMessages.modeDirect),
    );
    await chooseOption(
      page,
      step.getByLabel(uiText(jobTemplateAssignmentFieldsMessages.personLabel), { exact: true }),
      person.displayName,
    );
  }

  await dialog
    .getByRole("button", { name: uiText(jobTemplateDialogMessages.save), exact: true })
    .click();
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });
}

/** Creates the job for the uploaded file with the template's steps, on the project's Jobs page. */
async function applyTemplate(page: Page, project: NativeProjectFixture) {
  await openPage(
    page,
    organizationPath(project.organizationSlug, `/projects/${project.projectId}/jobs`),
    "page-project-jobs",
  );
  // The menu does not open before the page hydrates.
  await waitForSettledPage(page);
  await page
    .getByRole("button", { name: uiText(jobsPageContentMessages.createJob), exact: true })
    .click();
  await page
    .getByRole("menuitem", { name: uiText(jobsPageContentMessages.createJobFromFiles) })
    .click();

  const dialog = page.getByRole("dialog", { name: uiText(createJobDialogMessages.title) });
  await dialog
    .getByRole("checkbox", { name: SOURCE_FILE_NAME, exact: true })
    .check({ timeout: 30_000 });
  await chooseOption(
    page,
    dialog.getByLabel(uiText(createJobHumanStepsSectionMessages.templateLabel), { exact: true }),
    TEMPLATE_NAME,
  );
  await dialog
    .getByRole("button", { name: uiText(createJobDialogMessages.submit), exact: true })
    .click();
  await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
}

async function readJobs(projectId: string) {
  return db
    .select({
      id: schema.jobs.id,
      status: schema.jobs.status,
      assigneeType: schema.jobs.assigneeType,
      ownerUserId: schema.jobs.ownerUserId,
      afterJobId: schema.jobs.afterJobId,
    })
    .from(schema.jobs)
    .where(eq(schema.jobs.projectId, projectId));
}

/** The project's jobs in the order they come after each other. */
async function readChain(projectId: string) {
  const jobs = await readJobs(projectId);
  const chain: typeof jobs = [];
  let next = jobs.find((job) => job.afterJobId === null);
  while (next) {
    const current = next;
    chain.push(current);
    next = jobs.find((job) => job.afterJobId === current.id);
  }
  // A job outside the chain would be missing from it.
  expect(chain).toHaveLength(jobs.length);
  return chain;
}

async function readStatuses(projectId: string) {
  return (await readChain(projectId)).map(({ status }) => status);
}

/**
 * Who was told that their task opened, oldest first. Being given a task is another notice, which
 * people get before they can start.
 */
async function readOpenedNotices(projectId: string) {
  return db
    .select({
      jobId: schema.issueNotifications.jobId,
      recipientUserId: schema.issueNotifications.recipientUserId,
    })
    .from(schema.issueNotifications)
    .where(
      and(
        eq(schema.issueNotifications.projectId, projectId),
        eq(schema.issueNotifications.type, "job_opened"),
      ),
    )
    .orderBy(schema.issueNotifications.createdAt);
}

/** Opens a task from the Inbox notice that says it can start. */
async function openTaskFromInbox(page: Page, organizationSlug: string, jobId: string) {
  await page.goto(e2eUrl(organizationPath(organizationSlug, "/inbox")), {
    waitUntil: "domcontentloaded",
    timeout: PAGE_TIMEOUT_MS,
  });
  await page
    .getByRole("link")
    .filter({ hasText: uiText(inboxNotificationsMessages.jobOpened) })
    .click({ timeout: 30_000 });
  // A link that looks like a button, and has that role.
  await page
    .getByRole("region", { name: uiText(inboxNotificationsMessages.jobPanelLabel) })
    .getByRole("button", { name: uiText(inboxNotificationsMessages.startTask) })
    .click();
  await page.waitForURL((url) => url.pathname.endsWith(`/jobs/${jobId}`), {
    timeout: PAGE_TIMEOUT_MS,
  });
}

function markDoneButton(scope: Page | Locator) {
  return scope.getByRole("button", {
    name: uiText(nativeJobDetailContentMessages.markTaskDone),
    exact: true,
  });
}

/** Marks the task on the open page done, and confirms it. */
async function markDone(page: Page) {
  await markDoneButton(page).click({ timeout: 30_000 });
  await markDoneButton(page.getByRole("alertdialog")).click();
}

describe("job templates", () => {
  useE2eBrowser();

  it(
    "open each step when the one before it is done, and tell its owner",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Job template E2E");
      const { organizationId, organizationSlug, projectId } = project;
      const postEditor = await addTeammate(admin, organizationId, "translator", {
        firstName: "Post-edit",
        lastName: "Owner",
      });
      const proofreader = await addTeammate(admin, organizationId, "reviewer", {
        firstName: "Proofread",
        lastName: "Owner",
      });

      await uploadFileInBrowser(page, project, {
        name: SOURCE_FILE_NAME,
        mimeType: "application/json",
        content: SOURCE_FILE,
      });
      await vi.waitFor(async () => {
        const keys = await db
          .select({ key: schema.projectTranslationKeys.key })
          .from(schema.projectTranslationKeys)
          .where(eq(schema.projectTranslationKeys.projectId, projectId));
        expect(keys).toEqual([{ key: "pay" }]);
      }, BACKGROUND_WORK);

      await createTemplate(page, organizationSlug, { postEditor, proofreader });
      await applyTemplate(page, project);

      const chain = await readChain(projectId);
      expect(chain).toHaveLength(3);
      const [aiJob, postEdit, proofread] = chain;
      expect(aiJob).toMatchObject({ assigneeType: "agent" });
      expect(postEdit).toMatchObject({ status: "queued", ownerUserId: postEditor.userId });
      expect(proofread).toMatchObject({ status: "queued", ownerUserId: proofreader.userId });

      // The AI translation ends by itself. The scheduled job then opens the first person's task.
      await vi.waitFor(async () => {
        expect(await readStatuses(projectId)).toEqual(["succeeded", "queued", "queued"]);
      }, BACKGROUND_WORK);
      expect(await readOpenedNotices(projectId)).toEqual([]);
      await runCron("job-change-events");
      expect(await readStatuses(projectId)).toEqual(["succeeded", "waiting_for_review", "queued"]);
      const postEditOpened = { jobId: postEdit!.id, recipientUserId: postEditor.userId };
      expect(await readOpenedNotices(projectId)).toEqual([postEditOpened]);

      await switchTo(page, postEditor);
      await openTaskFromInbox(page, organizationSlug, postEdit!.id);
      await markDone(page);
      await vi.waitFor(async () => {
        expect(await readStatuses(projectId)).toEqual(["succeeded", "succeeded", "queued"]);
      }, SAVED);

      // Until the scheduled job runs, the next person has the task but cannot finish it.
      await switchTo(page, proofreader);
      await page.goto(
        e2eUrl(organizationPath(organizationSlug, `/projects/${projectId}/jobs/${proofread!.id}`)),
        { waitUntil: "domcontentloaded", timeout: PAGE_TIMEOUT_MS },
      );
      await page
        .getByText(uiText(jobComesAfterFieldMessages.waiting))
        .waitFor({ state: "visible", timeout: 30_000 });
      expect(await markDoneButton(page).count()).toBe(0);
      expect(await readOpenedNotices(projectId)).toEqual([postEditOpened]);

      await runCron("job-change-events");
      expect(await readStatuses(projectId)).toEqual([
        "succeeded",
        "succeeded",
        "waiting_for_review",
      ]);
      const allOpened = [
        postEditOpened,
        { jobId: proofread!.id, recipientUserId: proofreader.userId },
      ];
      expect(await readOpenedNotices(projectId)).toEqual(allOpened);

      await openTaskFromInbox(page, organizationSlug, proofread!.id);
      await markDone(page);
      await vi.waitFor(async () => {
        expect(await readStatuses(projectId)).toEqual(["succeeded", "succeeded", "succeeded"]);
      }, SAVED);

      // Nothing comes after the last step, so nobody else is told to start.
      await runCron("job-change-events");
      expect(await readOpenedNotices(projectId)).toEqual(allOpened);
    },
    TEST_TIMEOUT_MS,
  );
});
