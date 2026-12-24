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
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { projectTranslationMemoriesMessages as panelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/settings/_components/project-translation-memories-panel.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  provisionEditorFixture,
  readTranslations,
  signInMember,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  attachMemoryWithRole,
  listAttachments,
  memoryRow,
  openProjectMemories,
  openPromotionActivity,
  pendingCountText,
  promoteThroughApi,
  readMemoryUnits,
  SAVED,
  seedRoleMemory,
  waitForPromotionEvents,
} from "../helpers/memory-role-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;

const STRINGS: SeededString[] = [
  { key: "home.welcome", sourceText: "Welcome back", text: "Bon retour", status: "approved" },
  { key: "form.save", sourceText: "Save changes", text: "Enregistrer", status: "approved" },
  { key: "form.cancel", sourceText: "Cancel", text: "Annuler", status: "needs_review" },
  { key: "form.close", sourceText: "Close", text: "Ferm", status: "draft" },
  // Approved, but with nothing to promote.
  { key: "form.empty", sourceText: "Nothing here", text: "  ", status: "approved" },
];

const PROMOTED = [
  "en-US>fr-FR: Save changes → Enregistrer",
  "en-US>fr-FR: Welcome back → Bon retour",
];

type Memory = { id: string; name: string };

function promoteButton(page: Page, memory: Memory) {
  return memoryRow(page, memory.name).getByRole("button", {
    name: uiText(panelMessages.promoteNow),
    exact: true,
  });
}

function promoteDialog(page: Page, memory: Memory) {
  return page.getByRole("alertdialog", {
    name: uiText(panelMessages.promoteTitle, { memoryName: memory.name }),
  });
}

/** Opens the promote confirmation of a Master TM row. */
async function openPromoteDialog(page: Page, memory: Memory) {
  await promoteButton(page, memory).click({ timeout: 30_000 });
  const dialog = promoteDialog(page, memory);
  await dialog.waitFor({ state: "visible" });
  return dialog;
}

function confirmButton(page: Page, memory: Memory) {
  return promoteDialog(page, memory).getByRole("button", {
    name: uiText(panelMessages.promoteNow),
    exact: true,
  });
}

async function expectPendingCount(page: Page, memory: Memory, count: number) {
  await memoryRow(page, memory.name)
    .getByText(pendingCountText(count), { exact: true })
    .waitFor({ state: "visible", timeout: 15_000 });
}

describe("promote now to a Master TM", () => {
  useE2eBrowser();

  // @journey tm.master
  it(
    "counts what waits, warns about other projects, and writes approved translations once",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const { project, file } = await provisionEditorFixture(owner, STRINGS);
      const otherProject = await provisionNativeProjectFixture(owner, "Shares the Master");
      const stamp = Date.now();
      const shared = await seedRoleMemory(project.organizationId, {
        name: `Shared master ${stamp}`,
      });
      const own = await seedRoleMemory(project.organizationId, { name: `Own master ${stamp}` });
      const unattached = await seedRoleMemory(project.organizationId, {
        name: `Unattached ${stamp}`,
      });
      await attachMemoryWithRole(project, shared.id, "master", { autoPromote: false });
      await attachMemoryWithRole(project, own.id, "master", { autoPromote: false, priority: 1 });
      await attachMemoryWithRole(otherProject, shared.id, "reference");
      await signInMember(page, owner, "localization_manager");

      // Two approved translations wait: drafts, ones waiting for review and empty text do not count.
      const auth = await openProjectMemories(page, project);
      await expectPendingCount(page, shared, 2);
      expect((await listAttachments(auth, project))[shared.id]).toMatchObject({
        role: "master",
        autoPromote: false,
        pendingPromotionCount: 2,
      });

      // The confirmation names the memory and the count, and warns that project B uses it too.
      let dialog = await openPromoteDialog(page, shared);
      await dialog
        .getByText(
          uiText(panelMessages.promoteDescription, { count: 2, memoryName: shared.name }),
          { exact: true },
        )
        .waitFor({ state: "visible" });
      await dialog
        .getByText(uiText(panelMessages.promoteSharedWarning, { count: 1 }), { exact: true })
        .waitFor({ state: "visible", timeout: 15_000 });

      // Cancelling writes nothing.
      await dialog.getByRole("button", { name: uiText(panelMessages.cancel), exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
      await waitForSettledPage(page);
      expect(await readMemoryUnits(shared.id)).toEqual([]);
      await expectPendingCount(page, shared, 2);

      // A memory only this project uses shows no warning.
      dialog = await openPromoteDialog(page, own);
      // The confirm button waits for the shared-project check, so the dialog is complete once
      // it can be pressed.
      await vi.waitFor(async () => {
        expect(await confirmButton(page, own).isEnabled()).toBe(true);
      }, SAVED);
      expect(
        await dialog.getByText(uiText(panelMessages.promoteSharedWarning, { count: 1 })).count(),
      ).toBe(0);
      await dialog.getByRole("button", { name: uiText(panelMessages.cancel), exact: true }).click();
      await dialog.waitFor({ state: "hidden" });

      // Confirming, even with a double click, writes each approved translation once.
      await openPromoteDialog(page, shared);
      await vi.waitFor(async () => {
        expect(await confirmButton(page, shared).isEnabled()).toBe(true);
      }, SAVED);
      await confirmButton(page, shared).dblclick();
      await promoteDialog(page, shared).waitFor({ state: "hidden", timeout: 30_000 });
      await vi.waitFor(async () => {
        expect(await readMemoryUnits(shared.id)).toEqual(PROMOTED);
      }, SAVED);
      await expectPendingCount(page, shared, 0);
      expect((await listAttachments(auth, project))[shared.id]?.pendingPromotionCount).toBe(0);
      // The other Master was not asked to promote.
      expect(await readMemoryUnits(own.id)).toEqual([]);

      // The memory's page shows the new units.
      await openPage(
        page,
        organizationPath(project.organizationSlug, `/translation-memories/${shared.id}`),
        "page-translation-memory",
      );
      for (const target of ["Bon retour", "Enregistrer"]) {
        await page
          .getByTestId("page-translation-memory")
          .getByText(target, { exact: true })
          .first()
          .waitFor({ state: "visible", timeout: 30_000 });
      }

      // Activity records a manual promotion.
      const [event] = await waitForPromotionEvents(project.organizationId, 1);
      expect(event).toMatchObject({ targetId: shared.id, trigger: "manual", units: 2 });

      // Approving one more string makes it wait.
      await openContentEditor(page, project, file.sourcePath);
      await approveTranslation(editorRow(page, "Cancel"));
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId))["form.cancel"]?.status).toBe("approved");
      }, SAVED);
      // A Master is never written by an approval.
      expect(await readMemoryUnits(shared.id)).toEqual(PROMOTED);
      await openProjectMemories(page, project);
      await expectPendingCount(page, shared, 1);

      // So does an approved translation changed since it was promoted.
      await db
        .update(schema.projectTranslations)
        .set({ text: "Bon retour parmi nous", updatedAt: new Date() })
        .where(
          and(
            eq(schema.projectTranslations.projectId, project.projectId),
            eq(schema.projectTranslations.translationKeyId, file.keyIds["home.welcome"]!),
          ),
        );
      await openProjectMemories(page, project);
      await expectPendingCount(page, shared, 2);

      // The API defaults to the project's source language. Two requests at once write each unit once.
      const [first, second] = await Promise.all([
        promoteThroughApi(auth, project, shared.id),
        promoteThroughApi(auth, project, shared.id),
      ]);
      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      expect(await readMemoryUnits(shared.id)).toEqual([
        "en-US>fr-FR: Cancel → Annuler",
        "en-US>fr-FR: Save changes → Enregistrer",
        "en-US>fr-FR: Welcome back → Bon retour parmi nous",
      ]);
      expect((await listAttachments(auth, project))[shared.id]?.pendingPromotionCount).toBe(0);

      // A memory that is not attached to the project is not written.
      expect(await promoteThroughApi(auth, project, unattached.id)).toMatchObject({
        status: 200,
        body: { promoted: 0, reason: "memory_not_attached" },
      });
      expect(await readMemoryUnits(unattached.id)).toEqual([]);

      // A translator sees the count but cannot promote, here or through the API.
      await signInMember(page, owner, "translator");
      const translatorAuth = await openProjectMemories(page, project);
      await expectPendingCount(page, shared, 0);
      await expectPendingCount(page, own, 3);
      expect(await promoteButton(page, own).count()).toBe(0);
      expect(await promoteThroughApi(translatorAuth, project, own.id)).toMatchObject({
        status: 403,
        body: { error: "forbidden" },
      });
      expect(await readMemoryUnits(own.id)).toEqual([]);

      // Settings → Activity, which only admins open, shows the promotions.
      await page.context().clearCookies();
      await loginAsIdentity(page, owner);
      await openPromotionActivity(page, project.organizationSlug);
    },
    TEST_TIMEOUT_MS,
  );
});
