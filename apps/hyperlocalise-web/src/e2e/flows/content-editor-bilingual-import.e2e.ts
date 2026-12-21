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

import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { contentEditorQueueFilterCategoryMessages } from "@/components/content-editor/queue/content-editor-queue-filter-categories.messages";
import {
  contentEditorExportDialogMessages,
  contentEditorImportDialogMessages,
  contentEditorOverflowMenuMessages,
} from "@/components/content-editor/shared/content-editor-chrome.messages";
import { contentEditorQueuePanelMessages } from "@/components/content-editor/shared/content-editor.messages";

import { getE2ePage, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  filterQueue,
  openContentEditor,
  provisionEditorFixture,
  readRevisions,
  readTranslations,
  seedSourceFile,
  seedTranslations,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { readPlaywrightDownload } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const DOWNLOAD_TIMEOUT_MS = 60_000;
const XLIFF_TYPE = "application/xliff+xml";

// ASCII texts, so they read the same in the XML as in the database.
const STRINGS: SeededString[] = [
  { key: "greeting", sourceText: "Hello", text: "Bonjour", status: "needs_review" },
  { key: "farewell", sourceText: "Goodbye", text: "Au revoir", status: "needs_review" },
  { key: "later", sourceText: "See you later", text: "A plus tard", status: "draft" },
  { key: "thanks", sourceText: "Thank you", text: "Merci", status: "approved" },
];

function toast(page: Page, text: RegExp) {
  return page.locator("[data-sonner-toast]").filter({ hasText: text });
}

async function openOverflowAction(page: Page, label: MessageDescriptor) {
  await page
    .getByRole("button", { name: uiText(contentEditorOverflowMenuMessages.triggerAria) })
    .first()
    .click();
  await page.getByRole("menuitem", { name: uiText(label) }).click();
}

/** Downloads the editor's rows, as the queue shows them now, as XLIFF. */
async function exportXliff(page: Page) {
  await openOverflowAction(page, contentEditorOverflowMenuMessages.downloadFilteredView);
  const dialog = page.getByRole("dialog", {
    name: uiText(contentEditorExportDialogMessages.title),
  });
  await dialog.waitFor({ state: "visible" });
  // The format buttons show the format's name, which has no message.
  await dialog.getByRole("radio", { name: "XLIFF", exact: true }).click();
  const download = page.waitForEvent("download", { timeout: DOWNLOAD_TIMEOUT_MS });
  await dialog
    .getByRole("button", { name: uiText(contentEditorExportDialogMessages.download), exact: true })
    .click();
  const file = (await readPlaywrightDownload(await download)).toString("utf8");
  await dialog.waitFor({ state: "hidden" });
  return file;
}

/** Replaces the text of `<target>` elements; each `from` must be the text of exactly one. */
function editTargets(xliff: string, edits: Record<string, string>) {
  let edited = xliff;
  for (const [from, to] of Object.entries(edits)) {
    const pattern = new RegExp(`(<target\\b[^>]*>)${from}(</target>)`, "g");
    expect(edited.match(pattern), `targets holding "${from}"`).toHaveLength(1);
    edited = edited.replace(pattern, `$1${to}$2`);
  }
  return edited;
}

/** Opens the bilingual import dialog, adds this file and starts the import. */
async function importFile(page: Page, content: string, name = "edited.xliff") {
  await openOverflowAction(page, contentEditorOverflowMenuMessages.importBilingualFile);
  const dialog: Locator = page.getByRole("dialog", {
    name: uiText(contentEditorImportDialogMessages.title),
  });
  await dialog.waitFor({ state: "visible" });
  await dialog
    .locator('input[type="file"]')
    .setInputFiles({ name, mimeType: XLIFF_TYPE, buffer: Buffer.from(content, "utf8") });
  await dialog
    .getByRole("button", { name: uiText(contentEditorImportDialogMessages.import), exact: true })
    .click();
}

/** Signs in as a manager and opens a new French and German file of `STRINGS`. */
async function openEditor() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginWithRole(page, "localization_manager");
  const { project, file } = await provisionEditorFixture(identity, STRINGS, {
    targetLocales: ["fr-FR", "de-DE"],
  });
  await openContentEditor(page, project, file.sourcePath);
  return { page, project, file };
}

async function revisionCounts(keyIds: Record<string, string>) {
  const counts: Record<string, number> = {};
  for (const [key, id] of Object.entries(keyIds)) {
    counts[key] = (await readRevisions(id)).length;
  }
  return counts;
}

// The approved-row protections are the same as the spreadsheet import's, covered in
// translation-files.e2e.ts ("editing a spreadsheet export"). These cover XLIFF and bad files.
describe("importing a bilingual XLIFF file in the editor", () => {
  useE2eBrowser();

  it(
    "changes only the two targets edited in a filtered XLIFF download, once each",
    async () => {
      const { page, project, file } = await openEditor();
      await filterQueue(
        page,
        contentEditorQueueFilterCategoryMessages.status,
        uiText(contentEditorQueuePanelMessages.filterNeedsReview),
      );
      await editorRow(page, "Thank you").waitFor({ state: "detached" });
      const before = await readTranslations(project.projectId);
      const revisionsBefore = await revisionCounts(file.keyIds);

      const xliff = await exportXliff(page);
      // The filter is on: the approved string is not in the file.
      expect(xliff).not.toContain(">Merci</target>");
      await importFile(page, editTargets(xliff, { Bonjour: "Salut", "Au revoir": "A bientot" }));

      await toast(page, uiPattern(contentEditorImportDialogMessages.importSuccess, { imported: 2 }))
        .first()
        .waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
      const after = await readTranslations(project.projectId);
      expect(Object.fromEntries(Object.entries(after).map(([k, v]) => [k, v.text]))).toEqual({
        ...Object.fromEntries(Object.entries(before).map(([k, v]) => [k, v.text])),
        greeting: "Salut",
        farewell: "A bientot",
      });
      expect(await revisionCounts(file.keyIds)).toEqual({
        ...revisionsBefore,
        greeting: revisionsBefore.greeting! + 1,
        farewell: revisionsBefore.farewell! + 1,
      });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "imports nothing from another file's XLIFF",
    async () => {
      const { page, project, file } = await openEditor();
      const xliff = editTargets(await exportXliff(page), { Bonjour: "Salut" });
      const other = await seedSourceFile(
        project,
        `locales/other-${randomUUID().slice(0, 8)}.json`,
        [{ key: "other.cart", sourceText: "Cart", text: "Panier" }],
      );
      expect(other.sourcePath).not.toBe(file.sourcePath);
      await openContentEditor(page, project, other.sourcePath);
      const before = await readTranslations(project.projectId);

      await importFile(page, xliff);

      await toast(page, uiPattern(contentEditorImportDialogMessages.noneImported))
        .first()
        .waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
      expect(await readTranslations(project.projectId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "imports nothing into French from a German XLIFF",
    async () => {
      const { page, project, file } = await openEditor();
      await seedTranslations(project, "de-DE", {
        greeting: { text: "Hallo", status: "needs_review" },
      });
      await openContentEditor(page, project, file.sourcePath, undefined, "de-DE");
      const xliff = editTargets(await exportXliff(page), { Hallo: "Servus" });
      await openContentEditor(page, project, file.sourcePath);
      const french = await readTranslations(project.projectId);
      const german = await readTranslations(project.projectId, "de-DE");

      await importFile(page, xliff);

      // Either answer is a refusal: none imported, or the file is turned away.
      await toast(
        page,
        new RegExp(
          `${uiPattern(contentEditorImportDialogMessages.noneImported).source}|${uiPattern(contentEditorImportDialogMessages.importFailed).source}`,
        ),
      )
        .first()
        .waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
      expect(await readTranslations(project.projectId)).toEqual(french);
      expect(await readTranslations(project.projectId, "de-DE")).toEqual(german);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "turns away a truncated file and writes nothing",
    async () => {
      const { page, project } = await openEditor();
      const xliff = editTargets(await exportXliff(page), { Bonjour: "Salut" });
      const before = await readTranslations(project.projectId);

      await importFile(page, xliff.slice(0, Math.floor(xliff.length / 2)));

      // The toast shows go-svc's reason when it gives one, else "Could not import…".
      await page
        .locator('[data-sonner-toast][data-type="error"]')
        .first()
        .waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
      expect(await readTranslations(project.projectId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );
});
