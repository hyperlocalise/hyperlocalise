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

import { eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { nativeJobDetailContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { activityLogsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/activity-logs-page-content.messages";
import { db, schema } from "@/lib/database/client";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { runCron } from "../helpers/cron";
import {
  approveTranslation,
  editorRow,
  openTaskContentEditor,
  readTranslations,
  saveDraft,
  seedSourceFile,
  seedTranslations,
  type SeededFile,
} from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  provisionNativeProjectFixture,
  resolveIdentityOrganizationAndUser,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  archiveMemory,
  attachMemoryWithRole,
  openProjectMemories,
  openPromotionActivity,
  promoteThroughApi,
  readMemoryUnits,
  readTaskStatus,
  SAVED,
  seedChainTask,
  seedRoleMemory,
  waitForPromotionEvents,
} from "../helpers/memory-role-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 480_000;
/** Promotion runs after marking done answers. */
const PROMOTED = { timeout: 30_000, interval: 500 };

const TASK_LOCALES = ["fr-FR", "de-DE"];

type Person = { identity: EmulatorIdentity; userId: string };

/** A member of the owner's workspace in the team that holds its projects, not signed in yet. */
async function addPerson(
  owner: EmulatorIdentity,
  role: "translator" | "reviewer",
): Promise<Person> {
  const identity = await provisionWorkspaceMember(owner, role);
  return { identity, userId: "" };
}

/** Signs in as a person, and puts them in the projects' team on their first sign-in. */
async function switchTo(page: Page, person: Person) {
  await page.context().clearCookies();
  await loginAsIdentity(page, person.identity);
  if (!person.userId) {
    const { organization, user } = await resolveIdentityOrganizationAndUser(person.identity);
    await ensureDefaultWorkspaceTeamMembership({
      organizationId: organization.id,
      userId: user.id,
    });
    person.userId = user.id;
  }
}

function markDoneButton(scope: Page | Locator) {
  return scope.getByRole("button", {
    name: uiText(nativeJobDetailContentMessages.markTaskDone),
    exact: true,
  });
}

/**
 * Opens a task's page, marks it done, confirms, and waits until it is saved. A task with
 * untranslated strings asks again: only a reviewer or manager can complete it anyway.
 */
async function markTaskDone(page: Page, project: NativeProjectFixture, taskId: string) {
  await openPage(
    page,
    organizationPath(project.organizationSlug, `/projects/${project.projectId}/jobs/${taskId}`),
    "page-job-detail",
  );
  await markDoneButton(page).click({ timeout: 30_000 });
  const confirm = page.getByRole("alertdialog");
  await markDoneButton(confirm).click();
  const completeAnyway = confirm.getByRole("button", {
    name: uiText(nativeJobDetailContentMessages.completeTaskAnyway),
    exact: true,
  });
  await vi.waitFor(async () => {
    if (await completeAnyway.isVisible()) {
      await completeAnyway.click();
    }
    expect(await readTaskStatus(taskId)).toBe("succeeded");
  }, SAVED);
}

/** Adds a rejected French translation to a string. */
async function seedRejected(project: NativeProjectFixture, keyId: string, text: string) {
  await db.insert(schema.projectTranslations).values({
    organizationId: project.organizationId,
    projectId: project.projectId,
    translationKeyId: keyId,
    targetLocale: "fr-FR",
    text,
    status: "rejected",
  });
}

function filePath(name: string) {
  return `locales/${name}-${randomUUID().slice(0, 8)}.json`;
}

describe("Master TM promotion when a task chain finishes", () => {
  useE2eBrowser();

  // @journey tm.master.auto
  it(
    "promotes the task's approved strings into auto Master TMs once the last step is done",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Master promotion E2E", {
        targetLocales: ["fr-FR", "de-DE", "es-ES"],
      });
      const translator = await addPerson(owner, "translator");
      const reviewer = await addPerson(owner, "reviewer");

      // The task's file, in French: two strings to translate and review, and three that are never
      // promoted, one of them blank. A second file holds an approved string the task does not cover.
      const file: SeededFile = await seedSourceFile(project, filePath("checkout"), [
        { key: "pay", sourceText: "Pay now", text: "Payer", status: "needs_review" },
        { key: "total", sourceText: "Order total", text: "Total", status: "needs_review" },
        { key: "draft", sourceText: "Draft only", text: "Brouillon", status: "draft" },
        { key: "rejected", sourceText: "Rejected one" },
        { key: "empty", sourceText: "Empty one", text: "   ", status: "approved" },
      ]);
      await seedRejected(project, file.keyIds.rejected!, "Rejeté");
      await seedSourceFile(project, filePath("other"), [
        { key: "other", sourceText: "Another file", text: "Un autre fichier", status: "approved" },
      ]);
      // German is in the task: one approved string goes, the others are not approved yet. Every
      // string the translator has has text in both languages, so they can finish their step.
      // Spanish is not in the task.
      await seedTranslations(project, "de-DE", {
        pay: { text: "Jetzt zahlen", status: "approved" },
        total: { text: "Summe", status: "draft" },
        draft: { text: "Entwurf", status: "draft" },
        rejected: { text: "Abgelehnt", status: "needs_review" },
      });
      await seedTranslations(project, "es-ES", { pay: { text: "Pagar", status: "approved" } });

      const stamp = Date.now();
      const working = await seedRoleMemory(project.organizationId, { name: `Working ${stamp}` });
      const autoMaster = await seedRoleMemory(project.organizationId, { name: `Auto ${stamp}` });
      const manualMaster = await seedRoleMemory(project.organizationId, {
        name: `Manual ${stamp}`,
      });
      await attachMemoryWithRole(project, working.id, "working");
      await attachMemoryWithRole(project, autoMaster.id, "master", { priority: 1 });
      await attachMemoryWithRole(project, manualMaster.id, "master", {
        autoPromote: false,
        priority: 2,
      });

      // Sign both people in once, so their tasks can name them.
      await switchTo(page, reviewer);
      await switchTo(page, translator);
      // The blank string is only in the proofread, which the reviewer completes anyway: a
      // translator cannot finish a task with untranslated strings.
      const taskKeys = Object.values(file.keyIds);
      const translate = await seedChainTask(project, {
        ownerUserId: translator.userId,
        keyIds: taskKeys.filter((keyId) => keyId !== file.keyIds.empty),
        targetLocales: TASK_LOCALES,
        step: "translate",
        status: "waiting_for_review",
        title: "Translate checkout",
      });
      const proofread = await seedChainTask(project, {
        ownerUserId: reviewer.userId,
        keyIds: taskKeys,
        targetLocales: TASK_LOCALES,
        step: "proofread",
        status: "queued",
        afterJobId: translate,
        title: "Proofread checkout",
      });

      // The translator saves a string. Nothing reaches a Master TM.
      await openTaskContentEditor(page, project, translate, "fr-FR");
      await saveDraft(page, editorRow(page, "Pay now"), "Payer maintenant");
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId)).pay?.text).toBe("Payer maintenant");
      }, SAVED);
      expect(await readMemoryUnits(autoMaster.id)).toEqual([]);

      // Finishing the first step promotes nothing: the proofread still waits on it.
      await markTaskDone(page, project, translate);
      await runCron("job-change-events");
      expect(await readTaskStatus(proofread)).toBe("waiting_for_review");
      expect(await readMemoryUnits(autoMaster.id)).toEqual([]);
      expect(await readMemoryUnits(manualMaster.id)).toEqual([]);

      // The reviewer approves. The Working TM gets each approval; the Master TMs do not.
      await switchTo(page, reviewer);
      await openTaskContentEditor(page, project, proofread, "fr-FR");
      await approveTranslation(editorRow(page, "Pay now"));
      await approveTranslation(editorRow(page, "Order total"));
      await vi.waitFor(async () => {
        expect(await readMemoryUnits(working.id)).toEqual(
          expect.arrayContaining([
            "en-US>fr-FR: Order total → Total",
            "en-US>fr-FR: Pay now → Payer maintenant",
          ]),
        );
      }, SAVED);
      expect(await readMemoryUnits(autoMaster.id)).toEqual([]);

      // Finishing the last step promotes the task's approved strings in its languages.
      await markTaskDone(page, project, proofread);
      await vi.waitFor(async () => {
        expect(await readMemoryUnits(autoMaster.id)).toEqual([
          "en-US>de-DE: Pay now → Jetzt zahlen",
          "en-US>fr-FR: Order total → Total",
          "en-US>fr-FR: Pay now → Payer maintenant",
        ]);
      }, PROMOTED);
      // A Master TM that promotes by hand is not written.
      expect(await readMemoryUnits(manualMaster.id)).toEqual([]);

      // Activity names the task and the units written.
      const [event] = await waitForPromotionEvents(project.organizationId, 1);
      expect(event).toMatchObject({
        targetId: autoMaster.id,
        trigger: "auto",
        jobId: proofread,
        units: 3,
      });
      await page.context().clearCookies();
      await loginAsIdentity(page, owner);
      const rows = await openPromotionActivity(page, project.organizationSlug);
      expect(
        await rows
          .first()
          .getByRole("link", { name: uiText(activityLogsPageContentMessages.viewJob) })
          .getAttribute("href"),
      ).toContain(`/jobs/${proofread}`);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.master.auto
  it(
    "promotes after a single step or a cancelled later step, never twice, and never fails a task",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Master promotion edges E2E");
      const reviewer = await addPerson(owner, "reviewer");
      const file = await seedSourceFile(project, filePath("edges"), [
        { key: "one", sourceText: "First string", text: "Première", status: "approved" },
        { key: "two", sourceText: "Second string", text: "Deuxième", status: "approved" },
        { key: "three", sourceText: "Third string", text: "Troisième", status: "approved" },
      ]);
      const stamp = Date.now();
      const master = await seedRoleMemory(project.organizationId, { name: `Edge master ${stamp}` });
      const backup = await seedRoleMemory(project.organizationId, {
        name: `Backup master ${stamp}`,
      });
      await attachMemoryWithRole(project, master.id, "master");
      await attachMemoryWithRole(project, backup.id, "master", { priority: 1 });
      const managerAuth = await openProjectMemories(page, project);
      await switchTo(page, reviewer);
      const task = (keys: string[], input: Partial<Parameters<typeof seedChainTask>[1]> = {}) =>
        seedChainTask(project, {
          ownerUserId: reviewer.userId,
          keyIds: keys.map((key) => file.keyIds[key]!),
          targetLocales: ["fr-FR"],
          step: "proofread",
          status: "waiting_for_review",
          ...input,
        });

      // A single-step chain promotes when its only task is done.
      await markTaskDone(page, project, await task(["one"]));
      await vi.waitFor(async () => {
        expect(await readMemoryUnits(master.id)).toEqual(["en-US>fr-FR: First string → Première"]);
      }, PROMOTED);

      // A cancelled later step waits on nothing, so finishing the earlier one promotes.
      const earlier = await task(["two"]);
      await task(["two"], { status: "cancelled", afterJobId: earlier });
      await markTaskDone(page, project, earlier);
      await vi.waitFor(async () => {
        expect(await readMemoryUnits(master.id)).toEqual([
          "en-US>fr-FR: First string → Première",
          "en-US>fr-FR: Second string → Deuxième",
        ]);
      }, PROMOTED);

      // Strings promoted by hand first, then by a finished chain: no unit is written twice.
      expect((await promoteThroughApi(managerAuth, project, master.id)).status).toBe(200);
      const everything = [
        "en-US>fr-FR: First string → Première",
        "en-US>fr-FR: Second string → Deuxième",
        "en-US>fr-FR: Third string → Troisième",
      ];
      expect(await readMemoryUnits(master.id)).toEqual(everything);
      // Two chains into two Master TMs, and the manual promotion.
      await waitForPromotionEvents(project.organizationId, 5);
      await markTaskDone(page, project, await task(["one", "two", "three"]));
      // Both Master TMs record the promotion once it has run.
      await waitForPromotionEvents(project.organizationId, 7);
      expect(await readMemoryUnits(master.id)).toEqual(everything);
      expect(await readMemoryUnits(backup.id)).toEqual(everything);

      // A Master TM archived after it was set is skipped, and the task is still done.
      await archiveMemory(master.id);
      await db
        .update(schema.projectTranslations)
        .set({ text: "Troisième chaîne", updatedAt: new Date() })
        // Only the third string changes, so the promotion has something new to write.
        .where(eq(schema.projectTranslations.translationKeyId, file.keyIds.three!));
      await markTaskDone(page, project, await task(["three"]));
      await vi.waitFor(async () => {
        expect(await readMemoryUnits(backup.id)).toContain(
          "en-US>fr-FR: Third string → Troisième chaîne",
        );
      }, PROMOTED);
      expect(await readMemoryUnits(master.id)).toEqual(everything);
    },
    TEST_TIMEOUT_MS,
  );
});
