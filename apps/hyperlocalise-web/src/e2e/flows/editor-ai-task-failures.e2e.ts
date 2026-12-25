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
 * AI translation of ticked strings goes wrong in two places. The app can refuse to start it: the
 * dialog says why and nothing runs. Or the start is accepted and the model fails later, in the job:
 * the dialog is closed by then, so a toast in the editor and the job's page say why.
 *
 * docker/ai-mock-e2e/server.mjs plays the model. It refuses a text with MOCK_AI_FAIL in it, and turns
 * one with MOCK_AI_BUSY_3 away three times, which is how often a job asks before it gives up.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { jobActivityViewMessages } from "@/packages/jobs/following-jobs/job-activity-view.messages";
import { jobFailureCodeMessages } from "@/packages/jobs/following-jobs/job-failure-code.messages";
import { jobFailureNoticeMessages } from "@/packages/jobs/following-jobs/job-failure-notice.messages";
import { nativeJobDetailContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { jobActionsMessages } from "@/packages/jobs/completing-jobs/job-actions.messages";
import { contentEditorKeyTaskDialogMessages as dialogMessages } from "@/components/content-editor/project-file/content-editor-key-task-dialog.messages";
import { keyTranslationJobToastMessages as toastMessages } from "@/components/content-editor/project-file/key-translation-job-toast.messages";
import { AI_FEATURES_REQUIRED_CODE, AI_FEATURES_REQUIRED_MESSAGE } from "@/lib/billing/ai-features";
import { db, schema } from "@/lib/database/client";
import { keyJobSelectionMessages } from "@/lib/projects/jobs/key-job";

import { selectionResult, waitForDone } from "../helpers/done-mark";
import { getE2ePage, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import { setWorkspacePlan } from "../helpers/billing";
import {
  chooseAiTranslation,
  replaceUnapproved,
  editorRow,
  openContentEditor,
  openKeyTaskDialog,
  provisionEditorFixture,
  readTranslations,
  type SeededString,
} from "../helpers/content-editor-fixture";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  activityRow,
  expectToast,
  jobButton,
  openJobPage,
  readJob,
  readJobEvents,
  readTranslationJobs,
} from "../helpers/job-page-fixture";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { propertyField, toggleProperties } from "../helpers/property-menu";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";

/** A text no other test has, because the AI mock is asked for its requests by text. */
const unique = (text: string) => `${text} ${randomUUID().slice(0, 8)} now`;

/** Opens a new project with these strings in the editor, as a localisation manager. */
async function openEditorWith(strings: readonly SeededString[], targetLocales = [FRENCH]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginWithRole(page, "localization_manager");
  const { project, file } = await provisionEditorFixture(identity, strings, { targetLocales });
  await openContentEditor(page, project, file.sourcePath);
  return { page, project };
}

/** Ticks the strings and sets the task dialog to AI translation. */
async function openAiDialog(page: Page, strings: readonly SeededString[]) {
  const dialog = await openKeyTaskDialog(
    page,
    strings.map(({ sourceText }) => sourceText),
  );
  await chooseAiTranslation(dialog);
  return dialog;
}

const translateButton = (dialog: Locator) =>
  dialog.getByRole("button", { name: uiText(dialogMessages.translate), exact: true });

/** Clicks Translate and returns the app's answer to the start. */
async function clickTranslate(page: Page, project: NativeProjectFixture, dialog: Locator) {
  const path = `/api/orgs/${project.organizationSlug}/projects/${project.projectId}/jobs`;
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.request().method() === "POST" && new URL(candidate.url()).pathname === path,
    ),
    translateButton(dialog).click(),
  ]);
  return { status: response.status(), body: (await response.json()) as Record<string, unknown> };
}

/** Starts the AI translation, which the app accepts: the dialog closes. Returns the job's id. */
async function startTranslation(page: Page, project: NativeProjectFixture, dialog: Locator) {
  const { status, body } = await clickTranslate(page, project, dialog);
  expect(status).toBe(201);
  await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
  return (body.job as { id: string }).id;
}

async function waitForEnd(jobId: string) {
  return vi.waitFor(async () => {
    const job = await readJob(jobId);
    expect(["succeeded", "failed"]).toContain(job.status);
    return job;
  }, BACKGROUND_WORK);
}

/** How the AI mock answered each request for a string, oldest first. */
async function answersFor(sourceText: string) {
  return (await aiRequestsWithText(sourceText)).map(({ status }) => status);
}

/** Waits until the editor says that a job it started has this problem, for this reason. */
async function waitForProblemToast(
  page: Page,
  title: string,
  reason: Parameters<typeof uiText>[0],
) {
  const toast = page.locator("[data-sonner-toast]").filter({ hasText: title });
  // The editor asks for the job's state every few seconds.
  await toast.waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
  expect(await toast.textContent()).toContain(uiText(reason));
  return toast;
}

/** Waits until the open job page says that the job failed, and for this reason. */
async function expectFailureNotice(page: Page, reason: Parameters<typeof uiText>[0]) {
  const notice = page
    .locator('[data-slot="alert"]')
    .filter({ hasText: uiText(jobFailureNoticeMessages.failedTitle) });
  // The page of a running job asks for its state every few seconds.
  await notice.waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
  expect(await notice.textContent()).toContain(uiText(reason));
}

describe("AI translation of ticked strings that goes wrong", () => {
  useE2eBrowser();

  describe("after it started", () => {
    // @journey start.strings > ai.failed
    it(
      "fails the job when the model refuses every string, keeps the translations, and says why on the job's page",
      async () => {
        const strings: SeededString[] = [
          {
            key: "cart",
            sourceText: unique("Your cart MOCK_AI_FAIL"),
            text: "Votre panier",
            status: "draft",
          },
          { key: "cancel", sourceText: unique("Cancel order MOCK_AI_FAIL") },
          { key: "pay", sourceText: unique("Pay"), text: "Payer", status: "approved" },
        ];
        const { page, project } = await openEditorWith(strings);
        const before = await readTranslations(project.projectId);

        const dialog = await openAiDialog(page, strings);
        // The job may replace the draft, so only the refusal can have kept it.
        await replaceUnapproved(dialog);
        const jobId = await startTranslation(page, project, dialog);

        await selectionResult(
          page,
          uiText(dialogMessages.aiStarted, { count: strings.length }),
        ).waitFor();
        // Once it failed, the editor says so and why, with the way to the job.
        const problem = await waitForProblemToast(
          page,
          uiText(toastMessages.failed),
          jobFailureCodeMessages.modelRequestRejected,
        );
        await problem
          .getByRole("button", { name: uiText(toastMessages.openJob), exact: true })
          .click({ timeout: UI_TIMEOUT_MS });
        await page.waitForURL((url) => url.pathname.endsWith(`/jobs/${jobId}`), {
          timeout: UI_TIMEOUT_MS,
        });
        await expectFailureNotice(page, jobFailureCodeMessages.modelRequestRejected);
        await jobButton(page, jobActionsMessages.retryJob).first().waitFor();

        const failureCounts = { model_request_rejected: 2 };
        const job = await readJob(jobId);
        expect(job).toMatchObject({
          status: "failed",
          outcomePayload: {
            code: "key_translation_failed",
            cause: "model_request_rejected",
            failureCounts,
            failedLocales: [FRENCH],
          },
        });
        expect(job.lastError).toBeTruthy();
        // The history is written just after the job itself.
        await vi.waitFor(async () => {
          expect((await readJobEvents(jobId)).at(-1)).toMatchObject({
            type: "job_failed",
            payload: { cause: "model_request_rejected", failureCounts, followUpJobId: null },
          });
        }, BACKGROUND_WORK);

        // Each string was asked for once, and the approved one never.
        expect(await answersFor(strings[0]!.sourceText)).toEqual([400]);
        expect(await answersFor(strings[1]!.sourceText)).toEqual([400]);
        expect(await answersFor(strings[2]!.sourceText)).toEqual([]);
        expect(await readTranslations(project.projectId)).toEqual(before);
        // Unlike a file job, it starts no second job by itself.
        expect(await readTranslationJobs(project.projectId)).toEqual([
          { id: jobId, status: "failed" },
        ]);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey start.strings > ai.partly
    it(
      "saves the strings the model translated when it refuses another, and names the unfinished language",
      async () => {
        const refused: SeededString = {
          key: "cart",
          sourceText: unique("Your cart MOCK_AI_FAIL"),
          text: "Votre panier",
          status: "draft",
        };
        const fine: SeededString = { key: "cancel", sourceText: unique("Cancel order") };
        const { page, project } = await openEditorWith([refused, fine]);

        const dialog = await openAiDialog(page, [refused, fine]);
        await replaceUnapproved(dialog);
        const jobId = await startTranslation(page, project, dialog);

        expect(await waitForEnd(jobId)).toMatchObject({
          status: "succeeded",
          lastError: null,
          outcomePayload: {
            kind: "key_translation_result",
            stringCount: 2,
            translated: { [FRENCH]: 1 },
            failed: { [FRENCH]: 1 },
            failureCounts: { [FRENCH]: { model_request_rejected: 1 } },
          },
        });
        const translated = `[${FRENCH}] ${fine.sourceText}`;
        expect(await readTranslations(project.projectId)).toEqual({
          cart: { text: "Votre panier", status: "draft" },
          cancel: { text: translated, status: "needs_review" },
        });
        // The open editor shows both without a reload.
        await editorRow(page, fine.sourceText)
          .filter({ hasText: translated })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await editorRow(page, refused.sourceText)
          .filter({ hasText: "Votre panier" })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        // It also says that one is missing, and why.
        await waitForProblemToast(
          page,
          uiText(toastMessages.partial, { count: 1 }),
          jobFailureCodeMessages.modelRequestRejected,
        );

        await openJobPage(page, project, jobId);
        const french = activityRow(
          page,
          uiText(jobActivityViewMessages.localeProgress, { translated: 1, total: 2 }),
        );
        await french.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await french.textContent()).toContain(FRENCH);
        await french
          .getByRole("img", { name: uiText(jobActivityViewMessages.localeStatusFailed) })
          .waitFor({ state: "visible" });
        await jobButton(page, jobActivityViewMessages.showTimeline).click();
        const failure = activityRow(page, uiPattern(jobActivityViewMessages.stepLocaleFailed));
        await failure.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        const reason = await failure.textContent();
        expect(reason).toContain(uiText(jobActivityViewMessages.failedStrings, { count: 1 }));
        expect(reason).toContain(uiText(jobFailureCodeMessages.modelRequestRejected));
      },
      TEST_TIMEOUT_MS,
    );

    // @journey ai.failed.retry
    it(
      "gives up on a model that stays busy, and translates once someone retries the job",
      async () => {
        const string: SeededString = {
          key: "cancel",
          sourceText: unique("Cancel order MOCK_AI_BUSY_3"),
        };
        const { page, project } = await openEditorWith([string]);
        const jobId = await startTranslation(page, project, await openAiDialog(page, [string]));

        expect(await waitForEnd(jobId)).toMatchObject({
          status: "failed",
          outcomePayload: {
            code: "key_translation_failed",
            cause: "model_rate_limited",
            failureCounts: { model_rate_limited: 1 },
          },
        });
        expect(await answersFor(string.sourceText)).toEqual([429, 429, 429]);
        expect(await readTranslations(project.projectId)).toEqual({});

        await openJobPage(page, project, jobId);
        await expectFailureNotice(page, jobFailureCodeMessages.modelRateLimited);
        await jobButton(page, jobActionsMessages.retryJob).first().click();
        await waitForDone(page, nativeJobDetailContentMessages.jobQueuedForRetry);

        await vi.waitFor(async () => {
          expect(await readJob(jobId)).toMatchObject({ status: "succeeded", lastError: null });
        }, BACKGROUND_WORK);
        expect(await answersFor(string.sourceText)).toEqual([429, 429, 429, 200]);
        expect(await readTranslations(project.projectId)).toEqual({
          cancel: { text: `[${FRENCH}] ${string.sourceText}`, status: "needs_review" },
        });
        expect(await readTranslationJobs(project.projectId)).toEqual([
          { id: jobId, status: "succeeded" },
        ]);
        await page
          .getByText(uiText(jobFailureNoticeMessages.failedTitle))
          .waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      },
      TEST_TIMEOUT_MS,
    );
  });

  // Each change is made by someone else while the dialog is open.
  // @journey translate.strings.refused
  it.each<{
    reason: string;
    refuse: (project: NativeProjectFixture) => Promise<unknown>;
    allow: (project: NativeProjectFixture) => Promise<unknown>;
    status: number;
    answer: { error: string; message: string };
  }>([
    {
      reason: "the workspace's plan has no AI",
      refuse: ({ organizationId }) => setWorkspacePlan(organizationId, "free"),
      allow: ({ organizationId }) => setWorkspacePlan(organizationId, "growth"),
      status: 403,
      answer: { error: AI_FEATURES_REQUIRED_CODE, message: AI_FEATURES_REQUIRED_MESSAGE },
    },
    {
      reason: "every ticked string is hidden",
      refuse: ({ projectId }) => setHidden(projectId, true),
      allow: ({ projectId }) => setHidden(projectId, false),
      status: 400,
      answer: {
        error: "no_strings_matched",
        message: keyJobSelectionMessages.no_strings_matched,
      },
    },
    {
      reason: "a chosen language has left the project",
      refuse: ({ projectId }) => setLanguages(projectId, [FRENCH]),
      allow: ({ projectId }) => setLanguages(projectId, [FRENCH, GERMAN]),
      status: 400,
      answer: {
        error: "job_target_locale_not_in_project",
        message: `Target locale is not enabled on this project: ${GERMAN}`,
      },
    },
  ])(
    "does not start when $reason: the dialog stays with the reason, nothing runs, and it can start later",
    async ({ refuse, allow, status, answer }) => {
      const cart: SeededString = {
        key: "cart",
        sourceText: unique("Your cart"),
        text: "Votre panier",
        status: "draft",
      };
      const cancel: SeededString = { key: "cancel", sourceText: unique("Cancel order") };
      const { page, project } = await openEditorWith([cart, cancel], [FRENCH, GERMAN]);
      const { projectId } = project;
      const before = await readTranslations(projectId);
      const dialog = await openAiDialog(page, [cart, cancel]);
      // The editor's own language is ticked already.
      const languages = uiText(dialogMessages.languages);
      await toggleProperties(dialog, languages, [GERMAN]);
      const chosen = await propertyField(dialog, languages).textContent();

      await refuse(project);
      const refused = await clickTranslate(page, project, dialog);
      expect(refused.status).toBe(status);
      expect(refused.body).toMatchObject(answer);
      await dialog.getByRole("alert").filter({ hasText: answer.message }).waitFor();

      // The dialog keeps what was chosen, so the person can try again.
      expect(await dialog.isVisible()).toBe(true);
      expect(await propertyField(dialog, languages).textContent()).toBe(chosen);
      await vi.waitFor(async () => expect(await translateButton(dialog).isEnabled()).toBe(true), {
        timeout: UI_TIMEOUT_MS,
      });
      expect(await readTranslationJobs(projectId)).toEqual([]);
      expect(await readTranslations(projectId)).toEqual(before);
      expect(await readTranslations(projectId, GERMAN)).toEqual({});
      for (const { sourceText } of [cart, cancel]) {
        expect(await answersFor(sourceText)).toEqual([]);
      }

      await allow(project);
      const jobId = await startTranslation(page, project, dialog);
      expect(await waitForEnd(jobId)).toMatchObject({ status: "succeeded", lastError: null });
      expect(await readTranslationJobs(projectId)).toEqual([{ id: jobId, status: "succeeded" }]);
      const translated = (locale: string, { sourceText }: SeededString) => ({
        text: `[${locale}] ${sourceText}`,
        status: "needs_review",
      });
      expect(await readTranslations(projectId)).toEqual({
        ...before,
        cancel: translated(FRENCH, cancel),
      });
      expect(await readTranslations(projectId, GERMAN)).toEqual({
        cart: translated(GERMAN, cart),
        cancel: translated(GERMAN, cancel),
      });
    },
    TEST_TIMEOUT_MS,
  );
});

function setHidden(projectId: string, isHidden: boolean) {
  return db
    .update(schema.projectTranslationKeys)
    .set({ isHidden })
    .where(eq(schema.projectTranslationKeys.projectId, projectId));
}

function setLanguages(projectId: string, targetLocales: string[]) {
  return db.update(schema.projects).set({ targetLocales }).where(eq(schema.projects.id, projectId));
}
