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
import type { Locator, Page, Response } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { inboxNotificationsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/inbox-notifications.messages";
import { createJobHumanStepsSectionMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/create-job-human-steps-section.messages";
import { jobComesAfterFieldMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-comes-after-field.messages";
import { nativeJobDetailContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { jobTemplateDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/job-template-dialog.messages";
import { jobTemplatesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/job-templates-page-content.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openDialog, useE2eBrowser } from "../fixtures/browser";
import { runCron } from "../helpers/cron";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  addTeammate,
  applyTemplate,
  assignStep,
  chooseOption,
  createTemplate,
  openCreateJobDialog,
  openJobTemplatesPage,
  readChain,
  readChains,
  readJobs,
  readTemplate,
  saveTemplateDialog,
  submitCreateJob,
  switchTo,
  templateCard,
  templatePicker,
} from "../helpers/job-template-fixture";
import { openMembersPage, orgRequest, removeMember } from "../helpers/members";
import { uploadFileInBrowser } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const PAGE_TIMEOUT_MS = 60_000;
/** Time for a click to reach the database. */
const SAVED = { timeout: 15_000, interval: 250 };
/** The import and the AI translation each wait for background work, and three people sign in. */
const TEST_TIMEOUT_MS = 480_000;

const TEMPLATE_NAME = "Hand-over E2E";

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
  await page
    .getByRole("region", { name: uiText(inboxNotificationsMessages.jobPanelLabel) })
    .getByRole("link", { name: uiText(inboxNotificationsMessages.startTask) })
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

type SourceFile = { name: string; content: string; key: string };

const FIRST_FILE: SourceFile = {
  name: "checkout.json",
  content: `{ "pay": "Pay now" }\n`,
  key: "pay",
};
const SECOND_FILE: SourceFile = {
  name: "shipping.json",
  content: `{ "ship": "Ship today" }\n`,
  key: "ship",
};

/** Uploads the files and waits until their strings are in the project. */
async function uploadSources(page: Page, project: NativeProjectFixture, files: SourceFile[]) {
  for (const file of files) {
    await uploadFileInBrowser(page, project, {
      name: file.name,
      mimeType: "application/json",
      content: file.content,
    });
  }
  await vi.waitFor(async () => {
    const keys = await db
      .select({ key: schema.projectTranslationKeys.key })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.projectId, project.projectId));
    expect(keys.map(({ key }) => key).sort()).toEqual(files.map(({ key }) => key).sort());
  }, BACKGROUND_WORK);
}

/**
 * What a job is and who has it: the parts an edit or archive of its template must not change.
 * Sorted by id: one apply makes its tasks in one transaction, so they share a creation time.
 */
function ownership(jobs: Awaited<ReturnType<typeof readJobs>>) {
  return jobs
    .map(({ id, kind, assigneeType, ownerUserId, afterJobId }) => ({
      id,
      kind,
      assigneeType,
      ownerUserId,
      afterJobId,
    }))
    .sort((left, right) => left.id.localeCompare(right.id));
}

/** The next answer go-svc gives to applying the template, or to previewing it with `dryRun`. */
function nextApplyResponse(page: Page, templateId: string, dryRun: boolean): Promise<Response> {
  return page.waitForResponse(
    (response) => {
      const url = new URL(response.url());
      return (
        response.request().method() === "POST" &&
        url.pathname.endsWith(`/job-templates/${templateId}/apply`) &&
        (url.searchParams.get("dryRun") === "true") === dryRun
      );
    },
    { timeout: PAGE_TIMEOUT_MS },
  );
}

/**
 * Opens Settings → Job templates and returns the `Authorization` header it sent to go-svc, so a
 * test can send the requests the page does not offer, as this person.
 */
async function openJobTemplatesPageWithAuthorization(page: Page, organizationSlug: string) {
  const listPath = `/v1/orgs/${organizationSlug}/job-templates`;
  const [request] = await Promise.all([
    page.waitForRequest(
      (candidate) => candidate.method() === "GET" && new URL(candidate.url()).pathname === listPath,
      { timeout: PAGE_TIMEOUT_MS },
    ),
    openJobTemplatesPage(page, organizationSlug),
  ]);
  const { authorization } = await request.allHeaders();
  if (!authorization) {
    throw new Error("The Job templates page sent no Authorization header to go-svc");
  }
  return { authorization, templatesPage: page.getByTestId("page-job-templates") };
}

function templatesPageButton(scope: Locator, message: Parameters<typeof uiText>[0]) {
  return scope.getByRole("button", { name: uiText(message), exact: true });
}

describe("job templates", () => {
  useE2eBrowser();

  // @journey start.template > ai.done > edit.done > review.done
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

      await uploadSources(page, project, [FIRST_FILE]);

      await createTemplate(page, organizationSlug, TEMPLATE_NAME, [postEditor, proofreader]);
      await applyTemplate(page, project, {
        templateName: TEMPLATE_NAME,
        fileNames: [FIRST_FILE.name],
      });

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
  // @journey project.edit.templates
  it(
    "use an edited template's steps for the next job, and leave jobs already made alone",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Job template edit E2E");
      const { organizationId, organizationSlug, projectId } = project;
      const postEditor = await addTeammate(admin, organizationId, "translator", {
        firstName: "First",
        lastName: "Post-editor",
      });
      const proofreader = await addTeammate(admin, organizationId, "reviewer", {
        firstName: "First",
        lastName: "Proofreader",
      });
      const newPostEditor = await addTeammate(admin, organizationId, "translator", {
        firstName: "Second",
        lastName: "Post-editor",
      });
      await uploadSources(page, project, [FIRST_FILE, SECOND_FILE]);

      await createTemplate(page, organizationSlug, TEMPLATE_NAME, [postEditor, proofreader]);
      const created = await readTemplate(organizationId);
      expect(created).toMatchObject({ revision: 1, head: "ai_translate", archivedAt: null });
      expect(created.steps.map(({ step }) => step)).toEqual(["post_edit", "proofread"]);

      await applyTemplate(page, project, {
        templateName: TEMPLATE_NAME,
        fileNames: [FIRST_FILE.name],
      });
      const [firstChain] = await readChains(projectId);
      expect(
        firstChain!.map(({ assigneeType, ownerUserId }) => [assigneeType, ownerUserId]),
      ).toEqual([
        ["agent", null],
        ["user", postEditor.userId],
        ["user", proofreader.userId],
      ]);
      const firstJobs = ownership(await readJobs(projectId));

      // The edit gives the post-edit to someone else and drops the proofread.
      let templatesPage = await openJobTemplatesPage(page, organizationSlug);
      const dialog = await openDialog(
        page,
        templatesPageButton(
          templateCard(templatesPage, TEMPLATE_NAME),
          jobTemplatesPageContentMessages.edit,
        ),
        uiText(jobTemplateDialogMessages.editTitle),
      );
      await assignStep(page, dialog, 1, newPostEditor);
      await dialog
        .getByRole("button", {
          name: uiText(jobTemplateDialogMessages.removeStep, { index: 2 }),
          exact: true,
        })
        .click();
      await saveTemplateDialog(dialog);
      await vi.waitFor(async () => {
        const edited = await readTemplate(organizationId);
        expect(edited).toMatchObject({ id: created.id, revision: 2, head: "ai_translate" });
        expect(edited.steps).toHaveLength(1);
        expect(edited.steps[0]).toMatchObject({
          step: "post_edit",
          assignment: { mode: "direct", workosUserId: newPostEditor.identity.workosUserId },
        });
      }, SAVED);
      expect(ownership(await readJobs(projectId))).toEqual(firstJobs);

      // The next job is made from the edited steps; the first keeps its own.
      await applyTemplate(page, project, {
        templateName: TEMPLATE_NAME,
        fileNames: [SECOND_FILE.name],
      });
      const chains = await readChains(projectId);
      expect(chains).toHaveLength(2);
      expect(ownership(chains[0]!)).toEqual(firstJobs);
      expect(
        chains[1]!.map(({ assigneeType, ownerUserId }) => [assigneeType, ownerUserId]),
      ).toEqual([
        ["agent", null],
        ["user", newPostEditor.userId],
      ]);
      expect(chains[1]![1]!.kind).toBe(chains[0]![1]!.kind);
      const allJobs = ownership(await readJobs(projectId));

      // Archiving takes the template off the settings page and out of the Create job picker.
      templatesPage = await openJobTemplatesPage(page, organizationSlug);
      await templatesPageButton(
        templateCard(templatesPage, TEMPLATE_NAME),
        jobTemplatesPageContentMessages.archive,
      ).click();
      await vi.waitFor(async () => {
        expect((await readTemplate(organizationId)).archivedAt).not.toBeNull();
      }, SAVED);
      await templateCard(templatesPage, TEMPLATE_NAME).waitFor({
        state: "hidden",
        timeout: 30_000,
      });

      const createDialog = await openCreateJobDialog(page, project, [SECOND_FILE.name]);
      await templatePicker(createDialog).click();
      await page
        .getByRole("option", {
          name: uiText(createJobHumanStepsSectionMessages.noTemplate),
          exact: true,
        })
        .waitFor({ state: "visible" });
      expect(await page.getByRole("option", { name: TEMPLATE_NAME, exact: true }).count()).toBe(0);
      await page.keyboard.press("Escape");

      expect(ownership(await readJobs(projectId))).toEqual(allJobs);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.template.refused
  it(
    "refuse to apply a template whose assignee was removed, with a reason",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Job template removed E2E");
      const { organizationId, organizationSlug, projectId } = project;
      const postEditor = await addTeammate(admin, organizationId, "translator", {
        firstName: "Staying",
        lastName: "Post-editor",
      });
      const proofreader = await addTeammate(admin, organizationId, "reviewer", {
        firstName: "Leaving",
        lastName: "Proofreader",
      });
      await uploadSources(page, project, [FIRST_FILE]);
      await createTemplate(page, organizationSlug, TEMPLATE_NAME, [postEditor, proofreader]);
      const template = await readTemplate(organizationId);

      await openMembersPage(page, admin);
      await removeMember(page, proofreader.identity.email);
      // The template still names them: removing a member does not rewrite templates.
      expect(template.steps[1]).toMatchObject({
        assignment: { mode: "direct", workosUserId: proofreader.identity.workosUserId },
      });
      expect((await readTemplate(organizationId)).steps).toEqual(template.steps);

      const createDialog = await openCreateJobDialog(page, project, [FIRST_FILE.name]);
      const preview = nextApplyResponse(page, template.id, true);
      await chooseOption(page, templatePicker(createDialog), TEMPLATE_NAME);
      const previewResponse = await preview;
      expect(previewResponse.status()).toBe(400);
      const previewBody = (await previewResponse.json()) as { error: string; message: string };
      expect(previewBody).toMatchObject({ error: "assignee_not_found" });
      // The preview shows go-svc's reason, so the person can tell why before submitting.
      await createDialog
        .getByRole("status", {
          name: uiText(createJobHumanStepsSectionMessages.previewLabel),
          exact: true,
        })
        .getByText(previewBody.message, { exact: true })
        .waitFor({ state: "visible", timeout: 30_000 });

      const applied = nextApplyResponse(page, template.id, false);
      await submitCreateJob(createDialog);
      const appliedResponse = await applied;
      expect(appliedResponse.status()).toBe(400);
      const appliedBody = (await appliedResponse.json()) as { error: string; message: string };
      expect(appliedBody).toMatchObject({ error: "assignee_not_found" });
      // Submitting anyway says why in a toast.
      await page
        .locator("[data-sonner-toast]")
        .getByText(appliedBody.message, { exact: true })
        .waitFor({ state: "visible", timeout: 30_000 });

      // Nothing was made, so the removed person was given nothing, and the dialog stays open.
      expect(await createDialog.isVisible()).toBe(true);
      expect(await readJobs(projectId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.edit.templates.roles
  it(
    "show templates to a translator read-only, and refuse their changes through the API",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Job template roles E2E");
      const { organizationId, organizationSlug } = project;
      const translator = await addTeammate(admin, organizationId, "translator", {
        firstName: "Read-only",
        lastName: "Translator",
      });
      const proofreader = await addTeammate(admin, organizationId, "reviewer", {
        firstName: "Template",
        lastName: "Proofreader",
      });
      await createTemplate(page, organizationSlug, TEMPLATE_NAME, [translator, proofreader]);
      const template = await readTemplate(organizationId);

      await switchTo(page, translator);
      const { authorization, templatesPage } = await openJobTemplatesPageWithAuthorization(
        page,
        organizationSlug,
      );
      const card = templateCard(templatesPage, TEMPLATE_NAME);
      await templatesPageButton(card, jobTemplatesPageContentMessages.view).waitFor({
        state: "visible",
        timeout: 30_000,
      });
      expect(
        await templatesPageButton(templatesPage, jobTemplatesPageContentMessages.addButton).count(),
      ).toBe(0);
      expect(await templatesPageButton(card, jobTemplatesPageContentMessages.edit).count()).toBe(0);
      expect(await templatesPageButton(card, jobTemplatesPageContentMessages.archive).count()).toBe(
        0,
      );

      const body = {
        name: "Renamed by a translator",
        description: "",
        head: template.head,
        steps: template.steps,
      };
      const refused = [
        await orgRequest(authorization, organizationSlug, "POST", "/job-templates", body),
        await orgRequest(
          authorization,
          organizationSlug,
          "PATCH",
          `/job-templates/${template.id}`,
          { ...body, expectedRevision: template.revision },
        ),
        await orgRequest(
          authorization,
          organizationSlug,
          "POST",
          `/job-templates/${template.id}/archive`,
        ),
      ];
      expect(refused.map(({ status }) => status)).toEqual([403, 403, 403]);
      // Reading is allowed, so the refusals are about the role, not the session.
      expect(
        (await orgRequest(authorization, organizationSlug, "GET", `/job-templates/${template.id}`))
          .status,
      ).toBe(200);
      expect(await readTemplate(organizationId)).toEqual(template);
    },
    TEST_TIMEOUT_MS,
  );
});
