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
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { tmImportAttemptDetailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/imports/[attemptId]/_components/tm-import-attempt-detail.messages";
import { tmImportReviewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/imports/[attemptId]/_components/tm-import-review.messages";
import { tmEntryExplorerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/tm-entry-explorer.messages";
import { tmImportExportPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/tm-import-export-panel.messages";
import { tmProjectsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/tm-projects-dialog.messages";
import { translationMemoryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/translation-memory-detail-page-content.messages";
import { contentEditorTmNeedsReviewBadgeMessages } from "@/packages/content-editor/reusing-translations/tm-needs-review-badge.messages";
import {
  contentEditorIntelligencePanelMessages,
  contentEditorSideBySidePanelMessages,
} from "@/components/content-editor/shared/content-editor.messages";
import { contentEditorTargetEditorMessages } from "../../packages/content-editor/writing-translations/translation-field.messages";
import { tmMatchesMessages } from "../../packages/content-editor/reusing-translations/tm-matches.messages";

import { organizationPath } from "../constants";
import {
  dismissUpdateAnnouncer,
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  type SeededString,
} from "../helpers/content-editor-fixture";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  attachMemory,
  chooseMenuItem,
  csvFile,
  readMemoryEntries,
  readMemoryWritable,
  seedMemory,
  waitForMemoryImport,
  waitForPathId,
} from "../helpers/library-fixture";
import { memoryProjectRow, saveMemoryProjects } from "../helpers/memory-projects-dialog";
import { uiText } from "../helpers/ui-text";
import { memoryRoleSelectMessages as roleMessages } from "@/packages/projects/using-translation-memories/memory-role-select.messages";

const pageMessages = translationMemoryDetailPageContentMessages;
const TEST_TIMEOUT_MS = 300_000;
/** Time for a save to reach the database after the click. */
const SAVED = { timeout: 15_000, interval: 250 };

const WELCOME = { sourceText: "Welcome back", target: "Bon retour parmi nous" };
const SAVE = { sourceText: "Save changes", target: "Sauver les changements" };

const MEMORY_ROWS = [
  "source_locale,target_locale,source_text,target_text",
  `en-US,fr-FR,${WELCOME.sourceText},${WELCOME.target}`,
  `en-US,fr-FR,${SAVE.sourceText},${SAVE.target}`,
];

/** Rows that start with a different translation from the memory's, waiting for review. */
const STRINGS: SeededString[] = [
  { key: "home.welcome", sourceText: WELCOME.sourceText, text: "Bienvenue" },
  { key: "form.save", sourceText: SAVE.sourceText, text: "Enregistrer" },
];

function memoryPath(project: NativeProjectFixture, memoryId: string) {
  return organizationPath(project.organizationSlug, `/translation-memories/${memoryId}`);
}

/** Imports a CSV from the memory page, confirms the preview, and waits for the entries. */
async function importMemoryInApp(page: Page, project: NativeProjectFixture, memoryId: string) {
  await openPage(page, memoryPath(project, memoryId), "page-translation-memory");
  await dismissUpdateAnnouncer(page, 1_000);
  await chooseMenuItem(
    page,
    page.getByRole("button", { name: uiText(pageMessages.moreActions) }),
    uiText(pageMessages.importAction),
  );
  const dialog = page.getByRole("dialog", {
    name: uiText(tmImportExportPanelMessages.importDialogTitle),
  });
  await dialog.waitFor({ state: "visible" });
  // Choosing the file uploads it and starts a preview.
  await dialog.locator('input[type="file"]').setInputFiles(csvFile("memory.csv", MEMORY_ROWS));
  const attemptId = await waitForPathId(page, /\/translation-memories\/[^/]+\/imports\/[^/]+$/);
  await page
    .getByTestId("page-translation-memory-import")
    .waitFor({ state: "visible", timeout: 30_000 });
  await waitForMemoryImport(attemptId, ["preview_completed"]);
  // Nothing is written until the preview is confirmed.
  expect(await readMemoryEntries(memoryId)).toEqual([]);

  // The languages step, with the locales of the file, then the review.
  await page
    .getByRole("button", { name: uiText(tmImportReviewMessages.preview) })
    .click({ timeout: 60_000 });
  await page
    .getByRole("button", { name: uiText(tmImportAttemptDetailMessages.importEntries) })
    .click({ timeout: 60_000 });
  expect(
    await waitForMemoryImport(attemptId, ["completed", "partially_successful", "failed"]),
  ).toMatchObject({ status: "completed" });
}

/** Ticks an entry in the memory's list and approves or rejects it. */
async function reviewEntry(page: Page, sourceText: string, action: "approve" | "reject") {
  await page
    .getByRole("checkbox", {
      name: uiText(tmEntryExplorerMessages.selectEntryAria, { sourceText }),
    })
    .click({ timeout: 30_000 });
  await page
    .getByRole("button", {
      name: uiText(
        action === "approve"
          ? tmEntryExplorerMessages.approveSelected
          : tmEntryExplorerMessages.rejectSelected,
      ),
      exact: true,
    })
    .click();
  await page
    .getByText(
      uiText(
        action === "approve"
          ? tmEntryExplorerMessages.bulkApproved
          : tmEntryExplorerMessages.bulkRejected,
        { count: 1 },
      ),
    )
    .first()
    .waitFor({ state: "visible", timeout: 30_000 });
}

/**
 * A memory match in the Memory panel, which follows the open row. The panel is open on a first
 * visit and shows matches at every row size; Compact rows, the default, don't show them.
 */
function memoryMatch(page: Page, target: string) {
  return page
    .getByRole("region", {
      name: uiText(contentEditorIntelligencePanelMessages.translationMemory),
      exact: true,
    })
    .getByRole("listitem")
    .filter({ hasText: target });
}

describe("translation memory imports", () => {
  useE2eBrowser();

  // @journey tm.import
  it(
    "imports a file, offers its drafts for review in the editor, and uses an approved match",
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const { project, file } = await provisionEditorFixture(identity, STRINGS);
      const memory = await seedMemory(project.organizationId);
      await attachMemory(project, memory.id);

      await importMemoryInApp(page, project, memory.id);
      expect(await readMemoryEntries(memory.id)).toEqual([
        `en-US>fr-FR: ${SAVE.sourceText} → ${SAVE.target} (pending)`,
        `en-US>fr-FR: ${WELCOME.sourceText} → ${WELCOME.target} (pending)`,
      ]);

      // An imported draft is offered, marked as not reviewed yet.
      await openContentEditor(page, project, file.sourcePath);
      const welcomeRow = editorRow(page, WELCOME.sourceText);
      await openRow(welcomeRow);
      const draftMatch = memoryMatch(page, WELCOME.target);
      await draftMatch.waitFor({ state: "visible", timeout: 30_000 });
      await draftMatch
        .getByText(uiText(contentEditorTmNeedsReviewBadgeMessages.needsReview), { exact: true })
        .waitFor({ state: "visible" });

      await openPage(page, memoryPath(project, memory.id), "page-translation-memory");
      await reviewEntry(page, WELCOME.sourceText, "approve");
      await reviewEntry(page, SAVE.sourceText, "reject");
      expect(await readMemoryEntries(memory.id)).toEqual([
        `en-US>fr-FR: ${SAVE.sourceText} → ${SAVE.target} (rejected)`,
        `en-US>fr-FR: ${WELCOME.sourceText} → ${WELCOME.target} (approved)`,
      ]);

      // The approved entry is offered without the mark, and its translation can be used.
      await openContentEditor(page, project, file.sourcePath);
      await openRow(welcomeRow);
      const approvedMatch = memoryMatch(page, WELCOME.target);
      await approvedMatch.waitFor({ state: "visible", timeout: 30_000 });
      expect(
        await approvedMatch
          .getByText(uiText(contentEditorTmNeedsReviewBadgeMessages.needsReview), { exact: true })
          .count(),
      ).toBe(0);
      await approvedMatch
        .getByRole("button", {
          name: uiText(tmMatchesMessages.useTmMatch),
          exact: true,
        })
        .click();
      await vi.waitFor(async () => {
        expect(
          await welcomeRow
            .getByRole("textbox", {
              name: uiText(contentEditorTargetEditorMessages.targetTranslationAria),
            })
            .innerText(),
        ).toContain(WELCOME.target);
      }, SAVED);
      await approveTranslation(welcomeRow);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId))["home.welcome"]).toEqual({
          text: WELCOME.target,
          status: "approved",
        });
      }, SAVED);

      // A rejected entry is never offered. The panel says so once its lookup has finished.
      const saveRow = editorRow(page, SAVE.sourceText);
      await openRow(saveRow);
      await page
        .getByText(uiText(contentEditorSideBySidePanelMessages.noTmMatches), { exact: true })
        .waitFor({ state: "visible", timeout: 30_000 });
      await waitForSettledPage(page);
      expect(await memoryMatch(page, SAVE.target).count()).toBe(0);
      expect(await saveRow.getByText(SAVE.target).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.approve
  it(
    "writes approved translations only to a memory the project writes to",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const { project, file } = await provisionEditorFixture(identity, STRINGS);
      // Both start read-only. The first one is switched to writable in the app below.
      const switched = await seedMemory(project.organizationId, `Switched ${Date.now()}`);
      const readOnly = await seedMemory(project.organizationId, `Read-only ${Date.now()}`);
      await attachMemory(project, switched.id);
      await attachMemory(project, readOnly.id);

      // While both are read-only, an approval writes to neither.
      await openContentEditor(page, project, file.sourcePath);
      await approveTranslation(editorRow(page, WELCOME.sourceText));
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId))["home.welcome"]?.status).toBe(
          "approved",
        );
      }, SAVED);
      expect(await readMemoryEntries(switched.id)).toEqual([]);
      expect(await readMemoryEntries(readOnly.id)).toEqual([]);

      // Switch the first memory to writable for this project.
      await openPage(page, memoryPath(project, switched.id), "page-translation-memory");
      await dismissUpdateAnnouncer(page, 1_000);
      await chooseMenuItem(
        page,
        page.getByRole("button", { name: uiText(pageMessages.moreActions) }),
        uiText(pageMessages.manageProjects),
      );
      const projects = page.getByRole("dialog", {
        name: uiText(tmProjectsDialogMessages.title, { memoryName: switched.name }),
      });
      await memoryProjectRow(projects, project)
        .getByRole("combobox", { name: uiText(roleMessages.roleLabel) })
        .click({ timeout: 30_000 });
      await page.getByRole("option", { name: uiText(roleMessages.working) }).click();
      await saveMemoryProjects(projects);
      await vi.waitFor(async () => {
        expect(await readMemoryWritable(project.projectId, switched.id)).toBe(true);
      }, SAVED);
      expect(await readMemoryWritable(project.projectId, readOnly.id)).toBe(false);

      // Now an approval lands in the writable memory, and still not in the read-only one.
      await openContentEditor(page, project, file.sourcePath);
      await approveTranslation(editorRow(page, SAVE.sourceText));
      await vi.waitFor(async () => {
        expect(await readMemoryEntries(switched.id)).toEqual([
          `en-US>fr-FR: ${SAVE.sourceText} → Enregistrer (approved)`,
        ]);
      }, SAVED);
      expect(await readMemoryEntries(readOnly.id)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
