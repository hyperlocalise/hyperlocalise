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
 * What happens to a person's task when something around it goes wrong or changes: nobody claims it,
 * the AI job before it fails, is stuck or leaves strings out, queries are still open, a reviewer
 * sends a string back, its owner leaves the workspace, or its file is moved or deleted.
 */
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { nativeJobDetailContentMessages as jobMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { jobStatusDialogsMessages } from "@/packages/jobs/completing-jobs/job-status-dialogs.messages";
import { jobCatPageContentMessages as jobEditorMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/strings/_components/job-content-editor-page-content.messages";
import { projectFileDeleteDialogMessages as deleteMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-delete-dialog.messages";
import { projectFileMoveDialogMessages as moveMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-move-dialog.messages";
import { projectFileTreeContextMenuMessages as fileMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { contentEditorFileViewMessages } from "@/components/content-editor/file-view/content-editor-file-view.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";

import { waitForDone } from "../helpers/done-mark";
import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  openTaskContentEditor,
  readTranslations,
  saveDraft,
  SAVED,
  seedPostEditTask,
  seedSourceFile,
  skipEditorIntroduction,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { handTaskTo, sendBackString } from "../helpers/editor-actions";
import { provisionTranslatedImage, readVariant } from "../helpers/image-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  chooseJobAction,
  confirmInDialog,
  jobButton,
  openJobPage,
  readActionEvents,
  readJob,
  readStatuses,
  readTranslationJobs,
  seedJobChain,
  uploadSources,
} from "../helpers/job-page-fixture";
import {
  addTeammate,
  applyTemplate,
  readTemplateChains,
  switchTo,
  type Teammate,
  type TemplateTask,
} from "../helpers/job-template-fixture";
import { openMembersPage, removeMember } from "../helpers/members";
import {
  announceChanges,
  expectAvailable,
  expectNotices,
  expectOwner,
  markDone,
  openTask,
  openTaskFromInbox,
  remind,
  requestAs,
  seedPersonTasks,
  type PersonTask,
} from "../helpers/person-task-fixture";
import { chooseFileAction, fileRow, openFilesPage } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { addQuery } from "../helpers/query-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";
import { expectFailure } from "../helpers/failure-notice";

/** Several people sign in in turn, and some tests wait for an import and an AI translation. */
const TEST_TIMEOUT_MS = 480_000;
const UI_TIMEOUT_MS = 30_000;
const HOUR_MS = 60 * 60 * 1000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const PAY_NOW = "Pay now";
/** What AI wrote for it. A task's editor opens on strings that have a text and no approval. */
const FROM_AI = "Règlement";
const REFUSED = "Your trip starts soon MOCK_AI_FAIL";

/** A signed-in admin with a project, whose team the people added here join. */
async function signIn() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Task changes E2E", {
    targetLocales: [FRENCH, GERMAN],
  });
  const admin: Teammate = { identity, userId: project.userId, displayName: "" };
  const add = (firstName: string, role: OrganizationMembershipRole) =>
    addTeammate(identity, project.organizationId, role, { firstName, lastName: "Changetest" });
  return { page, project, admin, add };
}

/** Adds a file whose only string is `PAY_NOW`, with a French translation from AI unless told not. */
async function seedPayNow(project: NativeProjectFixture, { translated = true } = {}) {
  const id = randomUUID().slice(0, 8);
  const strings: SeededString[] = [
    { key: `${id}.pay`, sourceText: PAY_NOW, text: translated ? FROM_AI : undefined },
  ];
  const file = await seedSourceFile(project, `locales/${id}.json`, strings);
  return { ...file, key: `${id}.pay` };
}

/** Saves a template that starts with these steps, and returns its id. */
async function saveTemplate(
  admin: Teammate,
  input: { name: string; head: "none" | "ai_translate"; step: "post_edit" | "proofread" },
  owner: Teammate,
) {
  const saved = await requestAs(admin, "POST", "/job-templates", {
    name: input.name,
    description: "",
    head: input.head,
    steps: [
      {
        id: "step",
        step: input.step,
        assignment: { mode: "direct", workosUserId: owner.identity.workosUserId },
      },
    ],
  });
  expect(saved.status, JSON.stringify(saved.body)).toBe(201);
  return (saved.body as { jobTemplate: { id: string } }).jobTemplate.id;
}

/** Has AI translate an uploaded file, with this person's post-edit after it. */
async function translateThenEdit(
  page: Page,
  project: NativeProjectFixture,
  admin: Teammate,
  owner: Teammate,
  fileName: string,
) {
  const name = `After AI ${randomUUID().slice(0, 8)}`;
  await saveTemplate(admin, { name, head: "ai_translate", step: "post_edit" }, owner);
  await applyTemplate(page, project, { templateName: name, fileNames: [fileName] });
  const [[edit]] = (await readTemplateChains(project.projectId)) as [[TemplateTask]];
  expect(edit).toMatchObject({ status: "queued", ownerUserId: owner.userId });
  return edit;
}

/** Waits until none of the project's AI jobs runs, also none that one starts as it ends. */
async function waitForAiJobs(projectId: string) {
  const ended = async () => {
    const jobs = await readTranslationJobs(projectId);
    expect(jobs.filter(({ status }) => status === "queued" || status === "running")).toEqual([]);
    return jobs;
  };
  await vi.waitFor(ended, BACKGROUND_WORK);
  await new Promise((resolve) => setTimeout(resolve, 3_000));
  return vi.waitFor(ended, BACKGROUND_WORK);
}

async function markDoneAs(person: Teammate, task: PersonTask) {
  const done = await requestAs(person, "POST", `/jobs/${task.id}/mark-done`);
  expect(done.status, JSON.stringify(done.body)).toBe(200);
}

/** Waits until the task has this status. */
async function expectStatus(task: Pick<PersonTask, "id">, status: string) {
  await vi.waitFor(async () => {
    expect((await readJob(task.id)).status).toBe(status);
  }, SAVED);
}

/** Who was told that a string was sent back to them. */
async function readSentBackRecipients(projectId: string) {
  const notices = await db
    .select({ recipientUserId: schema.issueNotifications.recipientUserId })
    .from(schema.issueNotifications)
    .where(
      and(
        eq(schema.issueNotifications.projectId, projectId),
        eq(schema.issueNotifications.type, "sent_back"),
      ),
    );
  return notices.map(({ recipientUserId }) => recipientUserId);
}

/** Saves the French translation of `PAY_NOW` in the person's task, as that person. */
async function translateInTask(
  page: Page,
  project: NativeProjectFixture,
  task: Pick<PersonTask, "id">,
  key: string,
  text: string,
) {
  await openTaskContentEditor(page, project, task.id);
  await saveDraft(page, editorRow(page, PAY_NOW), text);
  await vi.waitFor(async () => {
    expect((await readTranslations(project.projectId))[key]?.text).toBe(text);
  }, SAVED);
}

describe("a person's task when something around it changes", () => {
  useE2eBrowser();

  // @journey assign.claim.due
  it(
    "tells the managers once when nobody has claimed a task a day before it is due",
    async () => {
      const { page, project, admin, add } = await signIn();
      const ana = await add("Ana", "reviewer");
      const mia = await add("Mia", "localization_manager");
      const claimable = async (title: string, dueInHours: number) => {
        const [task] = await seedPersonTasks(project, admin.userId, [
          { title, claimPeople: [ana], dueAt: new Date(Date.now() + dueInHours * HOUR_MS) },
        ]);
        return task!;
      };
      const soon = await claimable("Due tomorrow morning", 20);
      const later = await claimable("Due next week", 7 * 24);
      const claimed = await claimable("Claimed already", 20);
      const tasks = [soon, later, claimed];
      await announceChanges(tasks);
      expect((await requestAs(ana, "POST", `/jobs/${claimed.id}/claim`)).status).toBe(200);
      await announceChanges(tasks);

      const unclaimed = [admin, mia].map(({ userId }) => ["job_unclaimed", userId] as const);
      await remind();
      await expectNotices(project, soon, unclaimed, "job_unclaimed");
      await remind();
      await expectNotices(project, soon, unclaimed, "job_unclaimed");
      await expectNotices(project, later, [], "job_unclaimed");
      await expectNotices(project, claimed, [], "job_unclaimed");

      // The manager opens it from the notice and gives it to someone.
      await switchTo(page, mia);
      await openTaskFromInbox(page, project, soon, {
        typeLabel: "jobUnclaimedType",
        button: "claimTask",
      });
      await handTaskTo(page, { ...project, taskId: soon.id }, ana.identity.email);
      await expectOwner(soon, ana);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey ai.partly > ai.partly.next
  it(
    "gives the person after an AI job the strings that it left out",
    async () => {
      const { page, project, admin, add } = await signIn();
      const eve = await add("Eve", "translator");
      // The AI mock refuses any text with MOCK_AI_FAIL in it. A job on strings still finishes with
      // the others, unlike one on a file. This one waits to be started, as a queued job may be.
      const file = await seedSourceFile(project, "locales/trip.json", [
        { key: "good", sourceText: "Good to go" },
        { key: "refused", sourceText: REFUSED },
      ]);
      const [aiJobId, taskId] = (await seedJobChain(project, {
        createdByUserId: admin.userId,
        keyIds: Object.values(file.keyIds),
        steps: [
          { kind: "agent", status: "queued", title: "Translate the trip" },
          { kind: "task", status: "queued", ownerUserId: eve.userId, title: "Finish the trip" },
        ],
      })) as [string, string];
      const edit = { id: taskId, title: "Finish the trip" };
      const started = await requestAs(admin, "POST", `/jobs/${aiJobId}/retry`);
      expect(started.status, JSON.stringify(started.body)).toBeLessThan(300);
      await vi.waitFor(async () => {
        expect(await readJob(aiJobId)).toMatchObject({
          status: "succeeded",
          outcomePayload: { translated: { [FRENCH]: 1 }, failed: { [FRENCH]: 1 } },
        });
      }, BACKGROUND_WORK);
      expect((await readTranslations(project.projectId)).good?.text).toBe(`[${FRENCH}] Good to go`);

      await announceChanges([{ id: aiJobId, title: "" }, edit]);
      await expectStatus(edit, "waiting_for_review");
      await expectNotices(project, edit, [["job_opened", eve.userId]], "job_opened");

      // The editor opens on what AI translated. Mark done finds the string left out and leads to it.
      await switchTo(page, eve);
      await openTask(page, project, edit);
      await markDone(page);
      await page
        .getByRole("alertdialog")
        .getByRole("link", { name: uiText(jobStatusDialogsMessages.showUntranslatedStrings) })
        .click({ timeout: UI_TIMEOUT_MS });
      await page.waitForURL(/queueFilter=untranslated/, { timeout: UI_TIMEOUT_MS });
      await skipEditorIntroduction(page);
      const leftOut = editorRow(page, REFUSED);
      await leftOut.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await editorRow(page, "Good to go").count()).toBe(0);
      expect((await readJob(edit.id)).status).toBe("waiting_for_review");
      await saveDraft(page, leftOut, "Votre voyage commence bientôt");
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId)).refused?.text).toBe(
          "Votre voyage commence bientôt",
        );
      }, SAVED);
      await openTask(page, project, edit);
      await markDone(page);
      await expectStatus(edit, "succeeded");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey ai.failed > ai.failed.retry > ai.failed.retry.next > edit.done
  it(
    "opens the task that waits for a failed AI job once a manager's retry succeeds",
    async () => {
      const { page, project, admin, add } = await signIn();
      const eve = await add("Eve", "translator");
      // The AI mock refuses any text with MOCK_AI_FAIL in it.
      const fileName = "refused.json";
      await uploadSources(page, project, [
        { name: fileName, content: `{ "pay": "MOCK_AI_FAIL" }\n`, keys: ["pay"] },
      ]);
      const edit = await translateThenEdit(page, project, admin, eve, fileName);
      const jobs = await waitForAiJobs(project.projectId);
      expect(new Set(jobs.map(({ status }) => status))).toEqual(new Set(["failed"]));
      await announceChanges([edit]);
      expect((await readJob(edit.id)).status).toBe("queued");
      await expectNotices(project, edit, [], "job_opened");

      // Someone fixes the text, which the next run reads.
      await db
        .update(schema.projects)
        .set({ sourceTextEditable: true })
        .where(eq(schema.projects.id, project.projectId));
      await db
        .update(schema.projectTranslationKeys)
        .set({
          sourceText: PAY_NOW,
          normalizedSourceText: PAY_NOW.toLowerCase(),
          importedSourceText: "MOCK_AI_FAIL",
        })
        .where(eq(schema.projectTranslationKeys.projectId, project.projectId));

      const aiJobId = (await readJob(edit.id)).afterJobId!;
      await openJobPage(page, project, aiJobId);
      await jobButton(page, jobMessages.retryJob).first().click({ timeout: UI_TIMEOUT_MS });
      await waitForDone(page, jobMessages.jobQueuedForRetry);
      await vi.waitFor(async () => {
        expect((await readJob(aiJobId)).status).toBe("succeeded");
      }, BACKGROUND_WORK);

      await announceChanges([{ id: aiJobId, title: "" }, edit]);
      await expectStatus(edit, "waiting_for_review");
      await expectNotices(project, edit, [["job_opened", eve.userId]], "job_opened");
      await switchTo(page, eve);
      await openTaskContentEditor(page, project, edit.id);
      await editorRow(page, PAY_NOW)
        .filter({ hasText: `[${FRENCH}] ${PAY_NOW}` })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await openTask(page, project, edit);
      await markDone(page);
      await expectStatus(edit, "succeeded");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey ai.unstarted
  it(
    "starts an AI job that never began with Retry, or gives up on it with Mark as failed",
    async () => {
      const { page, project, admin, add } = await signIn();
      const eve = await add("Eve", "translator");
      const stuckChain = async () => {
        const file = await seedPayNow(project, { translated: false });
        const [aiJobId, taskId] = (await seedJobChain(project, {
          createdByUserId: admin.userId,
          keyIds: Object.values(file.keyIds),
          steps: [
            { kind: "agent", status: "queued", title: "Never started" },
            { kind: "task", status: "queued", ownerUserId: eve.userId, title: "Waits for AI" },
          ],
        })) as [string, string];
        return { file, aiJobId, task: { id: taskId, title: "Waits for AI" } };
      };

      const retried = await stuckChain();
      await openJobPage(page, project, retried.aiJobId);
      await jobButton(page, jobMessages.retryJob).first().click({ timeout: UI_TIMEOUT_MS });
      await waitForDone(page, jobMessages.jobQueuedForRetry);
      await vi.waitFor(async () => {
        expect((await readJob(retried.aiJobId)).status).toBe("succeeded");
      }, BACKGROUND_WORK);
      expect((await readTranslations(project.projectId))[retried.file.key]?.text).toBe(
        `[${FRENCH}] ${PAY_NOW}`,
      );
      await announceChanges([{ id: retried.aiJobId, title: "" }, retried.task]);
      await expectStatus(retried.task, "waiting_for_review");

      const givenUp = await stuckChain();
      await openJobPage(page, project, givenUp.aiJobId);
      await chooseJobAction(page, jobMessages.markAsFailed);
      await confirmInDialog(page, jobMessages.markFailedConfirm);
      await waitForDone(page, jobMessages.jobMarkedAsFailed);
      expect(await readJob(givenUp.aiJobId)).toMatchObject({
        status: "failed",
        lastError: "Marked failed by user",
      });
      await announceChanges([{ id: givenUp.aiJobId, title: "" }, givenUp.task]);
      expect(await readStatuses([givenUp.aiJobId, givenUp.task.id])).toEqual(["failed", "queued"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey edit.blocked.queries > edit.done
  it(
    "asks before a task is marked done while queries on its language are open",
    async () => {
      const { page, project, admin, add } = await signIn();
      const eve = await add("Eve", "translator");
      const [task] = (await seedPersonTasks(project, admin.userId, [
        { title: "Edit with questions", ownerUserId: eve.userId },
      ])) as [PersonTask];
      await addQuery(project, { title: "Formal or informal?", targetLocale: FRENCH });
      // Neither another language's query nor a closed one counts.
      await addQuery(project, { title: "Which currency?", targetLocale: GERMAN });
      const closed = await addQuery(project, { title: "Which tone?", targetLocale: FRENCH });
      await db
        .update(schema.issueSheetIssues)
        .set({ status: "resolved" })
        .where(eq(schema.issueSheetIssues.id, closed.id));

      await switchTo(page, eve);
      await openTask(page, project, task);
      await markDone(page);
      const dialog = page.getByRole("alertdialog");
      const warning = dialog.getByText(
        uiText(jobStatusDialogsMessages.markTaskDoneOpenQueries, { count: 1 }),
      );
      await warning.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await confirmInDialog(page, jobStatusDialogsMessages.keepTaskOpen);
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect((await readJob(task.id)).status).toBe("waiting_for_review");
      expect(await requestAs(eve, "POST", `/jobs/${task.id}/mark-done`)).toMatchObject({
        status: 409,
        body: { error: "open_queries", details: { count: 1 } },
      });

      await markDone(page);
      await warning.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await confirmInDialog(page, jobStatusDialogsMessages.markTaskDoneAnyway);
      await expectStatus(task, "succeeded");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey review.back.others
  it(
    "sends a string back to a translator whose task is still open, and leaves the task as it is",
    async () => {
      const { page, project, admin, add } = await signIn();
      const tess = await add("Tess", "translator");
      const pia = await add("Pia", "reviewer");
      const file = await seedPayNow(project);
      const title = "Translate the checkout";
      const task = {
        id: await seedPostEditTask(project, { ownerUserId: tess.userId, file, title }),
        title,
      };
      await switchTo(page, tess);
      await translateInTask(page, project, task, file.key, "Payer");

      await switchTo(page, pia);
      const review = await seedReview(project, admin, pia, file);
      await openTaskContentEditor(page, project, review.id);
      await sendBackString(page, editorRow(page, PAY_NOW), "Add “maintenant”.");
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId))[file.key]?.status).toBe("rejected");
        expect(await readSentBackRecipients(project.projectId)).toEqual([tess.userId]);
      }, SAVED);
      expect(await readJob(task.id)).toMatchObject({
        status: "waiting_for_review",
        ownerUserId: tess.userId,
      });
      expect(await readActionEvents(task.id)).toEqual([]);

      await switchTo(page, tess);
      await translateInTask(page, project, task, file.key, "Payer maintenant");
      expect((await readTranslations(project.projectId))[file.key]?.status).not.toBe("rejected");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey review.back.others
  it(
    "sends a string that two people changed back to the last of them only, and an AI one to nobody",
    async () => {
      const { page, project, admin, add } = await signIn();
      const tess = await add("Tess", "translator");
      const eve = await add("Eve", "translator");
      const pia = await add("Pia", "reviewer");
      const file = await seedPayNow(project);
      const done: PersonTask[] = [];
      for (const [person, text] of [
        [tess, "Payer"],
        [eve, "Payez"],
      ] as const) {
        const title = `Work of ${person.displayName}`;
        const task = {
          id: await seedPostEditTask(project, { ownerUserId: person.userId, file, title }),
          title,
        };
        await switchTo(page, person);
        await translateInTask(page, project, task, file.key, text);
        await markDoneAs(person, task);
        done.push(task);
      }
      const byAi = await seedPayNow(project);

      await switchTo(page, pia);
      const aiReview = await seedReview(project, admin, pia, byAi);
      await openTaskContentEditor(page, project, aiReview.id);
      await sendBackString(page, editorRow(page, PAY_NOW), "Not our wording.");
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId))[byAi.key]?.status).toBe("rejected");
      }, SAVED);
      const review = await seedReview(project, admin, pia, file);
      await openTaskContentEditor(page, project, review.id);
      await sendBackString(page, editorRow(page, PAY_NOW), "Use the infinitive.");
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId))[file.key]?.status).toBe("rejected");
      }, SAVED);

      await vi.waitFor(async () => {
        expect(await readStatuses(done.map(({ id }) => id))).toEqual([
          "succeeded",
          "waiting_for_review",
        ]);
      }, SAVED);
      expect(await readSentBackRecipients(project.projectId)).toEqual([eve.userId]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey review.image > review.done
  it(
    "lets a reviewer approve a translated image in their task and mark it done",
    async () => {
      const image = await provisionTranslatedImage("Free delivery", [FRENCH]);
      const { page, project, projectId } = image;
      const admin = { identity: image.identity, userId: project.userId, displayName: "" };
      const pia = await addTeammate(image.identity, project.organizationId, "reviewer", {
        firstName: "Pia",
        lastName: "Changetest",
      });
      const templateId = await saveTemplate(
        admin,
        { name: "Image review", head: "none", step: "proofread" },
        pia,
      );
      const applied = await requestAs(admin, "POST", `/job-templates/${templateId}/apply`, {
        projectId,
        sourceFileIds: [image.fileId],
      });
      expect(applied.status, JSON.stringify(applied.body)).toBeLessThan(300);
      const [[review]] = (await readTemplateChains(projectId)) as [[TemplateTask]];
      expect((await readVariant(projectId, FRENCH)).status).toBe("needs_review");

      await switchTo(page, pia);
      await openTaskContentEditor(page, project, review.id);
      await page
        .getByTestId("content-editor-workspace:segment-editor")
        .getByRole("button", { name: uiText(contentEditorFileViewMessages.approve), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await vi.waitFor(async () => {
        expect((await readVariant(projectId, FRENCH)).status).toBe("approved");
      }, SAVED);
      await openTask(page, project, review);
      await markDone(page);
      await expectStatus(review, "succeeded");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey manage.reopen.refused
  it(
    "does not reopen a task when the step after it is finished or cancelled",
    async () => {
      const { page, project, admin, add } = await signIn();
      const eve = await add("Eve", "translator");
      const pia = await add("Pia", "reviewer");
      const chain = async () =>
        (await seedPersonTasks(project, admin.userId, [
          { title: "Edit", ownerUserId: eve.userId },
          { title: "Proofread", ownerUserId: pia.userId },
        ])) as [PersonTask, PersonTask];
      const [edit, proofread] = await chain();
      await markDoneAs(eve, edit);
      await announceChanges([edit, proofread]);
      await markDoneAs(pia, proofread);

      await openTask(page, project, edit);
      await jobButton(page, jobMessages.reopenTask).click({ timeout: UI_TIMEOUT_MS });
      await confirmInDialog(page, jobMessages.reopenTask);
      await expectFailure(page, uiText(jobMessages.laterStepFinished));
      expect(await readStatuses([edit.id, proofread.id])).toEqual(["succeeded", "succeeded"]);

      const [otherEdit, cancelled] = await chain();
      await markDoneAs(eve, otherEdit);
      expect((await requestAs(admin, "POST", `/jobs/${cancelled.id}/cancel`)).status).toBe(200);
      expect(await requestAs(admin, "POST", `/jobs/${otherEdit.id}/reopen`)).toMatchObject({
        status: 409,
        body: { error: "later_step_finished" },
      });
      expect(await readStatuses([otherEdit.id, cancelled.id])).toEqual(["succeeded", "cancelled"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey manage.leaves > manage.reassign > edit.done
  it(
    "takes open tasks off someone who leaves, and tells the managers who then hand them on",
    async () => {
      const { page, project, admin, add } = await signIn();
      const eve = await add("Eve", "translator");
      const ben = await add("Ben", "translator");
      const mia = await add("Mia", "localization_manager");
      const [finished, open, waiting] = (await seedPersonTasks(project, admin.userId, [
        { title: "Finished before leaving", ownerUserId: eve.userId },
        { title: "Half done", ownerUserId: eve.userId },
        { title: "Not started", ownerUserId: eve.userId },
      ])) as [PersonTask, PersonTask, PersonTask];
      const [shared] = (await seedPersonTasks(project, admin.userId, [
        { title: "Claimed by Eve", claimPeople: [eve, ben] },
      ])) as [PersonTask];
      const tasks = [finished, open, waiting, shared];
      await markDoneAs(eve, finished);
      expect((await requestAs(eve, "POST", `/jobs/${shared.id}/claim`)).status).toBe(200);
      await announceChanges(tasks);
      expect(await readStatuses(tasks.map(({ id }) => id))).toEqual([
        "succeeded",
        "waiting_for_review",
        "queued",
        "waiting_for_review",
      ]);

      await openMembersPage(page, admin.identity);
      await removeMember(page, eve.identity.email);
      await expectOwner(finished, eve);
      for (const task of [open, waiting, shared]) {
        await expectOwner(task, null);
      }
      await announceChanges(tasks);

      // The admin who removed Eve made the tasks. They and the manager hear that nobody has them.
      const nobody = [admin, mia].map(({ userId }) => ["job_unclaimed", userId] as const);
      await expectNotices(project, open, nobody, "job_unclaimed");
      await expectNotices(project, waiting, nobody, "job_unclaimed");
      await expectNotices(project, finished, [], "job_unclaimed");
      // Ben may claim the shared one, so it is offered to him instead.
      await expectNotices(project, shared, [], "job_unclaimed");
      await switchTo(page, ben);
      await expectAvailable(page, project.organizationSlug, shared);

      await switchTo(page, mia);
      await openTaskFromInbox(page, project, open, {
        typeLabel: "jobUnclaimedType",
        button: "claimTask",
      });
      await handTaskTo(page, { ...project, taskId: open.id }, ben.identity.email);
      await expectOwner(open, ben);
      await switchTo(page, ben);
      await openTask(page, project, open);
      await markDone(page);
      await expectStatus(open, "succeeded");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey manage.file > edit.work > edit.done
  it(
    "keeps a task going when its file is moved, under the file's new name",
    async () => {
      const { page, project, add } = await signIn();
      const eve = await add("Eve", "translator");
      const file = await seedPayNow(project);
      const title = "Translate the checkout";
      const task = {
        id: await seedPostEditTask(project, { ownerUserId: eve.userId, file, title }),
        title,
      };
      const movedPath = `shop/moved-${randomUUID().slice(0, 8)}.json`;

      await openFilesPage(page, project, file.sourcePath);
      await chooseFileAction(page, file.sourcePath, fileMenuMessages.moveFile);
      const dialog = page.getByRole("dialog", { name: uiPattern(moveMessages.title) });
      await dialog.getByLabel(uiText(moveMessages.pathLabel)).fill(movedPath);
      await dialog.getByRole("button", { name: uiText(moveMessages.confirm) }).click();
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await fileRow(page, movedPath).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      await switchTo(page, eve);
      await openTask(page, project, task);
      const job = page.getByTestId("page-job-detail");
      const movedName = movedPath.split("/").at(-1)!;
      await job.getByText(movedName).first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await job.getByText(file.sourcePath.split("/").at(-1)!).count()).toBe(0);
      // Tasks are found by their file's name.
      const found = await requestAs(eve, "GET", `/jobs?search=${encodeURIComponent(movedName)}`);
      expect((found.body as { jobs: { id: string }[] }).jobs.map(({ id }) => id)).toEqual([
        task.id,
      ]);

      await translateInTask(page, project, task, file.key, "Payer");
      await openTask(page, project, task);
      await markDone(page);
      await expectStatus(task, "succeeded");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey manage.file
  it(
    "keeps the task of a deleted file, says that the file is gone, and lets its owner finish it",
    async () => {
      const { page, project, add } = await signIn();
      const eve = await add("Eve", "translator");
      const file = await seedPayNow(project);
      const title = "Translate the checkout";
      const task = {
        id: await seedPostEditTask(project, { ownerUserId: eve.userId, file, title }),
        title,
      };

      await openFilesPage(page, project, file.sourcePath);
      await chooseFileAction(page, file.sourcePath, fileMenuMessages.deleteFile);
      const confirm = page.getByRole("alertdialog");
      await confirm.getByRole("button", { name: uiText(deleteMessages.confirm) }).click();
      await confirm.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await fileRow(page, file.sourcePath).waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });

      await switchTo(page, eve);
      await openTask(page, project, task);
      await page
        .getByTestId("page-job-detail")
        .getByRole("link", { name: uiText(jobMessages.openEditor) })
        .click({ timeout: UI_TIMEOUT_MS });
      await page
        .getByText(uiText(jobEditorMessages.sourceFileNoLongerLinked))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await openTask(page, project, task);
      await markDone(page);
      await expectStatus(task, "succeeded");
    },
    TEST_TIMEOUT_MS,
  );
});

/** Gives a reviewer an open proofread of a seeded file. */
async function seedReview(
  project: NativeProjectFixture,
  admin: Teammate,
  reviewer: Teammate,
  file: { storedFileId: string },
) {
  const templateId = await saveTemplate(
    admin,
    { name: `Review ${randomUUID().slice(0, 8)}`, head: "none", step: "proofread" },
    reviewer,
  );
  const applied = await requestAs(admin, "POST", `/job-templates/${templateId}/apply`, {
    projectId: project.projectId,
    sourceFileIds: [file.storedFileId],
    targetLocales: [FRENCH],
  });
  expect(applied.status, JSON.stringify(applied.body)).toBeLessThan(300);
  const chains = await readTemplateChains(project.projectId);
  return chains.flat().find(({ sourceFileId }) => sourceFileId === file.storedFileId)!;
}
