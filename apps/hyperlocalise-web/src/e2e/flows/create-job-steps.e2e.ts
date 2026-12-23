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
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Locator, Page, Response } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { createJobDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/create-job-dialog.messages";
import { nativeJobDetailContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { projectFileMoveDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-move-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { db, schema } from "@/lib/database/client";
import { taskOverlapErrorMessages } from "@/lib/projects/jobs/task-overlap-error.messages";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { runCron } from "../helpers/cron";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  addTeammate,
  openCreateJobDialog,
  submitCreateJob,
  switchTo,
  type Teammate,
} from "../helpers/job-template-fixture";
import {
  chooseFileAction,
  fileRow,
  openFilesPage,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";

const PAGE_TIMEOUT_MS = 60_000;
/** Time for a click to reach the database. */
const SAVED = { timeout: 15_000, interval: 250 };
/** Uploads and the AI translation wait for background work, and people sign in in turn. */
const TEST_TIMEOUT_MS = 480_000;

/** Three target languages, so a job can take two of them. */
const LOCALES = ["de-DE", "fr-FR", "ja-JP"];
const PICKED_LOCALES = ["de-DE", "fr-FR"];

type SourceFile = { name: string; content: string; key: string };

const CHECKOUT: SourceFile = {
  name: "checkout.json",
  content: `{ "pay": "Pay now" }\n`,
  key: "pay",
};
const SHIPPING: SourceFile = {
  name: "shipping.json",
  content: `{ "ship": "Ship today" }\n`,
  key: "ship",
};
const LEGAL: SourceFile = {
  name: "legal.json",
  content: `{ "terms": "Terms of sale" }\n`,
  key: "terms",
};
const EXTRA: SourceFile = {
  name: "extra.json",
  content: `{ "later": "Coming later" }\n`,
  key: "later",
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

/** Moves an uploaded file to a new path with the Files page's Move dialog. */
async function moveFile(page: Page, project: NativeProjectFixture, from: string, to: string) {
  await openFilesPage(page, project, from);
  await chooseFileAction(page, from, projectFileTreeContextMenuMessages.moveFile);
  const dialog = page.getByRole("dialog", {
    name: uiPattern(projectFileMoveDialogMessages.title),
  });
  await dialog.getByLabel(uiText(projectFileMoveDialogMessages.pathLabel)).fill(to);
  await dialog.getByRole("button", { name: uiText(projectFileMoveDialogMessages.confirm) }).click();
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });
  await fileRow(page, to).waitFor({ state: "visible", timeout: 30_000 });
}

/** The stored file of each project file, by path. */
async function storedFileIds(projectId: string) {
  const rows = await db
    .select({
      sourcePath: schema.repositorySourceFileVersions.sourcePath,
      storedFileId: schema.repositorySourceFileVersions.storedFileId,
    })
    .from(schema.repositorySourceFileVersions)
    .where(eq(schema.repositorySourceFileVersions.projectId, projectId));
  return new Map(rows.map(({ sourcePath, storedFileId }) => [sourcePath, storedFileId]));
}

type FileInput = { sourceFileId: string; sourceLocale: string; targetLocales: string[] };

/** The project's jobs, oldest first, with what each covers and who may do it. */
async function readJobs(projectId: string) {
  const jobs = await db
    .select({
      id: schema.jobs.id,
      kind: schema.jobs.kind,
      status: schema.jobs.status,
      assigneeType: schema.jobs.assigneeType,
      ownerUserId: schema.jobs.ownerUserId,
      afterJobId: schema.jobs.afterJobId,
      assignmentMode: schema.jobs.assignmentMode,
      excludeAfterJobOwner: schema.jobs.excludeAfterJobOwner,
      inputPayload: schema.jobs.inputPayload,
    })
    .from(schema.jobs)
    .where(eq(schema.jobs.projectId, projectId))
    .orderBy(asc(schema.jobs.createdAt), asc(schema.jobs.id));
  return jobs.map(({ inputPayload, ...job }) => {
    const input = inputPayload as FileInput;
    return {
      ...job,
      sourceFileId: input.sourceFileId,
      targetLocales: [...input.targetLocales].sort(),
    };
  });
}

type JobRow = Awaited<ReturnType<typeof readJobs>>[number];

/** Each AI job with the proofread that comes after it, by source file. */
function pairsByFile(jobs: JobRow[]) {
  const firstSteps = jobs.filter((job) => job.afterJobId === null);
  // Every job is one of the pairs: nothing else was made.
  expect(jobs).toHaveLength(firstSteps.length * 2);
  return new Map(
    firstSteps.map((first) => {
      const next = jobs.filter((job) => job.afterJobId === first.id);
      expect(next).toHaveLength(1);
      return [first.sourceFileId, { first, review: next[0]! }];
    }),
  );
}

async function readAudience(jobIds: string[]) {
  return db
    .select({
      jobId: schema.jobAudienceEntries.jobId,
      kind: schema.jobAudienceEntries.kind,
      userId: schema.jobAudienceEntries.userId,
      teamId: schema.jobAudienceEntries.teamId,
    })
    .from(schema.jobAudienceEntries)
    .where(inArray(schema.jobAudienceEntries.jobId, jobIds));
}

/** Who was told that their task opened, oldest first. */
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

/** Opens one of the dialog's pickers; its choices show outside the dialog. */
async function openPicker(page: Page, dialog: Locator, label: Parameters<typeof uiText>[0]) {
  const name = uiText(label);
  // The button also names the current choice.
  await dialog.getByRole("button", { name: `${name}:` }).click();
  const list = page.getByRole("listbox", { name, exact: true });
  await list.waitFor({ state: "visible" });
  return list;
}

/** A picker's option, found by text it shows, such as a locale code or a person's name. */
function pickerOption(list: Locator, text: string) {
  return list.getByRole("option").filter({ hasText: text });
}

async function closePicker(page: Page, list: Locator) {
  await page.keyboard.press("Escape");
  await list.waitFor({ state: "hidden" });
}

/** Leaves only these of the project's languages ticked. */
async function pickLocales(page: Page, dialog: Locator, locales: string[]) {
  const list = await openPicker(page, dialog, createJobDialogMessages.targetLocalesLabel);
  // Clear is offered only while something is ticked.
  const clear = list.getByRole("option", {
    name: uiText(createJobDialogMessages.clear),
    exact: true,
  });
  if ((await clear.count()) > 0) {
    await clear.click();
  }
  for (const locale of locales) {
    await pickerOption(list, locale).click();
  }
  await closePicker(page, list);
}

/** Gives the translation to one person instead of the agent. */
async function pickTranslator(page: Page, dialog: Locator, person: Teammate) {
  const list = await openPicker(page, dialog, createJobDialogMessages.assigneesLabel);
  await pickerOption(list, person.displayName).click();
  await closePicker(page, list);
}

/** Adds the review step, if it is not on yet, and gives it to a person or a team. */
async function pickProofreader(page: Page, dialog: Locator, optionText: string) {
  const toggle = dialog.getByRole("button", {
    name: uiText(createJobDialogMessages.reviewStepLabel),
    exact: true,
  });
  if ((await toggle.getAttribute("aria-pressed")) !== "true") {
    await toggle.click();
  }
  const list = await openPicker(page, dialog, createJobDialogMessages.reviewerLabel);
  // One choice: picking it closes the list.
  await pickerOption(list, optionText).click();
  await list.waitFor({ state: "hidden" });
}

async function fillTitle(dialog: Locator, title: string) {
  await dialog
    .getByRole("textbox", { name: uiText(createJobDialogMessages.titleLabel), exact: true })
    .fill(title);
}

function submitButton(dialog: Locator) {
  return dialog.getByRole("button", { name: uiText(createJobDialogMessages.submit), exact: true });
}

/** The next answer to creating a job in the project. */
function nextCreateJobResponse(page: Page, projectId: string): Promise<Response> {
  return page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith(`/projects/${projectId}/jobs`),
    { timeout: PAGE_TIMEOUT_MS },
  );
}

async function expectToast(page: Page, text: string) {
  await page
    .locator("[data-sonner-toast]")
    .getByText(text, { exact: true })
    .waitFor({ state: "visible", timeout: 30_000 });
}

async function openJob(page: Page, project: NativeProjectFixture, jobId: string) {
  await openPage(
    page,
    organizationPath(project.organizationSlug, `/projects/${project.projectId}/jobs/${jobId}`),
    "page-job-detail",
  );
}

describe("creating a job from files with steps picked by hand", () => {
  useE2eBrowser();

  it(
    "covers exactly the files and languages picked, and opens one person's proofread when the AI ends",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Create job steps E2E", {
        targetLocales: LOCALES,
      });
      const { organizationId, projectId } = project;
      const proofreader = await addTeammate(admin, organizationId, "reviewer", {
        firstName: "Hand-picked",
        lastName: "Proofreader",
      });

      await uploadSources(page, project, [CHECKOUT, SHIPPING, LEGAL, EXTRA]);
      await moveFile(page, project, CHECKOUT.name, `app/${CHECKOUT.name}`);
      await moveFile(page, project, SHIPPING.name, `app/${SHIPPING.name}`);
      const files = await storedFileIds(projectId);
      const pickedFileIds = [`app/${CHECKOUT.name}`, `app/${SHIPPING.name}`, LEGAL.name]
        .map((path) => files.get(path)!)
        .sort();

      // A folder and a single file; the fourth file stays out.
      const dialog = await openCreateJobDialog(page, project, [LEGAL.name]);
      await dialog
        .getByRole("checkbox", {
          name: uiText(createJobDialogMessages.selectFolder, { folder: "app" }),
          exact: true,
        })
        .check();
      await fillTitle(dialog, "Checkout copy");
      await pickLocales(page, dialog, PICKED_LOCALES);
      // The agent translates by default; one person proofreads each file after it.
      await pickProofreader(page, dialog, proofreader.displayName);
      await submitCreateJob(dialog);
      await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
      await expectToast(page, uiText(createJobDialogMessages.createSuccessMany, { count: 6 }));

      const pairs = pairsByFile(await readJobs(projectId));
      expect([...pairs.keys()].sort()).toEqual(pickedFileIds);
      for (const [sourceFileId, { first, review }] of pairs) {
        expect(first).toMatchObject({
          kind: "translation",
          assigneeType: "agent",
          ownerUserId: null,
          targetLocales: PICKED_LOCALES,
        });
        expect(review).toMatchObject({
          kind: "proofread",
          status: "queued",
          assigneeType: "user",
          ownerUserId: proofreader.userId,
          assignmentMode: "direct",
          excludeAfterJobOwner: true,
          sourceFileId,
          targetLocales: PICKED_LOCALES,
        });
      }

      // Each AI job ends by itself; the scheduled job then opens the proofread and tells its owner.
      await vi.waitFor(async () => {
        const jobs = await readJobs(projectId);
        expect(jobs.filter((job) => job.kind === "translation").map((job) => job.status)).toEqual([
          "succeeded",
          "succeeded",
          "succeeded",
        ]);
      }, BACKGROUND_WORK);
      expect(await readOpenedNotices(projectId)).toEqual([]);
      await runCron("job-change-events");

      const reviews = [...pairs.values()].map(({ review }) => review.id).sort();
      const opened = await readJobs(projectId);
      expect(opened.filter((job) => reviews.includes(job.id)).map((job) => job.status)).toEqual([
        "waiting_for_review",
        "waiting_for_review",
        "waiting_for_review",
      ]);
      const notices = await readOpenedNotices(projectId);
      expect(notices.map(({ jobId }) => jobId).sort()).toEqual(reviews);
      expect(new Set(notices.map(({ recipientUserId }) => recipientUserId))).toEqual(
        new Set([proofreader.userId]),
      );
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "gives a proofread to a team, whose members claim it once the AI ends",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Create job team E2E", {
        targetLocales: LOCALES,
      });
      const { organizationId, projectId } = project;
      const member = await addTeammate(admin, organizationId, "reviewer", {
        firstName: "Team",
        lastName: "Proofreader",
      });
      const team = await ensureDefaultWorkspaceTeam(organizationId);
      await uploadSources(page, project, [CHECKOUT]);

      // With no file or no language, Create stays off.
      const dialog = await openCreateJobDialog(page, project, []);
      await fillTitle(dialog, "Checkout copy");
      expect(await submitButton(dialog).isDisabled()).toBe(true);
      await dialog.getByRole("checkbox", { name: CHECKOUT.name, exact: true }).check();
      expect(await submitButton(dialog).isEnabled()).toBe(true);
      await pickLocales(page, dialog, []);
      expect(await submitButton(dialog).isDisabled()).toBe(true);
      await pickLocales(page, dialog, PICKED_LOCALES);
      expect(await submitButton(dialog).isEnabled()).toBe(true);

      await pickProofreader(
        page,
        dialog,
        uiText(createJobDialogMessages.reviewTeamOption, { team: team.name }),
      );
      await submitCreateJob(dialog);
      await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });

      const jobs = await readJobs(projectId);
      const [{ first, review }] = [...pairsByFile(jobs).values()];
      expect(first).toMatchObject({ assigneeType: "agent", targetLocales: PICKED_LOCALES });
      // Nobody has it yet: anyone in the team may take it.
      expect(review).toMatchObject({
        kind: "proofread",
        status: "queued",
        ownerUserId: null,
        assignmentMode: "claim",
        excludeAfterJobOwner: true,
        targetLocales: PICKED_LOCALES,
      });
      expect(await readAudience([review!.id])).toEqual([
        { jobId: review!.id, kind: "team", userId: null, teamId: team.id },
      ]);

      await vi.waitFor(async () => {
        expect((await readJobs(projectId)).find((job) => job.id === first!.id)?.status).toBe(
          "succeeded",
        );
      }, BACKGROUND_WORK);
      await runCron("job-change-events");
      expect((await readJobs(projectId)).find((job) => job.id === review!.id)).toMatchObject({
        status: "waiting_for_review",
        ownerUserId: null,
      });

      // A member of the team sees the open task and claims it.
      await switchTo(page, member);
      await openJob(page, project, review!.id);
      await page
        .getByRole("button", {
          name: uiText(nativeJobDetailContentMessages.claimTask),
          exact: true,
        })
        .click({ timeout: 30_000 });
      await vi.waitFor(async () => {
        expect((await readJobs(projectId)).find((job) => job.id === review!.id)).toMatchObject({
          ownerUserId: member.userId,
        });
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "refuses a proofreader who translates the files, and a second task on the same strings and languages",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Create job refusals E2E", {
        targetLocales: LOCALES,
      });
      const { organizationId, organizationSlug, projectId } = project;
      const translator = await addTeammate(admin, organizationId, "translator", {
        firstName: "Hand-picked",
        lastName: "Translator",
      });
      const proofreader = await addTeammate(admin, organizationId, "reviewer", {
        firstName: "Other",
        lastName: "Proofreader",
      });
      const secondTranslator = await addTeammate(admin, organizationId, "translator", {
        firstName: "Second",
        lastName: "Translator",
      });
      await uploadSources(page, project, [CHECKOUT]);

      // The same person for the translation and its proofread is refused before anything is made.
      let dialog = await openCreateJobDialog(page, project, [CHECKOUT.name]);
      await fillTitle(dialog, "Checkout copy");
      await pickLocales(page, dialog, PICKED_LOCALES);
      await pickTranslator(page, dialog, translator);
      await pickProofreader(page, dialog, translator.displayName);
      await submitCreateJob(dialog);
      await expectToast(page, uiText(createJobDialogMessages.reviewerTranslates));
      expect(await dialog.isVisible()).toBe(true);
      expect(await readJobs(projectId)).toEqual([]);

      // Someone else may proofread it.
      await pickProofreader(page, dialog, proofreader.displayName);
      await submitCreateJob(dialog);
      await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
      const [translate, review] = await readJobs(projectId);
      expect(translate).toMatchObject({
        kind: "translation",
        assigneeType: "user",
        ownerUserId: translator.userId,
        status: "waiting_for_review",
        afterJobId: null,
        targetLocales: PICKED_LOCALES,
      });
      expect(review).toMatchObject({
        kind: "proofread",
        ownerUserId: proofreader.userId,
        afterJobId: translate!.id,
        excludeAfterJobOwner: true,
      });

      // The server keeps the rule too: the translator may not own a proofread after their task.
      const sourceFileId = translate!.sourceFileId;
      const refused = await page.request.post(
        e2eUrl(`/api/orgs/${organizationSlug}/projects/${projectId}/jobs`),
        {
          data: {
            type: "file",
            kind: "proofread",
            title: "Self review",
            afterJobId: translate!.id,
            ownerWorkosUserId: translator.identity.workosUserId,
            differentReviewer: true,
            fileInput: {
              sourceFileId,
              fileFormat: "json",
              sourceLocale: "en-US",
              targetLocales: ["ja-JP"],
            },
          },
        },
      );
      expect(refused.status()).toBe(400);
      expect(await refused.json()).toMatchObject({ error: "assignee_same_as_previous_review" });

      // A second translation of the same strings and languages, while the first is open, is refused.
      dialog = await openCreateJobDialog(page, project, [CHECKOUT.name]);
      await fillTitle(dialog, "Checkout copy again");
      await pickLocales(page, dialog, PICKED_LOCALES);
      await pickTranslator(page, dialog, secondTranslator);
      const overlap = nextCreateJobResponse(page, projectId);
      await submitCreateJob(dialog);
      const overlapResponse = await overlap;
      expect(overlapResponse.status()).toBe(409);
      expect(await overlapResponse.json()).toMatchObject({
        error: "strings_in_active_task",
        details: { jobIds: [translate!.id] },
      });
      await expectToast(page, uiText(taskOverlapErrorMessages.stringsInActiveTask));
      expect(await dialog.isVisible()).toBe(true);
      expect(await readJobs(projectId)).toHaveLength(2);

      // The third language is no clash.
      await pickLocales(page, dialog, ["ja-JP"]);
      await submitCreateJob(dialog);
      await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
      const jobs = await readJobs(projectId);
      expect(jobs).toHaveLength(3);
      expect(jobs[2]).toMatchObject({
        ownerUserId: secondTranslator.userId,
        sourceFileId,
        targetLocales: ["ja-JP"],
      });
    },
    TEST_TIMEOUT_MS,
  );
});
