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
import { randomUUID } from "node:crypto";

import { and, eq, inArray } from "drizzle-orm";
import type { APIResponse, Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { nativeJobDetailContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { jobStatusDialogsMessages } from "@/packages/jobs/completing-jobs/job-status-dialogs.messages";
import { contentEditorTargetEditorMessages } from "../../packages/content-editor/writing-translations/translation-field.messages";
import { contentEditorOutsideTaskMessages } from "../../packages/strings/describing-strings/outside-task-badge.messages";
import { contentEditorWorkspaceViewMessages } from "@/components/content-editor/workspace/content-editor-workspace.messages";
import { db, schema } from "@/lib/database/client";
import { insertJobs, updateJobs } from "@/lib/job-change-events/job-writes";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsIdentity,
  loginWithRole,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openRow,
  openTaskContentEditor,
  provisionEditorFixture,
  readTranslations,
  SAVED,
  saveDraft,
  seedStringsTask,
  skipEditorIntroduction,
  typeTranslation,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { runCron } from "../helpers/cron";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { resolveIdentityOrganizationAndUser } from "../helpers/issue-sheet-fixture";
import { uiText } from "../helpers/ui-text";

const TIMEOUT = 300_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const OUT_OF_TASK = "outside_assigned_task";

// Ten strings of one file. The task holds the first three, in French only.
const STRINGS: SeededString[] = [
  "Basket",
  "Delivery",
  "Payment",
  "Receipt",
  "Coupon",
  "Wishlist",
  "Returns",
  "Invoice",
  "Address",
  "Support",
].map((sourceText, index) => ({
  key: `checkout.${index + 1}`,
  sourceText,
  text: `${sourceText} (fr)`,
}));
const TASK_STRINGS = STRINGS.slice(0, 3);
const TRANSLATIONS = ["Panier", "Livraison", "Paiement"];

type Person = { identity: EmulatorIdentity; userId: string };

async function member(owner: EmulatorIdentity, role: "translator" | "reviewer"): Promise<Person> {
  const identity = await provisionWorkspaceMember(owner, role);
  const { organization, user } = await resolveIdentityOrganizationAndUser(identity);
  // On the project's team: an in-house translator, who could otherwise edit the whole project.
  await ensureDefaultWorkspaceTeamMembership({ organizationId: organization.id, userId: user.id });
  return { identity, userId: user.id };
}

/**
 * A manager's project with ten strings in French and German, and a translator's open task on three
 * of them in French. Those three have no French translation yet. A proofread step for a reviewer
 * waits on the task.
 */
async function provisionTask() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const manager = await loginWithRole(page, "localization_manager");
  const { project, file } = await provisionEditorFixture(manager, STRINGS);
  await db
    .update(schema.projects)
    .set({ targetLocales: [FRENCH, GERMAN] })
    .where(eq(schema.projects.id, project.projectId));
  const taskKeyIds = TASK_STRINGS.map((string) => file.keyIds[string.key]!);
  await db
    .delete(schema.projectTranslations)
    .where(
      and(
        eq(schema.projectTranslations.projectId, project.projectId),
        inArray(schema.projectTranslations.translationKeyId, taskKeyIds),
      ),
    );
  const translator = await member(manager, "translator");
  const reviewer = await member(manager, "reviewer");
  const title = `Checkout copy ${randomUUID().slice(0, 6)}`;
  const taskId = await seedStringsTask(project, {
    ownerUserId: translator.userId,
    keyIds: taskKeyIds,
    title,
    targetLocales: [FRENCH],
  });
  const nextId = `job_${randomUUID()}`;
  await insertJobs(db, {
    values: {
      id: nextId,
      organizationId: project.organizationId,
      projectId: project.projectId,
      ownerUserId: reviewer.userId,
      assigneeType: "user",
      kind: "proofread",
      status: "queued",
      afterJobId: taskId,
      inputPayload: {
        sourceLocale: "en-US",
        targetLocales: [FRENCH],
        metadata: { title: `Proofread: ${title}`, workflowTaskStep: "proofread" },
      },
    },
  });
  await db.insert(schema.translationJobDetails).values({ jobId: nextId, type: "keys" });
  return { page, manager, project, file, translator, reviewer, title, taskId, nextId };
}

type TaskWorld = Awaited<ReturnType<typeof provisionTask>>;

async function signInAs(page: Page, identity: EmulatorIdentity) {
  await page.context().clearCookies();
  await loginAsIdentity(page, identity);
}

/**
 * Runs `open` and keeps the go-svc address and bearer token the editor read its queue with, for
 * direct calls as the signed-in person.
 */
async function captureEditorAuth(page: Page, open: () => Promise<unknown>) {
  const [request] = await Promise.all([
    page.waitForRequest(
      (r) => r.method() === "GET" && new URL(r.url()).pathname.endsWith("/files/detail/cat/queue"),
      { timeout: 60_000 },
    ),
    open(),
  ]);
  const authorization = await request.headerValue("authorization");
  if (!authorization) throw new Error("Missing CAT authorization");
  const projectBase = request.url().split("/files/detail/cat/queue")[0]!;
  return {
    queueUrl: new URL(request.url()),
    projectBase,
    // `/v1/orgs/{slug}`: the jobs routes are not under the project.
    orgBase: projectBase.split("/projects/")[0]!,
    headers: { authorization },
  };
}

type EditorAuth = Awaited<ReturnType<typeof captureEditorAuth>>;

/** Saves a translation straight through the API, as the editor would. */
async function saveThroughApi(
  page: Page,
  auth: EditorAuth,
  world: TaskWorld,
  key: string,
  targetLocale: string,
) {
  return page.request.post(auth.projectBase + "/files/detail/cat/translations", {
    headers: auth.headers,
    data: {
      sourcePath: world.file.sourcePath,
      targetLocale,
      externalStringId: world.file.keyIds[key],
      text: "Hors tâche",
    },
  });
}

async function markDoneThroughApi(
  page: Page,
  auth: EditorAuth,
  jobId: string,
  query: Record<string, string> = {},
) {
  const search = new URLSearchParams(query).toString();
  return page.request.post(`${auth.orgBase}/jobs/${jobId}/mark-done${search ? `?${search}` : ""}`, {
    headers: auth.headers,
  });
}

async function reopenThroughApi(page: Page, auth: EditorAuth, jobId: string) {
  return page.request.post(`${auth.orgBase}/jobs/${jobId}/reopen`, { headers: auth.headers });
}

async function readReopenedEvents(jobId: string) {
  return db
    .select({ actorUserId: schema.jobEvents.actorUserId })
    .from(schema.jobEvents)
    .where(and(eq(schema.jobEvents.jobId, jobId), eq(schema.jobEvents.type, "job_reopened")));
}

async function readJobs(world: TaskWorld) {
  const rows = await db
    .select({ id: schema.jobs.id, status: schema.jobs.status })
    .from(schema.jobs)
    .where(inArray(schema.jobs.id, [world.taskId, world.nextId]));
  const status = Object.fromEntries(rows.map((row) => [row.id, row.status]));
  return { task: status[world.taskId], next: status[world.nextId] };
}

async function readMarkedDoneEvents(jobId: string) {
  return db
    .select({ actorUserId: schema.jobEvents.actorUserId, payload: schema.jobEvents.payload })
    .from(schema.jobEvents)
    .where(and(eq(schema.jobEvents.jobId, jobId), eq(schema.jobEvents.type, "job_marked_done")));
}

function taskPath(world: TaskWorld) {
  return organizationPath(
    world.project.organizationSlug,
    `/projects/${world.project.projectId}/jobs/${world.taskId}`,
  );
}

function markDoneButton(scope: Page | Locator) {
  return scope.getByRole("button", {
    name: uiText(jobStatusDialogsMessages.markTaskDone),
    exact: true,
  });
}

function reopenButton(scope: Page | Locator) {
  return scope.getByRole("button", {
    name: uiText(nativeJobDetailContentMessages.reopenTask),
    exact: true,
  });
}

/** Opens Mark done on the task's page and confirms it. The dialog stays open if it is refused. */
async function markDoneOnPage(page: Page, world: TaskWorld) {
  await page.goto(e2eUrl(taskPath(world)), { waitUntil: "domcontentloaded", timeout: 60_000 });
  await markDoneButton(page).click({ timeout: 30_000 });
  const dialog = page.getByRole("alertdialog");
  await markDoneButton(dialog).click();
  return dialog;
}

/** Translates the task's three strings in its editor and waits for them to be saved. */
async function translateTaskStrings(page: Page, world: TaskWorld) {
  for (const [index, string] of TASK_STRINGS.entries()) {
    await saveDraft(page, editorRow(page, string.sourceText), TRANSLATIONS[index]!);
  }
  await vi.waitFor(async () => {
    const saved = await readTranslations(world.project.projectId);
    for (const [index, string] of TASK_STRINGS.entries()) {
      expect(saved[string.key], string.key).toEqual({ text: TRANSLATIONS[index], status: "draft" });
    }
  }, SAVED);
}

async function expectRefused(response: APIResponse, status: number, error: string) {
  expect(response.status()).toBe(status);
  expect(await response.json()).toMatchObject({ error });
}

describe("a translator in a task", () => {
  useE2eBrowser();

  // @journey edit.work > edit.done
  it(
    "opens the task's three strings in French from My jobs, translates them, and Mark done opens the next step",
    async () => {
      const world = await provisionTask();
      const { page, translator, reviewer } = world;
      await signInAs(page, translator.identity);
      await page.evaluate(() => localStorage.clear());

      await page.goto(e2eUrl(organizationPath(world.project.organizationSlug, "/my-jobs")), {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      await page.getByText(world.title).first().click({ timeout: 30_000 });
      await page.waitForURL((url) => url.pathname.endsWith(`/jobs/${world.taskId}`), {
        timeout: 30_000,
      });
      const auth = await captureEditorAuth(page, async () => {
        await page.getByText(uiText(nativeJobDetailContentMessages.openEditor)).first().click();
        await skipEditorIntroduction(page);
      });

      // Three rows, in French only.
      expect(auth.queueUrl.searchParams.get("targetLocale")).toBe(FRENCH);
      await vi.waitFor(async () => {
        expect(await page.locator("[data-segment-row]").count()).toBe(3);
      }, SAVED);
      for (const string of TASK_STRINGS) await editorRow(page, string.sourceText).waitFor();
      expect(await editorRow(page, STRINGS[3]!.sourceText).count()).toBe(0);
      await page
        .getByText(
          uiText(contentEditorWorkspaceViewMessages.segmentPosition, { position: 1, total: 3 }),
        )
        .first()
        .waitFor();

      await translateTaskStrings(page, world);
      await markDoneOnPage(page, world);
      await vi.waitFor(
        async () => expect(await readJobs(world)).toEqual({ task: "succeeded", next: "queued" }),
        SAVED,
      );
      expect(await readMarkedDoneEvents(world.taskId)).toEqual([
        { actorUserId: translator.userId, payload: {} },
      ]);

      // As in job-template.e2e.ts: the scheduled job opens the step for its owner.
      await runCron("job-change-events");
      expect(await readJobs(world)).toEqual({ task: "succeeded", next: "waiting_for_review" });
      const [next] = await db
        .select({ ownerUserId: schema.jobs.ownerUserId })
        .from(schema.jobs)
        .where(eq(schema.jobs.id, world.nextId));
      expect(next).toEqual({ ownerUserId: reviewer.userId });
    },
    TIMEOUT,
  );

  // @journey edit.work.outside
  it(
    "refuses a string outside the task, by its share link and through the API, and the task's string in German",
    async () => {
      const world = await provisionTask();
      const { page, translator, project, file } = world;
      await signInAs(page, translator.identity);
      const outside = STRINGS[3]!;
      const before = {
        french: await readTranslations(project.projectId),
        german: await readTranslations(project.projectId, GERMAN),
      };

      // A link to string 4 opens the project's editor: the row shows, read-only, and says why.
      const auth = await captureEditorAuth(page, () =>
        openContentEditor(page, project, file.sourcePath),
      );
      const row = editorRow(page, outside.sourceText);
      await openRow(row);
      await row.getByText(uiText(contentEditorOutsideTaskMessages.banner)).waitFor();
      const targetInput = (scope: Locator) =>
        scope.getByRole("textbox", {
          name: uiText(contentEditorTargetEditorMessages.targetTranslationAria),
        });
      expect(await targetInput(row).count()).toBe(0);
      // The task's own string stays editable.
      const inTaskRow = editorRow(page, TASK_STRINGS[0]!.sourceText);
      await openRow(inTaskRow);
      await targetInput(inTaskRow).waitFor();
      expect(
        await inTaskRow.getByText(uiText(contentEditorOutsideTaskMessages.banner)).count(),
      ).toBe(0);

      // The same, sent directly with the session's token.
      await expectRefused(
        await saveThroughApi(page, auth, world, outside.key, FRENCH),
        403,
        OUT_OF_TASK,
      );
      await expectRefused(
        await saveThroughApi(page, auth, world, TASK_STRINGS[0]!.key, GERMAN),
        403,
        OUT_OF_TASK,
      );
      expect(await readTranslations(project.projectId)).toEqual(before.french);
      expect(await readTranslations(project.projectId, GERMAN)).toEqual(before.german);

      // The task's own string in French is theirs to change.
      const allowed = await saveThroughApi(page, auth, world, TASK_STRINGS[0]!.key, FRENCH);
      expect(allowed.status()).toBe(200);
    },
    TIMEOUT,
  );

  // @journey edit.blocked.untranslated
  it(
    "blocks the translator's Mark done while strings are untranslated, and lets a manager complete it with a record",
    async () => {
      const world = await provisionTask();
      const { page, translator, manager, project } = world;
      await signInAs(page, translator.identity);
      const auth = await captureEditorAuth(page, () =>
        openTaskContentEditor(page, project, world.taskId),
      );
      await saveDraft(page, editorRow(page, TASK_STRINGS[0]!.sourceText), TRANSLATIONS[0]!);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId))[TASK_STRINGS[0]!.key]).toBeDefined();
      }, SAVED);

      // The page says how many are left and links to them; there is nothing to confirm.
      const dialog = await markDoneOnPage(page, world);
      await dialog
        .getByText(uiText(jobStatusDialogsMessages.markTaskDoneUntranslated, { count: 2 }))
        .waitFor();
      const link = dialog.getByRole("link", {
        name: uiText(jobStatusDialogsMessages.showUntranslatedStrings),
      });
      expect(
        new URL((await link.getAttribute("href"))!, page.url()).searchParams.get("queueFilter"),
      ).toBe("untranslated");
      expect(
        await dialog
          .getByRole("button", { name: uiText(jobStatusDialogsMessages.completeTaskAnyway) })
          .count(),
      ).toBe(0);

      // The API refuses it too, and the override is not theirs to call.
      const blocked = await markDoneThroughApi(page, auth, world.taskId);
      await expectRefused(blocked, 409, "untranslated_strings");
      expect(await blocked.json()).toMatchObject({ details: { count: 2 } });
      await expectRefused(
        await markDoneThroughApi(page, auth, world.taskId, { completeWithUntranslated: "true" }),
        403,
        "untranslated_override_forbidden",
      );
      await runCron("job-change-events");
      expect(await readJobs(world)).toEqual({ task: "waiting_for_review", next: "queued" });
      expect(await readMarkedDoneEvents(world.taskId)).toEqual([]);

      // A manager completes it anyway: it closes, the next step opens, and the log says so.
      await signInAs(page, manager);
      const managerDialog = await markDoneOnPage(page, world);
      await managerDialog
        .getByText(uiText(jobStatusDialogsMessages.markTaskDoneUntranslatedManager, { count: 2 }))
        .waitFor();
      await managerDialog
        .getByRole("button", { name: uiText(jobStatusDialogsMessages.completeTaskAnyway) })
        .click();
      await vi.waitFor(
        async () => expect(await readJobs(world)).toEqual({ task: "succeeded", next: "queued" }),
        SAVED,
      );
      const { user: managerUser } = await resolveIdentityOrganizationAndUser(manager);
      expect(await readMarkedDoneEvents(world.taskId)).toEqual([
        { actorUserId: managerUser.id, payload: { untranslatedCount: 2 } },
      ]);
      await runCron("job-change-events");
      expect(await readJobs(world)).toEqual({ task: "succeeded", next: "waiting_for_review" });
    },
    TIMEOUT,
  );

  // @journey edit.done.closed
  it(
    "refuses edits once the task is done",
    async () => {
      const world = await provisionTask();
      const { page, translator, project } = world;
      await signInAs(page, translator.identity);
      await openTaskContentEditor(page, project, world.taskId);
      await translateTaskStrings(page, world);
      await markDoneOnPage(page, world);
      await vi.waitFor(async () => expect((await readJobs(world)).task).toBe("succeeded"), SAVED);
      const before = await readTranslations(project.projectId);

      const auth = await captureEditorAuth(page, () =>
        openContentEditor(page, project, world.file.sourcePath),
      );
      // The task's strings are read-only now, and the API refuses them too.
      const row = editorRow(page, TASK_STRINGS[0]!.sourceText);
      await openRow(row);
      await row.getByText(uiText(contentEditorOutsideTaskMessages.banner)).waitFor();
      await expectRefused(
        await saveThroughApi(page, auth, world, TASK_STRINGS[0]!.key, FRENCH),
        403,
        OUT_OF_TASK,
      );
      await expectRefused(
        await saveThroughApi(page, auth, world, TASK_STRINGS[1]!.key, FRENCH),
        403,
        OUT_OF_TASK,
      );
      expect(await readTranslations(project.projectId)).toEqual(before);
    },
    TIMEOUT,
  );

  // @journey edit.work.taken
  it.each(["reassigned", "deleted"] as const)(
    "refuses the next save with a clear message, keeping the text, when the task is %s while open",
    async (change) => {
      const world = await provisionTask();
      const { page, translator, manager, project } = world;
      await signInAs(page, translator.identity);
      await openTaskContentEditor(page, project, world.taskId);
      const row = editorRow(page, TASK_STRINGS[0]!.sourceText);
      const draft = "Mon panier";
      await typeTranslation(page, row, draft);

      if (change === "reassigned") {
        const { user } = await resolveIdentityOrganizationAndUser(manager);
        await updateJobs(db, {
          set: { ownerUserId: user.id },
          where: eq(schema.jobs.id, world.taskId),
        });
      } else {
        await db.delete(schema.jobs).where(inArray(schema.jobs.id, [world.nextId, world.taskId]));
      }
      const before = await readTranslations(project.projectId);

      const [refused] = await Promise.all([
        page.waitForResponse(
          (r) => r.request().method() === "POST" && r.url().endsWith("/cat/translations"),
        ),
        saveDraft(page, row, draft),
      ]);
      expect(refused.status()).toBe(403);
      await page
        .getByText(/not part of an open task of yours/)
        .first()
        .waitFor();
      const input = row.getByRole("textbox", {
        name: uiText(contentEditorTargetEditorMessages.targetTranslationAria),
      });
      expect(
        await input.evaluate((el) =>
          el instanceof HTMLTextAreaElement ? el.value : el.textContent,
        ),
      ).toBe(draft);
      expect(await readTranslations(project.projectId)).toEqual(before);
    },
    TIMEOUT,
  );

  // @journey edit.work.overdue > edit.done
  it(
    "still lets the translator save and Mark done after the due date, and shows the task as overdue",
    async () => {
      const world = await provisionTask();
      const { page, translator, project } = world;
      await updateJobs(db, {
        set: { dueAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000) },
        where: eq(schema.jobs.id, world.taskId),
      });
      await signInAs(page, translator.identity);

      await page.goto(e2eUrl(organizationPath(project.organizationSlug, "/my-jobs")), {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      // My jobs marks an overdue task's due date as late.
      await page
        .locator(`[data-job-id="${world.taskId}"]`)
        .locator('[data-slot="due-date"][data-urgency="overdue"]')
        .waitFor({ timeout: 30_000 });

      await openTaskContentEditor(page, project, world.taskId);
      await translateTaskStrings(page, world);
      await markDoneOnPage(page, world);
      await vi.waitFor(async () => expect((await readJobs(world)).task).toBe("succeeded"), SAVED);
    },
    TIMEOUT,
  );

  // @journey edit.done > manage.reopen > edit.work
  it(
    "lets the translator edit again once a manager reopens the task, and sends the opened next step back to waiting",
    async () => {
      const world = await provisionTask();
      const { page, translator, manager, project } = world;
      await signInAs(page, translator.identity);
      const translatorAuth = await captureEditorAuth(page, () =>
        openTaskContentEditor(page, project, world.taskId),
      );
      await translateTaskStrings(page, world);
      await markDoneOnPage(page, world);
      await vi.waitFor(async () => expect((await readJobs(world)).task).toBe("succeeded"), SAVED);
      await runCron("job-change-events");
      expect(await readJobs(world)).toEqual({ task: "succeeded", next: "waiting_for_review" });

      // The translator may not reopen their own task.
      await expectRefused(
        await reopenThroughApi(page, translatorAuth, world.taskId),
        403,
        "forbidden",
      );
      expect(await readJobs(world)).toEqual({ task: "succeeded", next: "waiting_for_review" });
      expect(await readReopenedEvents(world.taskId)).toEqual([]);

      // A manager reopens it from the task's page: the proofread step waits again.
      await signInAs(page, manager);
      await page.goto(e2eUrl(taskPath(world)), { waitUntil: "domcontentloaded", timeout: 60_000 });
      await reopenButton(page).click({ timeout: 30_000 });
      await reopenButton(page.getByRole("alertdialog")).click();
      await vi.waitFor(
        async () =>
          expect(await readJobs(world)).toEqual({ task: "waiting_for_review", next: "queued" }),
        SAVED,
      );
      const { user: managerUser } = await resolveIdentityOrganizationAndUser(manager);
      expect(await readReopenedEvents(world.taskId)).toEqual([{ actorUserId: managerUser.id }]);
      // The next sweep leaves the step waiting while the task is open.
      await runCron("job-change-events");
      expect(await readJobs(world)).toEqual({ task: "waiting_for_review", next: "queued" });

      // The task is open in My jobs for its owner, and its strings are theirs to change again.
      await signInAs(page, translator.identity);
      await page.goto(e2eUrl(organizationPath(project.organizationSlug, "/my-jobs")), {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      await page.getByText(world.title).first().click({ timeout: 30_000 });
      await page.waitForURL((url) => url.pathname.endsWith(`/jobs/${world.taskId}`), {
        timeout: 30_000,
      });
      // The translator skipped the editor's introduction when they first opened it, above.
      const auth = await captureEditorAuth(page, () =>
        page.getByText(uiText(nativeJobDetailContentMessages.openEditor)).first().click(),
      );
      await saveDraft(page, editorRow(page, TASK_STRINGS[0]!.sourceText), "Mon panier");
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId))[TASK_STRINGS[0]!.key]).toEqual({
          text: "Mon panier",
          status: "draft",
        });
      }, SAVED);
      const before = await readTranslations(project.projectId);
      await expectRefused(
        await saveThroughApi(page, auth, world, STRINGS[3]!.key, FRENCH),
        403,
        OUT_OF_TASK,
      );
      expect(await readTranslations(project.projectId)).toEqual(before);

      // Marking it done again opens the waiting step once more.
      await markDoneOnPage(page, world);
      await vi.waitFor(
        async () => expect(await readJobs(world)).toEqual({ task: "succeeded", next: "queued" }),
        SAVED,
      );
      await runCron("job-change-events");
      expect(await readJobs(world)).toEqual({ task: "succeeded", next: "waiting_for_review" });
    },
    TIMEOUT,
  );
});
