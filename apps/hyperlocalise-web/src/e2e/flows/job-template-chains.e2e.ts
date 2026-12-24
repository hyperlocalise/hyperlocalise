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
 * Job templates other than MTPE: TEP, chains that a person starts, steps in any order and number,
 * and what each step does when the one before it is done, cancelled or failed.
 */
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { and, eq, inArray } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { createJobDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/create-job-dialog.messages";
import { createJobHumanStepsSectionMessages as previewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/create-job-human-steps-section.messages";
import { jobComesAfterFieldMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-comes-after-field.messages";
import { nativeJobDetailContentMessages as jobMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { jobTemplateDialogMessages as dialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/job-template-dialog.messages";
import { jobTemplatesPageContentMessages as pageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/job-templates-page-content.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import type { JobTemplateBody } from "@/lib/projects/job-templates/job-template-types";

import { waitForDone } from "../helpers/done-mark";
import { waitForDone } from "../helpers/done-mark";
import { e2eUrl } from "../constants";
import { getE2ePage, loginAsAdmin, openDialog, useE2eBrowser } from "../fixtures/browser";
import {
  approveTranslation,
  editorRow,
  openTaskContentEditor,
  readApprovals,
  readTranslations,
  saveDraft,
  seedSourceFile,
} from "../helpers/content-editor-fixture";
import { fillTitle, pickTranslator } from "../helpers/create-job-dialog";
import { handTaskTo } from "../helpers/editor-actions";
import { waitForFileJob } from "../helpers/file-job-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  jobButton,
  readJob,
  readStatuses,
  readTranslationJobs,
  uploadSources,
  type SourceFile,
} from "../helpers/job-page-fixture";
import {
  addTeammate,
  applyTemplate,
  assignStep,
  chooseOption,
  choosePreset,
  claimStep,
  clickStepButton,
  editStep,
  openCreateJobDialog,
  openJobTemplatesPage,
  openNewTemplate,
  readJobs,
  readTemplate,
  readTemplateChains,
  saveTemplateDialog,
  startWithAiCheckbox,
  submitCreateJob,
  switchTo,
  templateCard,
  templatePicker,
  stepKindField,
  templateStep,
  type TemplateTask,
  type Teammate,
} from "../helpers/job-template-fixture";
import {
  announceChanges,
  expectNotices,
  expectOwner,
  markDone,
  openTask,
  remind,
  requestAs,
  type PersonTask,
} from "../helpers/person-task-fixture";
import { BACKGROUND_WORK, createApiKey } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const PAGE_TIMEOUT_MS = 60_000;
const UI_TIMEOUT_MS = 30_000;
/** Time for a click to reach the database. */
const SAVED = { timeout: 15_000, interval: 250 };
/** Several people sign in in turn, and some tests wait for an import and an AI translation. */
const TEST_TIMEOUT_MS = 480_000;
const HOUR_MS = 60 * 60 * 1000;
const MAX_STEPS = 10;

const PAY_NOW = "Pay now";

/** A signed-in admin with a project. */
async function signIn(targetLocales?: string[]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Job template chains E2E", {
    targetLocales,
  });
  const add = (firstName: string, role: OrganizationMembershipRole) =>
    addTeammate(identity, project.organizationId, role, { firstName, lastName: "Chaintest" });
  return { page, project, admin: { identity, userId: project.userId }, add };
}

/**
 * Adds a file with one string to the project. With `text` it has a French translation, so its
 * French tasks can be marked done without translating it first.
 */
async function seedFile(project: NativeProjectFixture, name: string, text?: string) {
  const file = await seedSourceFile(project, `${name}.json`, [
    { key: `${name}.pay`, sourceText: PAY_NOW, text },
  ]);
  return { name: `${name}.json`, key: `${name}.pay`, id: file.storedFileId };
}

const direct = (person: Teammate) => ({
  mode: "direct" as const,
  workosUserId: person.identity.workosUserId,
});

type Admin = Pick<Teammate, "identity">;

/** Saves a template through the route the settings page uses. */
async function saveTemplate(admin: Admin, body: JobTemplateBody) {
  const saved = await requestAs(admin, "POST", "/job-templates", body);
  expect(saved.status, JSON.stringify(saved.body)).toBe(201);
  return (saved.body as { jobTemplate: { id: string } }).jobTemplate.id;
}

/** Marks a task done through the route its page uses. */
async function markDoneAs(person: Admin, task: PersonTask) {
  return requestAs(person, "POST", `/jobs/${task.id}/mark-done`);
}

async function finish(person: Admin, task: PersonTask) {
  const done = await markDoneAs(person, task);
  expect(done.status, JSON.stringify(done.body)).toBe(200);
}

/** The template's only chain in the project. */
async function readTemplateChain(projectId: string) {
  const chains = await readTemplateChains(projectId);
  expect(chains).toHaveLength(1);
  return chains[0]!;
}

const statusesOf = (tasks: readonly PersonTask[]) => readStatuses(tasks.map(({ id }) => id));

/** Makes a new template that a person starts: AI translation off, and Translate as step 1. */
async function openTranslateFirstTemplate(page: Page, organizationSlug: string, name: string) {
  const dialog = await openNewTemplate(page, organizationSlug, name);
  await startWithAiCheckbox(dialog).click();
  await editStep(page, dialog, 1, { kind: dialogMessages.stepKindTranslate });
  return dialog;
}

function dialogButton(dialog: Locator, message: Parameters<typeof uiText>[0]) {
  return dialog.getByRole("button", { name: uiText(message), exact: true });
}

async function openTemplateForEdit(page: Page, organizationSlug: string, name: string) {
  const templatesPage = await openJobTemplatesPage(page, organizationSlug);
  return openDialog(
    page,
    dialogButton(templateCard(templatesPage, name), pageMessages.edit),
    uiText(dialogMessages.editTitle),
  );
}

/** Writes the French translation of the task's only string in the task's editor. */
async function translateInTask(
  page: Page,
  project: NativeProjectFixture,
  task: PersonTask,
  key: string,
  text: string,
) {
  await openTaskContentEditor(page, project, task.id);
  await saveDraft(page, editorRow(page, PAY_NOW), text);
  await vi.waitFor(async () => {
    expect((await readTranslations(project.projectId))[key]?.text).toBe(text);
  }, SAVED);
}

async function markDoneOnPage(page: Page, project: NativeProjectFixture, task: PersonTask) {
  await openTask(page, project, task);
  await markDone(page);
  await vi.waitFor(async () => {
    expect((await readJob(task.id)).status).toBe("succeeded");
  }, SAVED);
}

/** Checks that a waiting task says so, and cannot be marked done by its owner in any way. */
async function expectCannotStart(
  page: Page,
  project: NativeProjectFixture,
  owner: Teammate,
  task: PersonTask,
) {
  await openTask(page, project, task);
  await page
    .getByText(uiText(jobComesAfterFieldMessages.waiting))
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  expect(await jobButton(page, jobMessages.markTaskDone).count()).toBe(0);
  expect(await markDoneAs(owner, task)).toMatchObject({
    status: 409,
    body: { error: "job_action_unavailable" },
  });
  expect((await readJob(task.id)).status).toBe("queued");
}

/** Expects a date this many hours after some moment between two times. */
function expectDueAfter(dueAt: Date | null, hours: number, applied: { from: number; to: number }) {
  expect(dueAt).not.toBeNull();
  const start = dueAt!.getTime() - hours * HOUR_MS;
  expect(start).toBeGreaterThanOrEqual(applied.from);
  expect(start).toBeLessThanOrEqual(applied.to);
}

describe("job templates of any shape", () => {
  useE2eBrowser();

  // @journey start.template > assign.person > edit.done > review.done
  it(
    "opens the edit and then the proofread of TEP after a person's translation",
    async () => {
      const { page, project, admin, add } = await signIn();
      const tess = await add("Tess", "translator");
      const eve = await add("Eve", "translator");
      const pia = await add("Pia", "reviewer");
      const file = await seedFile(project, "checkout");

      const dialog = await openNewTemplate(page, project.organizationSlug, "");
      await choosePreset(dialog, dialogMessages.presetTep);
      const name = uiText(dialogMessages.presetTepName);
      expect(
        await dialog
          .getByRole("textbox", { name: uiText(dialogMessages.nameLabel), exact: true })
          .inputValue(),
      ).toBe(name);
      expect(await startWithAiCheckbox(dialog).getAttribute("aria-checked")).toBe("false");
      await assignStep(page, dialog, 1, eve);
      await assignStep(page, dialog, 2, pia);
      await saveTemplateDialog(dialog);
      const template = await readTemplate(project.organizationId);
      expect(template).toMatchObject({ name, head: "none" });
      expect(template.steps.map(({ step }) => step)).toEqual(["post_edit", "proofread"]);

      // The job the template comes after is the translation, given to a person.
      const createDialog = await openCreateJobDialog(page, project, [file.name]);
      await fillTitle(createDialog, "Checkout copy");
      await pickTranslator(page, createDialog, tess);
      await chooseOption(page, templatePicker(createDialog), name);
      await submitCreateJob(createDialog);
      await createDialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });

      const [edit, proofread] = (await readTemplateChain(project.projectId)) as [
        TemplateTask,
        TemplateTask,
      ];
      const jobs = await readJobs(project.projectId);
      expect(jobs).toHaveLength(3);
      const translation = { id: edit.afterJobId!, title: "Checkout copy" };
      expect(jobs.find(({ id }) => id === translation.id)).toMatchObject({
        kind: "translation",
        status: "waiting_for_review",
        assigneeType: "user",
        ownerUserId: tess.userId,
        afterJobId: null,
      });
      expect(edit).toMatchObject({ step: "edit", status: "queued", ownerUserId: eve.userId });
      expect(proofread).toMatchObject({
        step: "proofread",
        status: "queued",
        ownerUserId: pia.userId,
        afterJobId: edit.id,
      });
      const chain = [translation, edit, proofread];
      await announceChanges(chain);
      expect(await statusesOf(chain)).toEqual(["waiting_for_review", "queued", "queued"]);

      await switchTo(page, eve);
      await expectCannotStart(page, project, eve, edit);
      await switchTo(page, tess);
      await translateInTask(page, project, translation, file.key, "Payez");
      await markDoneOnPage(page, project, translation);
      await announceChanges(chain);
      expect(await statusesOf(chain)).toEqual(["succeeded", "waiting_for_review", "queued"]);
      await expectNotices(project, edit, [["job_opened", eve.userId]], "job_opened");

      await switchTo(page, pia);
      await expectCannotStart(page, project, pia, proofread);
      await switchTo(page, eve);
      await translateInTask(page, project, edit, file.key, "Payer maintenant");
      await markDoneOnPage(page, project, edit);
      await announceChanges(chain);
      expect(await statusesOf(chain)).toEqual(["succeeded", "succeeded", "waiting_for_review"]);
      await expectNotices(project, proofread, [["job_opened", pia.userId]], "job_opened");
      // Whoever applied the template hears that a step is done.
      await expectNotices(project, edit, [["job_completed", admin.userId]], "job_completed");

      await switchTo(page, pia);
      await markDoneOnPage(page, project, proofread);
      expect(await statusesOf(chain)).toEqual(["succeeded", "succeeded", "succeeded"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.template > assign.person > edit.done > review.second
  it(
    "has a person translate from nothing, a second edit and a third proofread",
    async () => {
      const { page, project, admin, add } = await signIn();
      const tess = await add("Tess", "translator");
      const eve = await add("Eve", "translator");
      const pia = await add("Pia", "reviewer");
      const file = await seedFile(project, "checkout");

      const name = "By people only";
      const dialog = await openTranslateFirstTemplate(page, project.organizationSlug, name);
      await editStep(page, dialog, 1, { person: tess });
      await editStep(page, dialog, 2, { kind: dialogMessages.stepKindPostEdit, person: eve });
      await dialogButton(dialog, dialogMessages.addProofread).click();
      await editStep(page, dialog, 3, { person: pia });
      await saveTemplateDialog(dialog);

      await applyTemplate(page, project, { templateName: name, fileNames: [file.name] });
      const chain = await readTemplateChain(project.projectId);
      expect(
        chain.map(({ kind, step, status, ownerUserId }) => [kind, step, status, ownerUserId]),
      ).toEqual([
        ["translation", "translate", "waiting_for_review", tess.userId],
        ["proofread", "edit", "queued", eve.userId],
        ["proofread", "proofread", "queued", pia.userId],
      ]);
      expect(chain.map(({ createdByUserId }) => createdByUserId)).toEqual(
        chain.map(() => admin.userId),
      );
      // Nothing else was made: no AI job, and nothing is translated.
      expect(await readJobs(project.projectId)).toHaveLength(3);
      expect(await readTranslations(project.projectId)).toEqual({});
      const [translate, edit, proofread] = chain as [TemplateTask, TemplateTask, TemplateTask];
      await announceChanges(chain);

      // The first person cannot hand over an empty string.
      expect(await markDoneAs(tess, translate)).toMatchObject({
        status: 409,
        body: { error: "untranslated_strings", details: { count: 1 } },
      });
      await switchTo(page, tess);
      await translateInTask(page, project, translate, file.key, "Payez");
      await markDoneOnPage(page, project, translate);
      await announceChanges(chain);
      expect(await statusesOf(chain)).toEqual(["succeeded", "waiting_for_review", "queued"]);

      await switchTo(page, eve);
      await translateInTask(page, project, edit, file.key, "Payer maintenant");
      await markDoneOnPage(page, project, edit);
      await announceChanges(chain);
      expect(await statusesOf(chain)).toEqual(["succeeded", "succeeded", "waiting_for_review"]);

      await switchTo(page, pia);
      await openTaskContentEditor(page, project, proofread.id);
      await approveTranslation(editorRow(page, PAY_NOW));
      await vi.waitFor(async () => {
        expect((await readApprovals(project.projectId))[file.key]).toMatchObject({
          text: "Payer maintenant",
          status: "approved",
          reviewedByUserId: pia.userId,
        });
      }, SAVED);
      await markDoneOnPage(page, project, proofread);
      expect(await statusesOf(chain)).toEqual(["succeeded", "succeeded", "succeeded"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.template > ai.done > review.second
  it(
    "has two people proofread one after the other after the AI translation",
    async () => {
      const { page, project, add } = await signIn();
      const ana = await add("Ana", "reviewer");
      const ben = await add("Ben", "reviewer");
      const file: SourceFile = {
        name: "checkout.json",
        content: `{ "pay": "${PAY_NOW}" }\n`,
        keys: ["pay"],
      };
      await uploadSources(page, project, [file]);

      const name = "Two reviews";
      const dialog = await openNewTemplate(page, project.organizationSlug, name);
      await choosePreset(dialog, dialogMessages.presetBlank);
      await dialog
        .getByRole("textbox", { name: uiText(dialogMessages.nameLabel), exact: true })
        .fill(name);
      await editStep(page, dialog, 1, { kind: dialogMessages.stepKindProofread, person: ana });
      await dialogButton(dialog, dialogMessages.addProofread).click();
      await editStep(page, dialog, 2, { person: ben });
      await saveTemplateDialog(dialog);

      const createDialog = await openCreateJobDialog(page, project, [file.name]);
      await fillTitle(createDialog, "Checkout copy");
      await chooseOption(page, templatePicker(createDialog), name);
      await submitCreateJob(createDialog);
      await createDialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
      const [first, second] = (await readTemplateChain(project.projectId)) as [
        TemplateTask,
        TemplateTask,
      ];
      expect([first, second].map(({ step, ownerUserId }) => [step, ownerUserId])).toEqual([
        ["proofread", ana.userId],
        ["proofread", ben.userId],
      ]);
      const chain = [{ id: first.afterJobId!, title: "Checkout copy" }, first, second];
      await vi.waitFor(async () => {
        expect(await statusesOf(chain)).toEqual(["succeeded", "queued", "queued"]);
      }, BACKGROUND_WORK);
      await announceChanges(chain);
      expect(await statusesOf(chain)).toEqual(["succeeded", "waiting_for_review", "queued"]);

      // The first review corrects the text. The string is not approved until the second one.
      await switchTo(page, ana);
      await translateInTask(page, project, first, "pay", "Payer maintenant");
      await markDoneOnPage(page, project, first);
      expect((await readApprovals(project.projectId)).pay).toMatchObject({
        reviewedByUserId: null,
      });
      await announceChanges(chain);
      expect(await statusesOf(chain)).toEqual(["succeeded", "succeeded", "waiting_for_review"]);

      await switchTo(page, ben);
      await openTaskContentEditor(page, project, second.id);
      await approveTranslation(editorRow(page, PAY_NOW));
      await vi.waitFor(async () => {
        expect((await readApprovals(project.projectId)).pay).toMatchObject({
          text: "Payer maintenant",
          status: "approved",
          reviewedByUserId: ben.userId,
        });
      }, SAVED);
      await markDoneOnPage(page, project, second);
      expect(await statusesOf(chain)).toEqual(["succeeded", "succeeded", "succeeded"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.template > assign.nobody > manage.reassign
  it(
    "counts due dates from when it is applied, and leaves a step for a manager to hand out",
    async () => {
      const { page, project, admin, add } = await signIn();
      const tess = await add("Tess", "translator");
      const eve = await add("Eve", "translator");
      const file = await seedFile(project, "checkout", "Payer");

      const name = "Due dates";
      const dialog = await openTranslateFirstTemplate(page, project.organizationSlug, name);
      await editStep(page, dialog, 1, { person: tess, dueInHours: 48 });
      await editStep(page, dialog, 2, {
        kind: dialogMessages.stepKindPostEdit,
        person: null,
        dueInHours: 120,
      });
      await saveTemplateDialog(dialog);

      const from = Date.now();
      await applyTemplate(page, project, { templateName: name, fileNames: [file.name] });
      const applied = { from, to: Date.now() };
      const chain = await readTemplateChain(project.projectId);
      const [translate, edit] = chain as [TemplateTask, TemplateTask];
      // Both from the same moment, although the second step is still waiting.
      expectDueAfter(translate.dueAt, 48, applied);
      expectDueAfter(edit.dueAt, 120, applied);
      expect(edit.dueAt!.getTime() - translate.dueAt!.getTime()).toBe(72 * HOUR_MS);
      expect(edit).toMatchObject({ status: "queued", ownerUserId: null });

      await announceChanges(chain);
      await finish(tess, translate);
      await announceChanges(chain);
      // It opens with nobody on it, and its due date does not move.
      expect(await readJob(edit.id)).toMatchObject({
        status: "waiting_for_review",
        ownerUserId: null,
        dueAt: edit.dueAt,
      });
      await expectNotices(project, edit, []);

      await handTaskTo(page, { ...project, taskId: edit.id }, eve.identity.email);
      await expectOwner(edit, eve);
      await announceChanges(chain);
      await expectNotices(project, edit, [["job_assigned", eve.userId]]);
      await finish(eve, edit);
      await announceChanges(chain);
      await expectNotices(project, edit, [["job_completed", admin.userId]], "job_completed");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.template > assign.claim.late
  it(
    "tells whoever applied it and the managers once when nobody claims an open step in time",
    async () => {
      const { page, project, admin, add } = await signIn();
      const tess = await add("Tess", "translator");
      const ana = await add("Ana", "reviewer");
      const ben = await add("Ben", "reviewer");
      const mia = await add("Mia", "localization_manager");
      const files = [
        await seedFile(project, "late", "Payer"),
        await seedFile(project, "claimed", "Payer"),
      ];

      const name = "Claimed review";
      const dialog = await openTranslateFirstTemplate(page, project.organizationSlug, name);
      await editStep(page, dialog, 1, { person: tess });
      await claimStep(page, dialog, 2, { people: [ana, ben], withinHours: 1 });
      await saveTemplateDialog(dialog);
      await applyTemplate(page, project, {
        templateName: name,
        fileNames: files.map((file) => file.name),
      });
      const chains = await readTemplateChains(project.projectId);
      expect(chains).toHaveLength(2);
      const [late, claimed] = files.map(
        (file) => chains.find(([task]) => task!.sourceFileId === file.id)![1]!,
      ) as [TemplateTask, TemplateTask];
      for (const task of [late, claimed]) {
        expect(task).toMatchObject({ status: "queued", ownerUserId: null, claimWithinHours: 1 });
      }

      // Made two hours ago, but not open yet: the hour has not started.
      const ids = [late.id, claimed.id];
      const twoHoursAgo = new Date(Date.now() - 2 * HOUR_MS);
      await updateJobs(db, {
        set: { createdAt: twoHoursAgo },
        where: inArray(schema.jobs.id, ids),
      });
      await db
        .update(schema.jobChangeEvents)
        .set({ occurredAt: twoHoursAgo })
        .where(inArray(schema.jobChangeEvents.jobId, ids));
      await announceChanges(chains.flat());
      await remind();
      for (const [translate] of chains) await finish(tess, translate!);
      await announceChanges(chains.flat());
      expect(await statusesOf([late, claimed])).toEqual([
        "waiting_for_review",
        "waiting_for_review",
      ]);
      const available = [ana, ben].map(({ userId }) => ["job_available", userId] as const);
      await remind();
      await expectNotices(project, late, available);

      expect((await requestAs(ana, "POST", `/jobs/${claimed.id}/claim`)).status).toBe(200);
      await expectOwner(claimed, ana);
      // Two hours later: as if both had opened then.
      await db
        .update(schema.jobChangeEvents)
        .set({ occurredAt: twoHoursAgo })
        .where(
          and(
            inArray(schema.jobChangeEvents.jobId, ids),
            eq(schema.jobChangeEvents.type, "job.status_changed"),
          ),
        );
      const unclaimed = [admin, mia].map(({ userId }) => ["job_unclaimed", userId] as const);
      // The second run says nothing new.
      for (let run = 0; run < 2; run += 1) {
        await remind();
        await expectNotices(project, late, [...available, ...unclaimed]);
      }
      await expectNotices(project, claimed, [], "job_unclaimed");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.template > edit.done
  it(
    "follows the new order after steps are moved and one is removed",
    async () => {
      const { page, project, add } = await signIn();
      const tess = await add("Tess", "translator");
      const eve = await add("Eve", "reviewer");
      const lou = await add("Lou", "reviewer");
      const pia = await add("Pia", "reviewer");
      const file = await seedFile(project, "checkout", "Payer");

      const name = "Reordered";
      let dialog = await openNewTemplate(page, project.organizationSlug, name);
      await choosePreset(dialog, dialogMessages.presetBlank);
      await dialog
        .getByRole("textbox", { name: uiText(dialogMessages.nameLabel), exact: true })
        .fill(name);
      await editStep(page, dialog, 1, { title: "Light edit", person: eve });
      await dialogButton(dialog, dialogMessages.addProofread).click();
      await editStep(page, dialog, 2, { title: "Legal check", person: lou });
      await dialogButton(dialog, dialogMessages.addProofread).click();
      await editStep(page, dialog, 3, { title: "Final read", person: pia });
      await saveTemplateDialog(dialog);
      const titles = async () =>
        (await readTemplate(project.organizationId)).steps.map(({ title }) => title);
      expect(await titles()).toEqual(["Light edit", "Legal check", "Final read"]);

      dialog = await openTemplateForEdit(page, project.organizationSlug, name);
      // Light, Final, Legal; then Final, Light, Legal; then without Legal.
      await clickStepButton(dialog, "moveUp", 3);
      await clickStepButton(dialog, "moveDown", 1);
      await clickStepButton(dialog, "removeStep", 3);
      await saveTemplateDialog(dialog);
      expect(await titles()).toEqual(["Final read", "Light edit"]);
      expect((await readTemplate(project.organizationId)).revision).toBe(2);

      const createDialog = await openCreateJobDialog(page, project, [file.name]);
      await fillTitle(createDialog, "Checkout copy");
      await pickTranslator(page, createDialog, tess);
      await chooseOption(page, templatePicker(createDialog), name);
      await submitCreateJob(createDialog);
      await createDialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
      const steps = await readTemplateChain(project.projectId);
      expect(steps.map(({ step, ownerUserId }) => [step, ownerUserId])).toEqual([
        ["proofread", pia.userId],
        ["edit", eve.userId],
      ]);
      expect(steps[0]!.title).toContain("Final read");
      expect(steps[1]!.title).toContain("Light edit");

      const chain = [{ id: steps[0]!.afterJobId!, title: "Checkout copy" }, ...steps];
      await finish(tess, chain[0]!);
      await announceChanges(chain);
      expect(await statusesOf(steps)).toEqual(["waiting_for_review", "queued"]);
      await finish(pia, steps[0]!);
      await announceChanges(chain);
      expect(await statusesOf(steps)).toEqual(["succeeded", "waiting_for_review"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.edit.templates
  it(
    "can be applied again after it is restored, and keeps its name while archived",
    async () => {
      const { page, project, admin, add } = await signIn();
      const tess = await add("Tess", "translator");
      const file = await seedFile(project, "checkout");
      const name = "Seasonal";
      await saveTemplate(admin, {
        name,
        description: "",
        head: "none",
        steps: [{ id: "tr", step: "translate", assignment: direct(tess) }],
      });
      const saved = await readTemplate(project.organizationId);

      let templatesPage = await openJobTemplatesPage(page, project.organizationSlug);
      await dialogButton(templateCard(templatesPage, name), pageMessages.archive).click();
      await waitForDone(page, doneMarkMessages.archived);
      // It stays in its place, with a way back.
      await dialogButton(templateCard(templatesPage, name), doneMarkMessages.undo).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });

      // Its name is still taken, and the refused dialog keeps what was filled in.
      const dialog = await openNewTemplate(page, project.organizationSlug, name);
      await editStep(page, dialog, 1, { title: "Kept" });
      await dialogButton(dialog, dialogMessages.save).click();
      await dialog
        .getByText(uiText(dialogMessages.nameTaken), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await dialog.isVisible()).toBe(true);
      expect(
        await templateStep(dialog, 1)
          .getByRole("textbox", { name: uiText(dialogMessages.stepTitleLabel), exact: true })
          .inputValue(),
      ).toBe("Kept");
      expect((await readTemplate(project.organizationId)).id).toBe(saved.id);

      templatesPage = await openJobTemplatesPage(page, project.organizationSlug);
      await templatesPage
        .getByRole("switch", { name: uiText(pageMessages.showArchived), exact: true })
        .click();
      const card = templateCard(templatesPage, name);
      await card
        .getByText(uiText(pageMessages.archivedBadge), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await dialogButton(card, pageMessages.edit).count()).toBe(0);
      await dialogButton(card, pageMessages.restore).click();
      await waitForDone(page, doneMarkMessages.restored);
      expect(await readTemplate(project.organizationId)).toMatchObject({
        id: saved.id,
        archivedAt: null,
        steps: saved.steps,
      });

      await applyTemplate(page, project, { templateName: name, fileNames: [file.name] });
      const [task] = await readTemplateChain(project.projectId);
      expect(task).toMatchObject({ step: "translate", ownerUserId: tess.userId });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.edit.templates.limits
  it(
    "takes ten steps at most, and Translate only as the first",
    async () => {
      const { page, project, admin } = await signIn();
      const name = "Long chain";
      const dialog = await openTranslateFirstTemplate(page, project.organizationSlug, name);
      // Translate is not offered for a later step.
      await stepKindField(templateStep(dialog, 2)).click();
      await page
        .getByRole("option", { name: uiText(dialogMessages.stepKindPostEdit), exact: true })
        .waitFor({ state: "visible" });
      expect(
        await page
          .getByRole("option", { name: uiText(dialogMessages.stepKindTranslate), exact: true })
          .count(),
      ).toBe(0);
      await page.keyboard.press("Escape");

      // Moving the first step down puts it after another all the same, which is refused.
      await clickStepButton(dialog, "moveDown", 1);
      await dialogButton(dialog, dialogMessages.save).click();
      await dialog
        .getByRole("alert")
        .filter({ hasText: uiText(dialogMessages.stepsTranslateOrder) })
        .waitFor({ state: "visible" });
      expect(
        await db
          .select({ id: schema.jobTemplates.id })
          .from(schema.jobTemplates)
          .where(eq(schema.jobTemplates.organizationId, project.organizationId)),
      ).toEqual([]);
      await clickStepButton(dialog, "moveUp", 2);

      const addEdit = dialogButton(dialog, dialogMessages.addPostEdit);
      const addProofread = dialogButton(dialog, dialogMessages.addProofread);
      for (let count = 2; count < MAX_STEPS; count += 1) {
        await addProofread.click();
        await templateStep(dialog, count + 1).waitFor({ state: "visible" });
      }
      expect(await addProofread.isDisabled()).toBe(true);
      expect(await addEdit.isDisabled()).toBe(true);
      await saveTemplateDialog(dialog);
      const template = await readTemplate(project.organizationId);
      expect(template.steps).toHaveLength(MAX_STEPS);
      expect(new Set(template.steps.map(({ id }) => id)).size).toBe(MAX_STEPS);

      // The server keeps both rules for other clients.
      const body = { name: "Other", description: "", head: "none", steps: template.steps };
      const [first, ...rest] = template.steps;
      for (const [steps, error] of [
        [
          [
            ...template.steps,
            { id: "extra", step: "proofread", assignment: { mode: "unassigned" } },
          ],
          "invalid_job_template_payload",
        ],
        [[...rest, first], "invalid_job_template_step_order"],
      ] as const) {
        expect(await requestAs(admin, "POST", "/job-templates", { ...body, steps })).toMatchObject({
          status: 400,
          body: { error },
        });
      }
      expect(await readTemplate(project.organizationId)).toEqual(template);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.template.api
  it(
    "is applied through the public API, where a dry run makes nothing",
    async () => {
      const { page, project, admin, add } = await signIn(["fr-FR", "de-DE"]);
      const eve = await add("Eve", "translator");
      const pia = await add("Pia", "reviewer");
      const file = await seedFile(project, "checkout");
      const templateId = await saveTemplate(admin, {
        name: "TEP by API",
        description: "",
        head: "none",
        steps: [
          { id: "pe", step: "post_edit", assignment: direct(eve) },
          { id: "pr", step: "proofread", assignment: { mode: "at_apply" } },
        ],
      });
      const { secret } = await createApiKey(page, admin.identity, ["jobs:read", "jobs:write"]);
      const call = async (path: string, body?: unknown, idempotencyKey?: string) => {
        const response = await fetch(e2eUrl(`/api/v1/job-templates${path}`), {
          method: body ? "POST" : "GET",
          headers: {
            "x-api-key": secret,
            ...(body ? { "content-type": "application/json" } : {}),
            ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
        });
        return {
          status: response.status,
          replayed: response.headers.get("idempotent-replayed"),
          body: (await response.json()) as Record<string, unknown>,
        };
      };
      expect(await call("")).toMatchObject({
        status: 200,
        body: { jobTemplates: [{ id: templateId, name: "TEP by API" }] },
      });

      const request = { projectId: project.projectId, sourceFileIds: [file.id] };
      // Nobody has said who does the second step.
      expect(await call(`/${templateId}/apply`, request)).toMatchObject({
        status: 400,
        body: { error: "job_template_assignment_required" },
      });
      const complete = { ...request, steps: { pr: { assignment: direct(pia) } } };
      type Application = {
        jobCount: number;
        chains: {
          targetLocale: string;
          jobs: { id: string; stepId: string; status: string; after: string | null }[];
        }[];
      };
      const shape = (answer: { body: Record<string, unknown> }) => {
        const { jobCount, chains } = answer.body.application as Application;
        return {
          jobCount,
          chains: chains.map((chain) => [
            chain.targetLocale,
            ...chain.jobs.map(({ stepId, status }) => `${stepId} ${status}`),
          ]),
        };
      };

      const dryRun = await call(`/${templateId}/apply?dryRun=true`, complete);
      expect(dryRun.status).toBe(200);
      expect(shape(dryRun)).toEqual({
        jobCount: 4,
        chains: [
          ["fr-FR", "pe planned", "pr planned"],
          ["de-DE", "pe planned", "pr planned"],
        ],
      });
      expect(await readJobs(project.projectId)).toEqual([]);

      const applied = await call(`/${templateId}/apply`, complete, "spring-launch");
      expect(applied).toMatchObject({ status: 201, replayed: null });
      expect(shape(applied)).toEqual({
        jobCount: 4,
        chains: [
          ["fr-FR", "pe waiting_for_review", "pr queued"],
          ["de-DE", "pe waiting_for_review", "pr queued"],
        ],
      });
      const stored = await readTemplateChains(project.projectId);
      const answered = (applied.body.application as Application).chains;
      expect(stored).toHaveLength(2);
      for (const { targetLocale, jobs } of answered) {
        const chain = stored.find((tasks) => tasks[0]!.targetLocales[0] === targetLocale)!;
        expect(chain.map(({ id, afterJobId }) => [id, afterJobId])).toEqual(
          jobs.map(({ id, after }) => [id, after]),
        );
        expect(chain.map(({ ownerUserId }) => ownerUserId)).toEqual([eve.userId, pia.userId]);
      }

      // Sending it again, as after a lost answer, gives the same chains and makes no more.
      const again = await call(`/${templateId}/apply`, complete, "spring-launch");
      expect(again).toMatchObject({ status: 200, replayed: "true" });
      expect(again.body).toEqual(applied.body);
      expect(await readJobs(project.projectId)).toHaveLength(4);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.edit.templates.clash
  it(
    "loads the latest version when someone else saved first, and overwrites nothing",
    async () => {
      const { page, project, admin, add } = await signIn();
      const mia = await add("Mia", "localization_manager");
      const name = "Shared";
      const templateId = await saveTemplate(admin, {
        name,
        description: "",
        head: "none",
        steps: [{ id: "pr", step: "proofread", assignment: { mode: "unassigned" } }],
      });
      const { steps } = await readTemplate(project.organizationId);

      const dialog = await openTemplateForEdit(page, project.organizationSlug, name);
      const title = templateStep(dialog, 1).getByRole("textbox", {
        name: uiText(dialogMessages.stepTitleLabel),
        exact: true,
      });
      await title.fill("Stale title");
      const theirs = await requestAs(mia, "PATCH", `/job-templates/${templateId}`, {
        name,
        description: "",
        head: "none",
        steps: [
          { ...steps[0], title: "Brand check" },
          { id: "pr_2", step: "proofread", assignment: { mode: "unassigned" } },
        ],
        expectedRevision: 1,
      });
      expect(theirs.status, JSON.stringify(theirs.body)).toBe(200);
      const latest = await readTemplate(project.organizationId);

      await dialogButton(dialog, dialogMessages.save).click();
      await dialog
        .getByText(uiText(dialogMessages.conflict), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await expect.poll(() => title.inputValue(), SAVED).toBe("Brand check");
      await templateStep(dialog, 2).waitFor({ state: "visible" });
      expect(await readTemplate(project.organizationId)).toEqual(latest);

      // The next save starts from their version, so it keeps their change.
      await editStep(page, dialog, 2, { title: "Final read" });
      await saveTemplateDialog(dialog);
      const merged = await readTemplate(project.organizationId);
      expect(merged.revision).toBe(3);
      expect(merged.steps.map((step) => step.title)).toEqual(["Brand check", "Final read"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.template > edit.done
  it(
    "makes a separate chain for each file and language",
    async () => {
      const locales = ["fr-FR", "de-DE", "ja-JP"];
      const { page, project, admin, add } = await signIn(locales);
      const tess = await add("Tess", "translator");
      const pia = await add("Pia", "reviewer");
      const files = [
        await seedFile(project, "checkout", "Payer"),
        await seedFile(project, "shipping", "Payer"),
      ];
      const name = "Per language";
      await saveTemplate(admin, {
        name,
        description: "",
        head: "none",
        steps: [
          { id: "tr", step: "translate", assignment: direct(tess) },
          { id: "pr", step: "proofread", assignment: direct(pia) },
        ],
      });

      const dialog = await openCreateJobDialog(
        page,
        project,
        files.map((file) => file.name),
      );
      await chooseOption(page, templatePicker(dialog), name);
      await dialog
        .getByRole("status", { name: uiText(previewMessages.previewLabel), exact: true })
        .getByText(
          uiText(previewMessages.previewSummary, {
            files: uiText(previewMessages.previewFiles, { count: 2 }),
            locales: uiText(previewMessages.previewLocales, { count: 3 }),
            chains: uiText(previewMessages.previewChains, { count: 6 }),
            jobs: uiText(previewMessages.previewJobs, { count: 12 }),
          }),
        )
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await submitCreateJob(dialog);
      await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
      await waitForDone(page, createJobDialogMessages.createSuccessMany, { count: 12 });

      const chains = await readTemplateChains(project.projectId);
      const covers = ([task]: readonly TemplateTask[]) =>
        `${task!.sourceFileId} ${task!.targetLocales.join()}`;
      expect(chains.map(covers).sort()).toEqual(
        files.flatMap((file) => locales.map((locale) => `${file.id} ${locale}`)).sort(),
      );
      for (const chain of chains) {
        expect(chain.map(({ status }) => status)).toEqual(["waiting_for_review", "queued"]);
        expect(covers(chain.slice(1))).toBe(covers(chain));
      }

      // One chain's translation is done. The same file in German, and French in the other file, wait.
      const tasks = chains.flat();
      await announceChanges(tasks);
      const finished = chains.find((chain) => covers(chain) === `${files[0]!.id} fr-FR`)!;
      await finish(tess, finished[0]!);
      await announceChanges(tasks);
      for (const chain of await readTemplateChains(project.projectId)) {
        expect(chain.map(({ status }) => status)).toEqual(
          chain[0]!.id === finished[0]!.id
            ? ["succeeded", "waiting_for_review"]
            : ["waiting_for_review", "queued"],
        );
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.template > manage.cancel.delete > review.done
  // @journey start.template > manage.cancel.later
  it(
    "keeps the next step waiting when a step is cancelled, until the cancelled one is deleted",
    async () => {
      const { project, admin, add } = await signIn();
      const tess = await add("Tess", "translator");
      const eve = await add("Eve", "translator");
      const pia = await add("Pia", "reviewer");
      const files = [
        await seedFile(project, "checkout", "Payer"),
        await seedFile(project, "shipping", "Payer"),
      ];
      const templateId = await saveTemplate(admin, {
        name: "Cancelled",
        description: "",
        head: "none",
        steps: [
          { id: "tr", step: "translate", assignment: direct(tess) },
          { id: "pe", step: "post_edit", assignment: direct(eve) },
          { id: "pr", step: "proofread", assignment: direct(pia) },
        ],
      });
      const applied = await requestAs(admin, "POST", `/job-templates/${templateId}/apply`, {
        projectId: project.projectId,
        sourceFileIds: files.map((file) => file.id),
      });
      expect(applied.status, JSON.stringify(applied.body)).toBeLessThan(300);
      const chains = await readTemplateChains(project.projectId);
      const [chain, other] = files.map((file) =>
        chains.find(([task]) => task!.sourceFileId === file.id)!,
      ) as [TemplateTask[], TemplateTask[]];
      const [translate, edit, proofread] = chain as [TemplateTask, TemplateTask, TemplateTask];
      await finish(tess, translate);
      await announceChanges(chains.flat());
      expect(await statusesOf(chain)).toEqual(["succeeded", "waiting_for_review", "queued"]);

      expect((await requestAs(admin, "POST", `/jobs/${edit.id}/cancel`)).status).toBe(200);
      await announceChanges(chains.flat());
      expect(await statusesOf(chain)).toEqual(["succeeded", "cancelled", "queued"]);
      await expectNotices(project, proofread, [], "job_opened");
      expect(await markDoneAs(pia, proofread)).toMatchObject({ status: 409 });

      const deleted = await requestAs(admin, "POST", "/jobs/bulk", {
        action: "delete",
        jobIds: [edit.id],
      });
      expect(deleted).toMatchObject({
        status: 200,
        body: { jobs: [{ id: edit.id, outcome: "deleted" }] },
      });
      await announceChanges([translate, proofread]);
      expect(await statusesOf([translate, proofread])).toEqual(["succeeded", "waiting_for_review"]);
      await finish(pia, proofread);

      // The other file's chain went on as it was. Cancelling with its later steps ends all of it.
      expect(await statusesOf(other)).toEqual(["waiting_for_review", "queued", "queued"]);
      const cancelled = await requestAs(admin, "POST", `/jobs/${other[0]!.id}/cancel?cascade=true`);
      expect(cancelled.status).toBe(200);
      expect(await statusesOf(other)).toEqual(["cancelled", "cancelled", "cancelled"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.template > ai.failed.delete
  it(
    "keeps the first step waiting when the AI translation before it fails",
    async () => {
      const { page, project, admin, add } = await signIn();
      const eve = await add("Eve", "translator");
      // The AI mock refuses any text with MOCK_AI_FAIL in it.
      const file: SourceFile = {
        name: "refused.json",
        content: `{ "broken": "MOCK_AI_FAIL" }\n`,
        keys: ["broken"],
      };
      await uploadSources(page, project, [file]);
      const name = "After AI";
      await saveTemplate(admin, {
        name,
        description: "",
        head: "ai_translate",
        steps: [{ id: "pe", step: "post_edit", assignment: direct(eve) }],
      });
      await applyTemplate(page, project, { templateName: name, fileNames: [file.name] });
      const [edit] = (await readTemplateChain(project.projectId)) as [TemplateTask];
      const aiJob = { id: edit.afterJobId!, title: "" };

      // It fails, and so does the one follow-up the workflow starts by itself.
      await vi.waitFor(async () => {
        const jobs = await readTranslationJobs(project.projectId);
        expect(jobs.length).toBeGreaterThan(1);
        expect(jobs.map(({ status }) => status)).toEqual(jobs.map(() => "failed"));
      }, BACKGROUND_WORK);
      await announceChanges([aiJob, edit]);
      expect(await statusesOf([aiJob, edit])).toEqual(["failed", "queued"]);
      await expectNotices(project, edit, [], "job_opened");

      // A manager can let people go on without it.
      const deleted = await requestAs(admin, "POST", "/jobs/bulk", {
        action: "delete",
        jobIds: [aiJob.id],
      });
      expect(deleted.status).toBe(200);
      expect((await readJob(edit.id)).status).toBe("waiting_for_review");
      await announceChanges([edit]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.template > ai.failed.auto
  it(
    "opens the first step when the failed AI translation's automatic follow-up succeeds",
    async () => {
      const { page, project, admin, add } = await signIn();
      const eve = await add("Eve", "translator");
      const pia = await add("Pia", "reviewer");
      const file: SourceFile = {
        name: "retried.json",
        content: `{ "broken": "MOCK_AI_FAIL" }\n`,
        keys: ["broken"],
      };
      await uploadSources(page, project, [file]);
      const name = "After AI retry";
      await saveTemplate(admin, {
        name,
        description: "",
        head: "ai_translate",
        steps: [
          { id: "pe", step: "post_edit", assignment: direct(eve) },
          { id: "pr", step: "proofread", assignment: direct(pia) },
        ],
      });
      await applyTemplate(page, project, { templateName: name, fileNames: [file.name] });
      const chain = (await readTemplateChain(project.projectId)) as [TemplateTask, TemplateTask];
      const [edit, proofread] = chain;

      const failed = await waitForFileJob(edit.afterJobId!, BACKGROUND_WORK);
      expect(failed.status).toBe("failed");
      const followUpId = failed.outcome.followUpJobId!;
      expect(followUpId).toBeTruthy();
      expect((await waitForFileJob(followUpId, BACKGROUND_WORK)).status).toBe("failed");
      await announceChanges(chain);
      expect(await statusesOf(chain)).toEqual(["queued", "queued"]);

      // The AI mock refuses a text for good, so the follow-up fails too. Mark it as finished, as
      // when the AI provider is back by the time it runs.
      await updateJobs(db, {
        set: { status: "succeeded", lastError: null, outcomePayload: { outputFiles: [] } },
        where: eq(schema.jobs.id, followUpId),
      });
      await announceChanges(chain);
      // Only the first step opens, and its owner is told. The failed job stays as it was.
      expect(await statusesOf(chain)).toEqual(["waiting_for_review", "queued"]);
      expect((await readJob(edit.afterJobId!)).status).toBe("failed");
      await expectNotices(project, edit, [["job_opened", eve.userId]], "job_opened");
      await expectNotices(project, proofread, [], "job_opened");
    },
    TEST_TIMEOUT_MS,
  );
});
