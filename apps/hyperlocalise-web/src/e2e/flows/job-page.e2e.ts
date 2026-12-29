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
 * A manager fixes a job from its page: edits its fields, cancels it with or without the steps after
 * it, retries a failed AI translation and marks a stuck one failed. Each change is saved, listed in
 * the job's Activity with who made it, and refused to a translator and to a tab that is out of date.
 * "Comes after" showing *waiting* is covered in job-template.e2e.ts.
 */
import { and, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { issueAssigneePickerMessages } from "@/packages/queries/tracking-queries/issue-assignee-picker.messages";
import { jobDescriptionFieldMessages } from "@/packages/jobs/editing-jobs/job-description-field.messages";
import { jobActivityViewMessages } from "@/packages/jobs/following-jobs/job-activity-view.messages";
import { jobDetailAssigneeFieldMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-detail-assignee-field.messages";
import { jobDetailEditableTitleMessages } from "@/packages/jobs/editing-jobs/job-detail-editable-title.messages";
import { jobDetailTaskViewMessages } from "@/packages/jobs/viewing-jobs/job-detail-task-view.messages";
import { jobFailureNoticeMessages } from "@/packages/jobs/following-jobs/job-failure-notice.messages";
import { jobManagerNoteMessages } from "@/packages/jobs/editing-jobs/job-manager-note.messages";
import { contentEditorViewTitleMessages } from "@/packages/content-editor/arranging-panels/panels.messages";
import { referenceFilesPanelMessages } from "@/packages/content-editor/reading-reference-files/reference-files-panel.messages";
import { jobReferenceFileOpensMessages as opensMessages } from "@/packages/jobs/attaching-files/job-reference-file-opens.messages";
import { jobReferenceFilesMessages } from "@/packages/jobs/attaching-files/job-reference-files.messages";
import { jobStatusDialogsMessages } from "@/packages/jobs/completing-jobs/job-status-dialogs.messages";
import { nativeJobDetailContentMessages as jobMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { jobActionsMessages } from "@/packages/jobs/completing-jobs/job-actions.messages";
import { undoTranslationsMessages } from "@/packages/jobs/completing-jobs/undo-translations-dialog.messages";
import { undoJobButtonMessages } from "@/packages/jobs/following-jobs/undo-job-button.messages";
import { jobDueDateInputMessages } from "@/packages/jobs/editing-jobs/job-due-date-input.messages";
import { createJobDialogMessages } from "@/packages/jobs/creating-jobs/new-job-dialog.messages";
import { fileDropAreaMessages } from "@/components/ui/file-drop-area.messages";
import { db, schema } from "@/lib/database/client";

import { waitForActivityEvents } from "../helpers/activity-log-fixture";
import { waitForDone } from "../helpers/done-mark";
import { expectFailure } from "../helpers/failure-notice";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openRow,
  openTaskContentEditor,
  seedPostEditTask,
  seedSourceFile,
  seedStringsTask,
  showFilesPanel,
} from "../helpers/content-editor-fixture";
import {
  addSourceFile,
  signInToNewWorkspace,
  startFileJob,
  translateByHand,
  waitForFileJob,
} from "../helpers/file-job-fixture";
import { languageName } from "../helpers/project-overview";
import { fillTitle, pickProofreader, pickTranslator } from "../helpers/create-job-dialog";
import { runCron } from "../helpers/cron";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  activityRow,
  chooseJobAction,
  confirmInDialog,
  displayNameOf,
  expectActivity,
  jobButton,
  jobPath,
  openJobPage,
  openJobPageWithAuthorization,
  openStaleJobPage,
  readActionEvents,
  readJob,
  readJobEvents,
  readNotices,
  readRevisionCounts,
  readSavedTranslations,
  readStatuses,
  readTranslationJobs,
  seedJobChain,
  uploadSources,
  type SourceFile,
} from "../helpers/job-page-fixture";
import {
  addTeammate,
  openCreateJobDialog,
  submitCreateJob,
  switchTo,
} from "../helpers/job-template-fixture";
import { orgRequest } from "../helpers/members";
import { readPlaywrightDownload } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import { joinVendorTeam } from "../helpers/vendor-task-fixture";

/** Time for a click to reach the database. */
const SAVED = { timeout: 15_000, interval: 250 };
const UI_TIMEOUT_MS = 30_000;
/** Pages and sign-ins only. */
const TEST_TIMEOUT_MS = 240_000;
/** The AI translation runs, fails, retries by itself and runs again from the page. */
const AI_TEST_TIMEOUT_MS = 600_000;

/** The project's strings a seeded job covers. */
async function seedStrings(project: NativeProjectFixture, prefix: string) {
  const file = await seedSourceFile(project, `${prefix}.json`, [
    { key: `${prefix}.pay`, sourceText: `${prefix} pay now` },
    { key: `${prefix}.ship`, sourceText: `${prefix} ship today` },
  ]);
  return Object.values(file.keyIds);
}

/** Adds a reference file with the button of the page or of the New job dialog. */
async function pickReferenceFile(page: Page, scope: Page | Locator, name: string, text: string) {
  const chooser = page.waitForEvent("filechooser");
  await scope
    .getByRole("button", { name: uiText(jobReferenceFilesMessages.add), exact: true })
    .click();
  await (
    await chooser
  ).setFiles({ name, mimeType: "text/plain", buffer: Buffer.from(text, "utf8") });
}

/** The text a row of Activity marks as removed (`del`) or added (`ins`), without its hidden label. */
async function markedText(row: Locator, mark: "del" | "ins") {
  const marked = await row.locator(mark).allInnerTexts();
  return marked.map((text) => text.split("\n").at(-1)).join("");
}

/** Expects the page to offer none of Retry, Cancel and Mark as failed. */
async function expectNoManagerActions(page: Page) {
  for (const message of [jobActionsMessages.retryJob, jobActionsMessages.moreActions]) {
    expect(await jobButton(page, message).count(), uiText(message)).toBe(0);
  }
}

describe("the job page", () => {
  useE2eBrowser();

  // @journey manage.reassign > manage.due > manage.history
  it(
    "saves a new title, description, due date and assignee, tells the new assignee, and lists each in Activity",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Job page edits E2E");
      const adminName = await displayNameOf(project.userId);
      const first = await addTeammate(admin, project.organizationId, "translator", {
        firstName: "First",
        lastName: "Post-editor",
      });
      const second = await addTeammate(admin, project.organizationId, "translator", {
        firstName: "Second",
        lastName: "Post-editor",
      });
      const taskId = await seedStringsTask(project, {
        ownerUserId: first.userId,
        keyIds: await seedStrings(project, "edits"),
        title: "Checkout strings",
      });
      // Notices go out from the job as it is when the scheduled job runs: tell the first
      // post-editor about their task before it moves on.
      await runCron("job-change-events");

      await openJobPage(page, project, taskId);

      // Title: Enter saves it.
      const title = page.getByRole("textbox", {
        name: uiText(jobDetailEditableTitleMessages.titleAriaLabel),
        exact: true,
      });
      await title.fill("Checkout strings for the spring sale");
      await title.press("Enter");
      await vi.waitFor(async () => {
        expect((await readJob(taskId)).title).toBe("Checkout strings for the spring sale");
      }, SAVED);

      // Description.
      await page
        .getByRole("button", { name: uiText(jobDetailTaskViewMessages.addDescription) })
        .click({ timeout: UI_TIMEOUT_MS });
      await page.locator("[contenteditable='true']").last().click();
      await page.keyboard.type("Keep prices in euros.");
      await page
        .getByRole("button", {
          name: uiText(jobDescriptionFieldMessages.saveDescription),
          exact: true,
        })
        .click();
      await waitForDone(page, doneMarkMessages.saved);
      await vi.waitFor(async () => {
        expect((await readJob(taskId)).description).toBe("Keep prices in euros.");
      }, SAVED);

      // Due date: the end of that day, in the browser's time zone.
      const dueDateLabel = uiText(jobDueDateInputMessages.dueDateAriaLabel);
      await page.getByRole("button", { name: dueDateLabel }).click();
      const typedDate = page.getByRole("textbox", { name: dueDateLabel, exact: true });
      await typedDate.fill("2027-03-15");
      await typedDate.press("Enter");
      await waitForDone(page, doneMarkMessages.saved);
      await vi.waitFor(async () => {
        const { dueAt } = await readJob(taskId);
        expect(dueAt).not.toBeNull();
        expect(Math.abs(dueAt!.getTime() - Date.parse("2027-03-15T12:00:00Z"))).toBeLessThan(
          36 * 60 * 60 * 1000,
        );
      }, SAVED);

      // Assignee: the Assignees field. "Who does it" sets who may take the task, not who has it.
      await page
        .getByRole("button", { name: uiText(issueAssigneePickerMessages.triggerAria) })
        .click({ timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("option")
        .filter({ hasText: second.displayName })
        .or(page.getByRole("option").filter({ hasText: second.identity.email }))
        .first()
        .click({ timeout: UI_TIMEOUT_MS });
      await waitForDone(page, doneMarkMessages.saved);
      await vi.waitFor(async () => {
        expect((await readJob(taskId)).ownerUserId).toBe(second.userId);
      }, SAVED);

      // Each change stays after a reload.
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect
        .poll(() => title.inputValue(), { timeout: UI_TIMEOUT_MS })
        .toBe("Checkout strings for the spring sale");
      await page.getByText("Keep prices in euros.").waitFor({ state: "visible" });
      expect(await page.getByRole("button", { name: dueDateLabel }).textContent()).toContain(
        "2027",
      );
      // The picker's name is "Select assignee"; the person it shows is its text.
      await expect
        .poll(
          async () =>
            page
              .getByRole("button", { name: uiText(issueAssigneePickerMessages.triggerAria) })
              .first()
              .textContent(),
          { timeout: UI_TIMEOUT_MS },
        )
        .toMatch(new RegExp(`${second.displayName}|${second.identity.email}`));

      // Activity lists each change with who made it and when; the history records the same.
      for (const message of [
        jobActivityViewMessages.jobTitleChanged,
        jobActivityViewMessages.jobDescriptionChanged,
        jobActivityViewMessages.jobDueDateChanged,
        jobActivityViewMessages.jobAssigneeChanged,
      ]) {
        await expectActivity(page, uiText(message, { name: adminName }));
      }
      // A row says what the field was and what it is. A description can be as long as a page, so
      // its row only says that it changed.
      const changedTo = async (message: MessageDescriptor) => {
        const row = activityRow(page, uiText(message, { name: adminName })).first();
        return { before: await markedText(row, "del"), after: await markedText(row, "ins") };
      };
      const titleChange = await changedTo(jobActivityViewMessages.jobTitleChanged);
      expect(titleChange.before).toBe("");
      expect(titleChange.after).toContain("for the spring sale");
      const dueChange = await changedTo(jobActivityViewMessages.jobDueDateChanged);
      expect(dueChange.before).toBe("");
      expect(dueChange.after).toContain("2027");
      expect(await changedTo(jobActivityViewMessages.jobDescriptionChanged)).toEqual({
        before: "",
        after: "",
      });
      expect(await changedTo(jobActivityViewMessages.jobAssigneeChanged)).toEqual({
        before: first.displayName,
        after: second.displayName,
      });
      const { dueAt } = await readJob(taskId);
      const changes = await readActionEvents(taskId);
      expect(changes.map(({ type, actorUserId }) => ({ type, actorUserId }))).toEqual(
        Array.from({ length: 4 }, () => ({
          type: "job_details_changed",
          actorUserId: project.userId,
        })),
      );
      const dueDatePayload = changes[2]!.payload as { to: string };
      expect(Date.parse(dueDatePayload.to)).toBe(dueAt!.getTime());
      expect(changes.map(({ payload }) => payload)).toEqual([
        { field: "title", from: "Checkout strings", to: "Checkout strings for the spring sale" },
        { field: "description" },
        { field: "due_date", from: null, to: dueDatePayload.to },
        {
          field: "assignee",
          from: { kind: "user", userId: first.userId },
          to: { kind: "user", userId: second.userId },
        },
      ]);

      // The new assignee is told once the scheduled job runs; the one before is not told again.
      await runCron("job-change-events");
      const assigned = (await readNotices(taskId)).filter(({ type }) => type === "job_assigned");
      expect(assigned).toEqual([
        { type: "job_assigned", recipientUserId: first.userId },
        { type: "job_assigned", recipientUserId: second.userId },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey manage.cancel
  // @journey manage.cancel.later
  it(
    "cancels only this step and leaves the next waiting, or cancels the later steps too and says how many",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Job page cancel E2E");
      const adminName = await displayNameOf(project.userId);
      const editor = await addTeammate(admin, project.organizationId, "translator", {
        firstName: "Chain",
        lastName: "Editor",
      });
      const reviewer = await addTeammate(admin, project.organizationId, "reviewer", {
        firstName: "Chain",
        lastName: "Reviewer",
      });
      const chain = async (prefix: string) =>
        seedJobChain(project, {
          createdByUserId: project.userId,
          keyIds: await seedStrings(project, prefix),
          steps: [
            {
              kind: "task",
              status: "waiting_for_review",
              ownerUserId: editor.userId,
              title: `${prefix} post-edit`,
            },
            {
              kind: "task",
              status: "queued",
              ownerUserId: reviewer.userId,
              title: `${prefix} proofread`,
            },
          ],
        });

      // Only this step: the proofread after it keeps waiting, even once the scheduled job runs.
      const [postEdit, proofread] = await chain("only");
      await openJobPage(page, project, postEdit!);
      await chooseJobAction(page, jobStatusDialogsMessages.cancelJob);
      await confirmInDialog(page, jobStatusDialogsMessages.cancelJob);
      await waitForDone(page, jobMessages.jobCancelled);
      await vi.waitFor(async () => {
        expect(await readStatuses([postEdit!, proofread!])).toEqual(["cancelled", "queued"]);
      }, SAVED);
      await runCron("job-change-events");
      expect(await readJob(proofread!)).toMatchObject({ status: "queued", afterJobId: postEdit });
      expect((await readNotices(proofread!)).filter(({ type }) => type === "job_opened")).toEqual(
        [],
      );
      await expectActivity(page, uiText(jobActivityViewMessages.jobCancelled, { name: adminName }));

      // This and later steps: both end, and the toast counts the later one.
      const [laterPostEdit, laterProofread] = await chain("later");
      await openJobPage(page, project, laterPostEdit!);
      await chooseJobAction(page, jobStatusDialogsMessages.cancelJob);
      await page.getByRole("alertdialog").getByRole("checkbox").check({ timeout: UI_TIMEOUT_MS });
      await confirmInDialog(page, jobStatusDialogsMessages.cancelAll);
      await waitForDone(page, jobMessages.cancelledWithLaterSteps, { count: 1 });
      await vi.waitFor(async () => {
        expect(await readStatuses([laterPostEdit!, laterProofread!])).toEqual([
          "cancelled",
          "cancelled",
        ]);
      }, SAVED);
      for (const jobId of [laterPostEdit!, laterProofread!]) {
        expect((await readActionEvents(jobId)).map(({ type }) => type)).toEqual(["job_cancelled"]);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.files > ai.failed.retry
  it(
    "retries a failed AI translation on the same job, which then saves each string once",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Job page retry E2E");
      const adminName = await displayNameOf(project.userId);
      // The AI mock refuses any text with MOCK_AI_FAIL in it.
      const file: SourceFile = {
        name: "retry.json",
        content: `{ "broken": "MOCK_AI_FAIL", "fine": "Sign in" }\n`,
        keys: ["broken", "fine"],
      };
      await uploadSources(page, project, [file]);

      const dialog = await openCreateJobDialog(page, project, [file.name]);
      await dialog
        .getByRole("textbox", { name: uiText(createJobDialogMessages.titleLabel), exact: true })
        .fill("Retry me");
      await submitCreateJob(dialog);
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      const [created] = await readTranslationJobs(project.projectId);
      const jobId = created!.id;

      // It fails, and so does the one follow-up the workflow starts by itself. Wait for both, so
      // Retry is the only run left.
      await vi.waitFor(async () => {
        const jobs = await readTranslationJobs(project.projectId);
        expect(jobs.length).toBeGreaterThan(1);
        expect(jobs.map(({ status }) => status)).toEqual(jobs.map(() => "failed"));
      }, BACKGROUND_WORK);
      // A failed run starts its follow-up as it ends: no new one may appear after that.
      const settled = await readTranslationJobs(project.projectId);
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      expect(await readTranslationJobs(project.projectId)).toEqual(settled);
      // The run saved the string the mock did not refuse before it failed on the other.
      expect(await readSavedTranslations(project.projectId)).toEqual([
        { key: "fine", text: "[fr-FR] Sign in" },
      ]);

      // Someone fixes the string in the project, which the next run reads. The editor keeps the
      // text the file had, which is how a run tells an edit from the file's own text.
      await db
        .update(schema.projects)
        .set({ sourceTextEditable: true })
        .where(eq(schema.projects.id, project.projectId));
      await db
        .update(schema.projectTranslationKeys)
        .set({
          sourceText: "Sign out",
          normalizedSourceText: "sign out",
          importedSourceText: "MOCK_AI_FAIL",
        })
        .where(
          and(
            eq(schema.projectTranslationKeys.projectId, project.projectId),
            eq(schema.projectTranslationKeys.key, "broken"),
          ),
        );
      const jobsBefore = (await readTranslationJobs(project.projectId)).map(({ id }) => id);

      await openJobPage(page, project, jobId);
      await page
        .getByText(uiText(jobFailureNoticeMessages.failedTitle))
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const [broken] = await db
        .select({ sourceText: schema.projectTranslationKeys.sourceText })
        .from(schema.projectTranslationKeys)
        .where(
          and(
            eq(schema.projectTranslationKeys.projectId, project.projectId),
            eq(schema.projectTranslationKeys.key, "broken"),
          ),
        );
      expect(broken?.sourceText).toBe("Sign out");
      await jobButton(page, jobActionsMessages.retryJob).first().click();
      await waitForDone(page, jobMessages.jobQueuedForRetry);

      // The same job runs again and succeeds; Retry makes no new job.
      await vi.waitFor(async () => {
        expect((await readJob(jobId)).status).toBe("succeeded");
      }, BACKGROUND_WORK);
      expect((await readTranslationJobs(project.projectId)).map(({ id }) => id)).toEqual(
        jobsBefore,
      );
      expect((await readActionEvents(jobId)).filter(({ type }) => type === "job_retried")).toEqual([
        { type: "job_retried", actorUserId: project.userId, payload: {} },
      ]);

      // Each string is saved once: the retry adds the fixed one and leaves the other as it was.
      expect(await readSavedTranslations(project.projectId)).toEqual([
        { key: "broken", text: "[fr-FR] Sign out" },
        { key: "fine", text: "[fr-FR] Sign in" },
      ]);
      expect(await readRevisionCounts(project.projectId)).toEqual({ broken: 1, fine: 1 });

      await expectActivity(page, uiText(jobActivityViewMessages.jobRetried, { name: adminName }));
    },
    AI_TEST_TIMEOUT_MS,
  );

  // @journey translate.file > ai.done > ai.undo
  it(
    "undoes what a finished AI job translated, first in one language and then the rest, and keeps a person's edit",
    async () => {
      const page = getE2ePage();
      const workspace = await signInToNewWorkspace();
      const file = await addSourceFile(workspace, {
        strings: { back: "Back to the cart", pay: "Pay now", thanks: "Thank you" },
        targetLocales: ["fr-FR", "de-DE"],
      });
      const { project, projectId } = file;
      const managerName = await displayNameOf(project.userId);
      const jobId = await startFileJob(file);
      expect((await waitForFileJob(jobId)).status).toBe("succeeded");
      const texts = async (locale: string) =>
        Object.fromEntries(
          (await readSavedTranslations(projectId, locale)).map(({ key, text }) => [key, text]),
        );
      expect(await texts("de-DE")).toEqual({
        back: "[de-DE] Back to the cart",
        pay: "[de-DE] Pay now",
        thanks: "[de-DE] Thank you",
      });
      await translateByHand(file, "pay", "Payer maintenant");

      await openJobPage(page, project, jobId);
      await chooseJobAction(page, jobActionsMessages.undoTranslations);
      const question = page.getByRole("alertdialog", {
        name: uiText(undoTranslationsMessages.title),
      });
      await question
        .getByRole("combobox", { name: uiText(undoTranslationsMessages.language), exact: true })
        .click();
      await page
        .getByRole("option")
        .filter({ hasText: languageName("de-DE") })
        .click();
      await confirmInDialog(page, undoTranslationsMessages.confirm);
      await page
        .getByText(uiText(undoTranslationsMessages.undone, { count: 3 }), { exact: true })
        .waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });

      // A string that had no translation before the job has none again. French is as it was.
      expect(await texts("de-DE")).toEqual({ back: "", pay: "", thanks: "" });
      expect(await texts("fr-FR")).toEqual({
        back: "[fr-FR] Back to the cart",
        pay: "Payer maintenant",
        thanks: "[fr-FR] Thank you",
      });
      await expectActivity(
        page,
        uiText(jobActivityViewMessages.jobUndoneLanguages, {
          name: managerName,
          languages: languageName("de-DE"),
        }),
      );

      // The button at the run undoes all that is left, which leaves out the string a person changed.
      const undoRest = page.getByRole("button", {
        name: uiText(undoJobButtonMessages.undo, { count: 2 }),
        exact: true,
      });
      await undoRest.click({ timeout: UI_TIMEOUT_MS });
      await confirmInDialog(page, undoJobButtonMessages.confirm);
      await vi.waitFor(async () => {
        expect(await texts("fr-FR")).toEqual({ back: "", pay: "Payer maintenant", thanks: "" });
      }, SAVED);
      await expectActivity(page, uiText(jobActivityViewMessages.jobUndone, { name: managerName }));
      await undoRest.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(
        (await readActionEvents(jobId)).filter(({ type }) => type === "job_undone"),
      ).toHaveLength(2);
      // The job itself stays as it ended.
      expect((await readJob(jobId)).status).toBe("succeeded");
    },
    AI_TEST_TIMEOUT_MS,
  );

  // @journey ai.stuck
  it(
    "marks a stuck AI job failed, shows why, and does not open the step after it",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Job page mark failed E2E");
      const adminName = await displayNameOf(project.userId);
      const reviewer = await addTeammate(admin, project.organizationId, "reviewer", {
        firstName: "Waiting",
        lastName: "Reviewer",
      });
      const [aiJob, proofread] = await seedJobChain(project, {
        createdByUserId: project.userId,
        keyIds: await seedStrings(project, "stuck"),
        steps: [
          { kind: "agent", status: "running", workflowRunId: "e2e-stuck-run", title: "Stuck AI" },
          { kind: "task", status: "queued", ownerUserId: reviewer.userId, title: "Stuck review" },
        ],
      });

      await openJobPage(page, project, aiJob!);
      await chooseJobAction(page, jobActionsMessages.markAsFailed);
      await confirmInDialog(page, jobStatusDialogsMessages.markFailedConfirm);
      await waitForDone(page, jobMessages.jobMarkedAsFailed);

      await vi.waitFor(async () => {
        expect(await readJob(aiJob!)).toMatchObject({
          status: "failed",
          workflowRunId: null,
          lastError: "Marked failed by user",
          outcomePayload: { code: "manual_failure" },
        });
      }, SAVED);
      expect(await readActionEvents(aiJob!)).toEqual([
        { type: "job_marked_failed", actorUserId: project.userId, payload: {} },
      ]);
      await page
        .getByText(uiText(jobFailureNoticeMessages.failedTitle))
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page.getByText("Marked failed by user").first().waitFor({ state: "visible" });
      await expectActivity(
        page,
        uiText(jobActivityViewMessages.jobMarkedFailed, { name: adminName }),
      );

      // Only a step that succeeded opens the next one.
      await runCron("job-change-events");
      expect((await readJob(proofread!)).status).toBe("queued");
      expect(await readNotices(proofread!)).not.toContainEqual(
        expect.objectContaining({ type: "job_opened" }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey edit.work
  it(
    "lists exactly the task's strings on its strings page, and opens one in the editor",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Job page strings E2E");
      const theirs = await seedSourceFile(project, "checkout.json", [
        { key: "pay", sourceText: "Pay now", text: "Payer", status: "needs_review" },
        { key: "ship", sourceText: "Ship today", text: "Expédier", status: "needs_review" },
      ]);
      await seedSourceFile(project, "legal.json", [
        { key: "terms", sourceText: "Terms of sale", text: "Conditions", status: "needs_review" },
      ]);
      const taskId = await seedPostEditTask(project, {
        ownerUserId: project.userId,
        file: theirs,
        title: "Proofread checkout",
      });

      await openTaskContentEditor(page, project, taskId);
      expect(new URL(page.url()).pathname).toMatch(new RegExp(`/jobs/${taskId}/strings$`));
      for (const sourceText of ["Pay now", "Ship today"]) {
        await editorRow(page, sourceText).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }
      expect(await page.locator("[data-segment-row]").count()).toBe(2);
      expect(await editorRow(page, "Terms of sale").count()).toBe(0);

      await openRow(editorRow(page, "Ship today"));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey ai.cancel > manage.stale
  it(
    "says the job was already finished or cancelled to a tab that is out of date, and changes nothing",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Job page stale tab E2E");
      // Queued and with an agent: Retry, Cancel and Mark as failed all show.
      const [jobId] = await seedJobChain(project, {
        createdByUserId: project.userId,
        keyIds: await seedStrings(project, "stale"),
        steps: [
          { kind: "agent", status: "queued", workflowRunId: "e2e-stale-run", title: "Stale AI" },
        ],
      });

      const stopStale = await openStaleJobPage(page, project, jobId!);

      // Someone cancels it in another tab.
      const other = await page.context().newPage();
      try {
        await openJobPage(other, project, jobId!);
        await chooseJobAction(other, jobStatusDialogsMessages.cancelJob);
        await confirmInDialog(other, jobStatusDialogsMessages.cancelJob);
        await vi.waitFor(async () => {
          expect((await readJob(jobId!)).status).toBe("cancelled");
        }, SAVED);
      } finally {
        await other.close();
      }

      const closed = uiText(jobMessages.taskAlreadyClosed);
      await jobButton(page, jobActionsMessages.retryJob).click({ timeout: UI_TIMEOUT_MS });
      await expectFailure(page, uiText(jobMessages.failedToRetryJob));
      await expectFailure(page, closed);

      await chooseJobAction(page, jobActionsMessages.markAsFailed);
      await confirmInDialog(page, jobStatusDialogsMessages.markFailedConfirm);
      await expectFailure(page, uiText(jobMessages.failedToMarkJobFailed));
      await expectFailure(page, closed);

      await chooseJobAction(page, jobStatusDialogsMessages.cancelJob);
      await confirmInDialog(page, jobStatusDialogsMessages.cancelJob);
      await expectFailure(page, uiText(jobMessages.failedToCancelJob));
      await expectFailure(page, closed);

      // Nothing changed after the first cancel.
      expect(await readJob(jobId!)).toMatchObject({ status: "cancelled" });
      expect((await readJobEvents(jobId!)).map(({ type }) => type)).toEqual(["job_cancelled"]);

      // Once the tab catches up, the actions are gone.
      await stopStale();
      await page.reload({ waitUntil: "domcontentloaded" });
      await openJobPage(page, project, jobId!);
      await expectNoManagerActions(page);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.files.reference > edit.reference
  it(
    "gives a new job reference files, which an outside reviewer downloads and a manager changes",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Reference files E2E");
      const translator = await addTeammate(admin, project.organizationId, "translator", {
        firstName: "Tess",
        lastName: "Translator",
      });
      const reviewer = await addTeammate(admin, project.organizationId, "reviewer", {
        firstName: "Rui",
        lastName: "Reviewer",
      });
      await seedSourceFile(project, "app.json", [{ key: "hello", sourceText: "Hello", text: "" }]);
      const attached = async () => {
        const rows = await db
          .select({ jobId: schema.jobReferenceFiles.jobId, name: schema.storedFiles.filename })
          .from(schema.jobReferenceFiles)
          .innerJoin(
            schema.storedFiles,
            eq(schema.storedFiles.id, schema.jobReferenceFiles.storedFileId),
          )
          .where(eq(schema.jobReferenceFiles.organizationId, project.organizationId));
        return rows.map(({ jobId, name }) => `${jobId} ${name}`).sort();
      };
      // New job: a translation for one person and its review for another both get the file.
      const dialog = await openCreateJobDialog(page, project, ["app.json"]);
      await fillTitle(dialog, "Spring sale");
      await pickTranslator(page, dialog, translator);
      await pickProofreader(page, dialog, reviewer.displayName);
      await pickReferenceFile(page, dialog, "brief.txt", "Keep it short.");
      await dialog.getByText("brief.txt", { exact: true }).waitFor({ state: "visible" });
      await submitCreateJob(dialog);
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      const jobs = await db
        .select({ id: schema.jobs.id, kind: schema.jobs.kind })
        .from(schema.jobs)
        .where(eq(schema.jobs.projectId, project.projectId));
      const translation = jobs.find(({ kind }) => kind === "translation")!.id;
      const review = jobs.find(({ kind }) => kind === "proofread")!.id;
      expect(await attached()).toEqual([`${translation} brief.txt`, `${review} brief.txt`].sort());

      // A manager adds another on one step's page, and the other step has it too.
      await openJobPage(page, project, translation);
      await page.getByText("brief.txt", { exact: true }).waitFor({ timeout: UI_TIMEOUT_MS });
      await pickReferenceFile(page, page, "layout.txt", "Two lines at most.");
      await page.getByText("layout.txt", { exact: true }).waitFor({ timeout: UI_TIMEOUT_MS });
      expect((await attached()).length).toBe(4);

      // The reviewer is in a vendor team: their task is all they see. They only read its files.
      await joinVendorTeam(reviewer.identity);
      await switchTo(page, reviewer);
      await openPage(page, jobPath(project, review), "page-job-detail");
      const download = page.waitForEvent("download");
      await page
        .getByRole("button", {
          name: uiText(jobReferenceFilesMessages.download, { name: "layout.txt" }),
        })
        .click({ timeout: UI_TIMEOUT_MS });
      const saved = await download;
      expect(saved.suggestedFilename()).toBe("layout.txt");
      expect((await readPlaywrightDownload(saved)).toString("utf8")).toBe("Two lines at most.");
      for (const name of [
        uiText(jobReferenceFilesMessages.add),
        uiText(fileDropAreaMessages.removeFile, { name: "layout.txt" }),
      ]) {
        expect(await page.getByRole("button", { name }).count(), name).toBe(0);
      }

      // Removing a file takes it off every step and deletes it.
      await page.context().clearCookies();
      await loginAsIdentity(page, admin);
      await openJobPage(page, project, translation);
      await page
        .getByRole("button", {
          name: uiText(fileDropAreaMessages.removeFile, { name: "brief.txt" }),
        })
        .click({ timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("button", { name: uiText(jobReferenceFilesMessages.removeConfirm) })
        .click();
      await page
        .getByText("brief.txt", { exact: true })
        .waitFor({ state: "detached", timeout: UI_TIMEOUT_MS });
      expect(await attached()).toEqual(
        [`${translation} layout.txt`, `${review} layout.txt`].sort(),
      );
      await vi.waitFor(async () => {
        const left = await db
          .select({ name: schema.storedFiles.filename })
          .from(schema.storedFiles)
          .where(
            and(
              eq(schema.storedFiles.organizationId, project.organizationId),
              eq(schema.storedFiles.role, "reference"),
            ),
          );
        expect(left).toEqual([{ name: "layout.txt" }]);
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey edit.reference > edit.reference.opened
  it(
    "shows a manager who has opened a job's reference file, and who hasn't yet",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Reference opens E2E");
      const translator = await addTeammate(admin, project.organizationId, "translator", {
        firstName: "Tess",
        lastName: "Translator",
      });
      const reviewer = await addTeammate(admin, project.organizationId, "reviewer", {
        firstName: "Rui",
        lastName: "Reviewer",
      });
      await seedSourceFile(project, "app.json", [{ key: "hello", sourceText: "Hello", text: "" }]);
      const dialog = await openCreateJobDialog(page, project, ["app.json"]);
      await fillTitle(dialog, "Spring sale");
      await pickTranslator(page, dialog, translator);
      await pickProofreader(page, dialog, reviewer.displayName);
      await pickReferenceFile(page, dialog, "brief.txt", "Keep it short.");
      await submitCreateJob(dialog);
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      const jobs = await db
        .select({ id: schema.jobs.id, kind: schema.jobs.kind })
        .from(schema.jobs)
        .where(eq(schema.jobs.projectId, project.projectId));
      const translation = jobs.find(({ kind }) => kind === "translation")!.id;
      const nobody = page.getByRole("button", { name: uiText(opensMessages.nobody) });
      await openJobPage(page, project, translation);
      await nobody.waitFor({ timeout: UI_TIMEOUT_MS });

      // The translator is told that managers see it, but not who did. Only their first download
      // goes in the activity log.
      await switchTo(page, translator);
      await openJobPage(page, project, translation);
      await page
        .getByText(uiText(jobReferenceFilesMessages.descriptionForReaders))
        .waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await nobody.count()).toBe(0);
      for (let time = 0; time < 2; time++) {
        const download = page.waitForEvent("download");
        await page
          .getByRole("button", {
            name: uiText(jobReferenceFilesMessages.download, { name: "brief.txt" }),
          })
          .click({ timeout: UI_TIMEOUT_MS });
        await download;
        const [event] = await waitForActivityEvents(
          project.organizationId,
          "job_reference_file_opened",
          1,
        );
        expect(event).toMatchObject({
          actorUserId: translator.userId,
          targetId: translation,
          payload: { jobId: translation, fileName: "brief.txt" },
        });
      }

      // The review is linked to the translation, so its reviewer is waited for too.
      await page.context().clearCookies();
      await loginAsIdentity(page, admin);
      await openJobPage(page, project, translation);
      await page
        .getByRole("button", { name: uiText(opensMessages.openedBy, { opened: 1, total: 2 }) })
        .click({ timeout: UI_TIMEOUT_MS });
      const people = (heading: MessageDescriptor) =>
        page.getByRole("group", { name: uiText(heading), exact: true });
      await people(opensMessages.waiting).getByText(reviewer.displayName).waitFor();
      await people(opensMessages.opened).getByText(translator.displayName).waitFor();
    },
    TEST_TIMEOUT_MS,
  );

  // @journey edit.reference.editor
  it(
    "shows a job's reference files beside its strings to a vendor, and not outside the job",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Reference panel E2E");
      const vendor = await addTeammate(admin, project.organizationId, "translator", {
        firstName: "Vera",
        lastName: "Vendor",
      });
      const file = await seedSourceFile(project, "checkout.json", [
        { key: "pay", sourceText: "Pay now", text: "Payer", status: "needs_review" },
        { key: "ship", sourceText: "Ship today", text: "Expédier", status: "needs_review" },
      ]);
      const taskId = await seedPostEditTask(project, {
        ownerUserId: vendor.userId,
        file,
        title: "Translate checkout",
      });
      await openJobPage(page, project, taskId);
      const files = { "brief.txt": "Keep it short.", "layout.txt": "Two lines at most." };
      for (const [name, text] of Object.entries(files)) {
        await pickReferenceFile(page, page, name, text);
        await page.getByText(name, { exact: true }).waitFor({ timeout: UI_TIMEOUT_MS });
      }

      await joinVendorTeam(vendor.identity);
      await switchTo(page, vendor);
      await openTaskContentEditor(page, project, taskId);
      await openRow(editorRow(page, "Pay now"));
      const tab = page.getByRole("tab", {
        name: `${uiText(contentEditorViewTitleMessages.referenceFiles)}, 2`,
      });
      await tab.click({ timeout: UI_TIMEOUT_MS });
      const panel = page.getByTestId("content-editor-panel-reference-files");
      await panel.getByRole("button", { name: /^brief\.txt/ }).click({ timeout: UI_TIMEOUT_MS });
      const brief = panel.getByText(files["brief.txt"], { exact: true });
      await brief.waitFor({ timeout: UI_TIMEOUT_MS });

      // The brief stays while they go on to the next string.
      await openRow(editorRow(page, "Ship today"));
      expect(await brief.isVisible()).toBe(true);

      await panel
        .getByRole("button", { name: uiText(referenceFilesPanelMessages.back), exact: true })
        .click();
      await panel.getByRole("button", { name: /^layout\.txt/ }).click();
      await panel
        .getByText(files["layout.txt"], { exact: true })
        .waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await brief.count()).toBe(0);

      // The same string can be in several jobs, so the file's own editor has no reference files.
      await page.context().clearCookies();
      await loginAsIdentity(page, admin);
      await openContentEditor(page, project, "checkout.json");
      await showFilesPanel(page, "checkout.json");
      expect(await tab.count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey manage.note
  it(
    "keeps a manager's note from the people who do the job, and shows it to another manager",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Manager note E2E");
      const manager = await addTeammate(admin, project.organizationId, "localization_manager", {
        firstName: "Mia",
        lastName: "Manager",
      });
      const translator = await addTeammate(admin, project.organizationId, "translator", {
        firstName: "Tess",
        lastName: "Translator",
      });
      const keyIds = await seedStrings(project, "note");
      // The translator made the job and does it. That doesn't make them a manager.
      const chain = await seedJobChain(project, {
        createdByUserId: translator.userId,
        keyIds,
        steps: [
          {
            kind: "task",
            status: "waiting_for_review",
            ownerUserId: translator.userId,
            title: "Launch strings",
          },
        ],
      });
      const task = chain[0]!;
      const add = uiText(jobManagerNoteMessages.add);
      const note = page.getByRole("region", { name: uiText(jobManagerNoteMessages.heading) });
      const field = page.getByRole("textbox", { name: uiText(jobManagerNoteMessages.heading) });

      await openJobPage(page, project, task);
      await page.getByRole("button", { name: add }).click({ timeout: UI_TIMEOUT_MS });
      await field.fill("Budget is 4,000. The real deadline is Friday.");
      await jobButton(page, jobManagerNoteMessages.save).click();
      await waitForDone(page, doneMarkMessages.saved);

      // Another manager reads it and adds to it.
      await switchTo(page, manager);
      await openJobPage(page, project, task);
      await note.getByText("The real deadline is Friday.").waitFor({ timeout: UI_TIMEOUT_MS });
      await jobButton(page, jobManagerNoteMessages.edit).click();
      await field.fill("Budget is 5,000. The real deadline is Friday.");
      await jobButton(page, jobManagerNoteMessages.save).click();
      await note.getByText("Mia Manager").waitFor({ timeout: UI_TIMEOUT_MS });

      // The translator sees no note and no trace of one, and go-svc refuses it too.
      await switchTo(page, translator);
      const authorization = await openJobPageWithAuthorization(page, project, task);
      await page.getByRole("heading", { level: 1 }).waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await note.count()).toBe(0);
      expect(await page.getByRole("button", { name: add }).count()).toBe(0);
      const path = `/jobs/${task}/manager-note`;
      for (const [method, body] of [
        ["GET", undefined],
        ["PUT", { text: "Mine", baseVersion: 2 }],
      ] as const) {
        const refused = await orgRequest(
          authorization,
          project.organizationSlug,
          method,
          path,
          body,
        );
        expect([refused.status, refused.body.error], method).toEqual([403, "forbidden"]);
        expect(JSON.stringify(refused.body)).not.toContain("Budget");
      }
      for (const read of [`/jobs/${task}`, `/jobs/${task}/events`]) {
        const answer = await orgRequest(authorization, project.organizationSlug, "GET", read);
        expect(answer.status, read).toBe(200);
        expect(JSON.stringify(answer.body), read).not.toContain("Budget");
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey manage.refused
  it(
    "gives a translator no Cancel, Retry or Mark as failed, and go-svc refuses them",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Job page translator E2E");
      const translator = await addTeammate(admin, project.organizationId, "translator", {
        firstName: "Team",
        lastName: "Translator",
      });
      const keyIds = await seedStrings(project, "roles");
      // Both made by the admin: the translator is on the project's team, but neither a manager
      // nor their creator.
      const [failed] = await seedJobChain(project, {
        createdByUserId: project.userId,
        keyIds,
        steps: [{ kind: "agent", status: "failed", title: "Failed AI" }],
      });
      const [running] = await seedJobChain(project, {
        createdByUserId: project.userId,
        keyIds,
        steps: [
          { kind: "agent", status: "running", workflowRunId: "e2e-roles-run", title: "Running AI" },
        ],
      });

      await switchTo(page, translator);
      const authorization = await openJobPageWithAuthorization(page, project, failed!);
      await expectNoManagerActions(page);
      await openJobPage(page, project, running!);
      await expectNoManagerActions(page);

      const refused = [
        await orgRequest(authorization, project.organizationSlug, "POST", `/jobs/${failed}/retry`),
        await orgRequest(
          authorization,
          project.organizationSlug,
          "POST",
          `/jobs/${running}/mark-failed`,
        ),
        await orgRequest(
          authorization,
          project.organizationSlug,
          "POST",
          `/jobs/${running}/cancel`,
        ),
      ];
      expect(refused.map(({ status, body }) => [status, body.error])).toEqual([
        [403, "forbidden"],
        [403, "forbidden"],
        [403, "forbidden"],
      ]);
      expect(await readStatuses([failed!, running!])).toEqual(["failed", "running"]);
      expect(await readJobEvents(failed!)).toEqual([]);
      expect(await readJobEvents(running!)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
