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

import { eq, inArray } from "drizzle-orm";
import type { Download, Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";
import * as XLSX from "xlsx";

import { downloadTranslationsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/download-translations-dialog.messages";
import { importTranslationsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/import-translations-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import {
  contentEditorExportDialogMessages,
  contentEditorImportDialogMessages,
  contentEditorOverflowMenuMessages,
} from "@/components/content-editor/shared/content-editor-chrome.messages";
import { translationImportProtectionOptionsMessages } from "@/packages/importing-translations/translation-import-protection-options.messages";
import { translationImportStatusToggleMessages } from "@/packages/importing-translations/translation-import-status-toggle.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";

import { getE2ePage, loginAsAdmin, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import {
  openContentEditor,
  provisionEditorFixture,
  readTranslations,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { callGoSvc, captureGoSvcAuth, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  chooseFileAction,
  fileMenuItem,
  openFileMenu,
  openFilesPage,
  readPlaywrightDownload,
  chooseApprovedOnly,
} from "../helpers/project-files";
import {
  BACKGROUND_WORK,
  createApiKey,
  uploadSourceFile,
  waitForStrings,
} from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const DOWNLOAD_TIMEOUT_MS = 60_000;
const TARGET_LOCALE = "fr-FR";
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Reads a downloaded file once the browser has saved it. */
async function readDownload(download: Download) {
  return readPlaywrightDownload(download);
}

/** Hides strings, as a manager does in the editor. */
async function hideStrings(keyIds: string[]) {
  await db
    .update(schema.projectTranslationKeys)
    .set({ isHidden: true })
    .where(inArray(schema.projectTranslationKeys.id, keyIds));
}

/** The source text of every string in a project, by key. */
async function readSourceTexts(projectId: string) {
  const rows = await db
    .select({
      key: schema.projectTranslationKeys.key,
      sourceText: schema.projectTranslationKeys.sourceText,
    })
    .from(schema.projectTranslationKeys)
    .where(eq(schema.projectTranslationKeys.projectId, projectId));
  return Object.fromEntries(rows.map(({ key, sourceText }) => [key, sourceText]));
}

/** The toast sonner shows for this text. */
function toast(page: Page, text: RegExp) {
  return page.locator("[data-sonner-toast]").filter({ hasText: text });
}

describe("downloading translations", () => {
  useE2eBrowser();

  const SOURCE = {
    welcome: "Welcome back",
    signOut: "Sign out",
    save: "Save",
    cancel: "Cancel",
    help: "Help",
  };

  /**
   * A project with a real uploaded file, so the download is written from its bytes. `help` has no
   * translation and `cancel`'s was rejected, so both count as untranslated.
   */
  async function provisionUploadedFile() {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(identity, "Download E2E");
    const { secret } = await createApiKey(page, identity);

    const upload = async (source: Record<string, string>) => {
      const sourcePath = `locales/download-${randomUUID().slice(0, 8)}.json`;
      await uploadSourceFile(
        secret,
        project.projectId,
        sourcePath,
        `${JSON.stringify(source, null, 2)}\n`,
      );
      const strings = await waitForStrings(
        secret,
        project.projectId,
        sourcePath,
        Object.keys(source).length,
      );
      return { sourcePath, keyIds: Object.fromEntries(strings.map((s) => [s.key, s.id])) };
    };

    const translated = await upload(SOURCE);
    const translations = [
      { key: "welcome", text: "Bon retour", status: "approved" },
      { key: "signOut", text: "Se déconnecter", status: "needs_review" },
      { key: "save", text: "Enregistrer", status: "draft" },
      { key: "cancel", text: "Annuler tout", status: "rejected" },
    ] as const;
    await db.insert(schema.projectTranslations).values(
      translations.map(({ key, text, status }) => ({
        organizationId: project.organizationId,
        projectId: project.projectId,
        translationKeyId: translated.keyIds[key]!,
        targetLocale: TARGET_LOCALE,
        text,
        status,
      })),
    );
    // A second file nobody has translated.
    const untranslated = await upload({ about: "About us" });

    return { page, project, sourcePath: translated.sourcePath, untranslated };
  }

  type DownloadOptions = {
    approvedOnly?: boolean;
    skipUntranslatedStrings?: boolean;
    skipUntranslatedFiles?: boolean;
  };

  /** Opens the Download dialog for one file and ticks these options. */
  async function openDownloadDialog(page: Page, sourcePath: string, options: DownloadOptions) {
    await chooseFileAction(page, sourcePath, projectFileTreeContextMenuMessages.download);
    const dialog = page.getByRole("dialog", {
      name: uiText(downloadTranslationsDialogMessages.title),
    });
    await dialog.waitFor({ state: "visible" });
    if (options.approvedOnly) {
      await chooseApprovedOnly(dialog);
    }
    for (const [option, message] of [
      ["skipUntranslatedStrings", downloadTranslationsDialogMessages.skipUntranslatedStrings],
      ["skipUntranslatedFiles", downloadTranslationsDialogMessages.skipUntranslatedFiles],
    ] as const) {
      if (options[option]) {
        await dialog.getByRole("checkbox", { name: uiText(message) }).check();
      }
    }
    const download = dialog.getByRole("button", {
      name: uiText(downloadTranslationsDialogMessages.download),
      exact: true,
    });
    return { dialog, download };
  }

  /** Downloads a file in French from the Files page and returns its JSON. */
  async function downloadJson(page: Page, sourcePath: string, options: DownloadOptions = {}) {
    const { dialog, download: button } = await openDownloadDialog(page, sourcePath, options);
    const download = page.waitForEvent("download", { timeout: DOWNLOAD_TIMEOUT_MS });
    await button.click();
    const json = JSON.parse((await readDownload(await download)).toString("utf8"));
    await dialog.waitFor({ state: "hidden" });
    return json as Record<string, string>;
  }

  // @journey deliver.file
  it(
    "fills in every translation but rejected ones, and falls back to the source for the rest",
    async () => {
      const { page, project, sourcePath } = await provisionUploadedFile();
      await openFilesPage(page, project, sourcePath);

      expect(await downloadJson(page, sourcePath)).toEqual({
        welcome: "Bon retour",
        signOut: "Se déconnecter",
        save: "Enregistrer",
        cancel: SOURCE.cancel,
        help: SOURCE.help,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey deliver.file.approved
  it(
    "keeps only approved translations when asked",
    async () => {
      const { page, project, sourcePath } = await provisionUploadedFile();
      await openFilesPage(page, project, sourcePath);

      expect(await downloadJson(page, sourcePath, { approvedOnly: true })).toEqual({
        ...SOURCE,
        welcome: "Bon retour",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey deliver.file.skip
  it(
    "leaves untranslated strings out when asked, alone and with approved translations only",
    async () => {
      const { page, project, sourcePath } = await provisionUploadedFile();
      await openFilesPage(page, project, sourcePath);

      expect(await downloadJson(page, sourcePath, { skipUntranslatedStrings: true })).toEqual({
        welcome: "Bon retour",
        signOut: "Se déconnecter",
        save: "Enregistrer",
      });
      expect(
        await downloadJson(page, sourcePath, {
          approvedOnly: true,
          skipUntranslatedStrings: true,
        }),
      ).toEqual({ welcome: "Bon retour" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey deliver.file.skip
  it(
    "still downloads a translated file when skipping untranslated files",
    async () => {
      const { page, project, sourcePath } = await provisionUploadedFile();
      await openFilesPage(page, project, sourcePath);

      expect(await downloadJson(page, sourcePath, { skipUntranslatedFiles: true })).toMatchObject({
        welcome: "Bon retour",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey deliver.file.skip
  it(
    "refuses to download a file with no translations when asked to skip such files",
    async () => {
      const { page, project, untranslated } = await provisionUploadedFile();
      await openFilesPage(page, project, untranslated.sourcePath);
      let downloaded = false;
      page.on("download", () => {
        downloaded = true;
      });

      const { dialog, download } = await openDownloadDialog(page, untranslated.sourcePath, {
        skipUntranslatedFiles: true,
      });
      await download.click();

      await page.locator('[data-sonner-toast][data-type="error"]').waitFor({ state: "visible" });
      // The dialog stays open so the person can change the options.
      expect(await dialog.isVisible()).toBe(true);
      expect(downloaded).toBe(false);
    },
    TEST_TIMEOUT_MS,
  );
});

/** One approved string, one the file changes and one the file leaves as it is. */
const IMPORT_STRINGS: SeededString[] = [
  { key: "title", sourceText: "Welcome", text: "Bienvenue", status: "approved" },
  { key: "cta", sourceText: "Get started", text: "Commencer", status: "needs_review" },
  { key: "help", sourceText: "Help", text: "Aide", status: "needs_review" },
];
const IMPORTED_FILE = { title: "Bienvenue à vous", cta: "Démarrer", help: "Aide" };

describe("importing a translation file", () => {
  useE2eBrowser();

  type ImportFile = { name: string; mimeType: string; content: string };

  const jsonFile = (entries: Record<string, string>): ImportFile => ({
    name: `${TARGET_LOCALE}.json`,
    mimeType: "application/json",
    content: JSON.stringify(entries, null, 2),
  });

  /** Signs in with this role, opens the import dialog for a new file and adds `file` to it. */
  async function openImportDialog(
    role: OrganizationMembershipRole,
    strings: SeededString[] = IMPORT_STRINGS,
    file: ImportFile = jsonFile(IMPORTED_FILE),
  ) {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginWithRole(page, role);
    const fixture = await provisionEditorFixture(identity, strings);
    await openFilesPage(page, fixture.project, fixture.file.sourcePath);
    await chooseFileAction(
      page,
      fixture.file.sourcePath,
      projectFileTreeContextMenuMessages.importTranslations,
    );
    const dialog = page.getByRole("dialog", {
      name: uiText(importTranslationsDialogMessages.title),
    });
    await dialog.waitFor({ state: "visible" });
    await dialog.locator('input[type="file"]').setInputFiles({
      name: file.name,
      mimeType: file.mimeType,
      buffer: Buffer.from(file.content),
    });
    return { page, dialog, ...fixture };
  }

  async function startImport(dialog: Locator) {
    await dialog
      .getByRole("button", {
        name: uiText(importTranslationsDialogMessages.importFiles, { count: 1 }),
      })
      .click();
  }

  /** Waits for the dialog to say how the import ended and returns it. */
  async function waitForResult(page: Page, title: MessageDescriptor) {
    const resultsDialog = page.getByRole("dialog", { name: uiText(title) });
    await resultsDialog.waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
    return resultsDialog;
  }

  async function chooseApproval(dialog: Locator, choice: MessageDescriptor) {
    await dialog.getByRole("button", { name: uiText(choice) }).click();
  }

  async function tick(dialog: Locator, option: MessageDescriptor) {
    await dialog.getByRole("checkbox", { name: uiText(option) }).click();
  }

  // @journey offline.import
  it(
    "keeps approved text and sends changed rows to review by default, and says so",
    async () => {
      const { page, project, dialog } = await openImportDialog("admin");

      await startImport(dialog);
      const resultsDialog = await waitForResult(
        page,
        importTranslationsDialogMessages.resultsTitleDone,
      );

      expect(await readTranslations(project.projectId)).toEqual({
        title: { text: "Bienvenue", status: "approved" },
        cta: { text: "Démarrer", status: "needs_review" },
        help: { text: "Aide", status: "needs_review" },
      });
      for (const [message, count] of [
        [importTranslationsDialogMessages.importedCount, 1],
        [importTranslationsDialogMessages.unchangedCount, 1],
        [importTranslationsDialogMessages.protectedCount, 1],
      ] as const) {
        await resultsDialog.getByText(uiText(message, { count })).waitFor({ state: "visible" });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.import.review
  it(
    "approves changed rows only, keeping approved text, when asked to approve changed rows",
    async () => {
      const { page, project, dialog } = await openImportDialog("admin");
      await chooseApproval(dialog, translationImportStatusToggleMessages.approveChanged);

      await startImport(dialog);
      await waitForResult(page, importTranslationsDialogMessages.resultsTitleDone);

      expect(await readTranslations(project.projectId)).toEqual({
        title: { text: "Bienvenue", status: "approved" },
        cta: { text: "Démarrer", status: "approved" },
        help: { text: "Aide", status: "needs_review" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.import.review
  it(
    "approves unchanged rows too when asked to approve all rows",
    async () => {
      const { page, project, dialog } = await openImportDialog("admin");
      await chooseApproval(dialog, translationImportStatusToggleMessages.approveAll);

      await startImport(dialog);
      await waitForResult(page, importTranslationsDialogMessages.resultsTitleDone);

      expect(await readTranslations(project.projectId)).toEqual({
        title: { text: "Bienvenue", status: "approved" },
        cta: { text: "Démarrer", status: "approved" },
        help: { text: "Aide", status: "approved" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.import.review
  it(
    "replaces approved text when an approver asks",
    async () => {
      const { page, project, dialog } = await openImportDialog("admin");
      await chooseApproval(dialog, translationImportStatusToggleMessages.approveChanged);
      await tick(dialog, translationImportProtectionOptionsMessages.overwriteApproved);

      await startImport(dialog);
      await waitForResult(page, importTranslationsDialogMessages.resultsTitleDone);

      expect(await readTranslations(project.projectId)).toEqual({
        title: { text: "Bienvenue à vous", status: "approved" },
        cta: { text: "Démarrer", status: "approved" },
        help: { text: "Aide", status: "needs_review" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // A developer may import but not approve.
  // @journey offline.import.roles
  it(
    "offers someone who cannot approve only review, and never replacing approved text",
    async () => {
      const { page, project, dialog } = await openImportDialog("developer");
      await dialog
        .getByText(uiText(translationImportProtectionOptionsMessages.reviewOnly))
        .waitFor({ state: "visible" });
      for (const name of [
        uiText(translationImportStatusToggleMessages.approveChanged),
        uiText(translationImportStatusToggleMessages.approveAll),
      ]) {
        expect(await dialog.getByRole("button", { name }).count()).toBe(0);
      }
      expect(
        await dialog
          .getByRole("checkbox", {
            name: uiText(translationImportProtectionOptionsMessages.overwriteApproved),
          })
          .count(),
      ).toBe(0);

      await startImport(dialog);
      await waitForResult(page, importTranslationsDialogMessages.resultsTitleDone);

      expect(await readTranslations(project.projectId)).toEqual({
        title: { text: "Bienvenue", status: "approved" },
        cta: { text: "Démarrer", status: "needs_review" },
        help: { text: "Aide", status: "needs_review" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  /** Strings an import leaves alone, and one it may change. */
  const GUARDED_STRINGS: SeededString[] = [
    { key: "cta", sourceText: "Get started", text: "Commencer" },
    { key: "legal", sourceText: "Terms", text: "Conditions", locked: true },
    { key: "beta", sourceText: "Beta", text: "Bêta" },
    { key: "ok", sourceText: "OK", text: "D'accord" },
    { key: "close", sourceText: "Close", text: "Fermer" },
  ];
  const GUARDED_FILE = jsonFile({
    cta: "Démarrer",
    legal: "Conditions générales",
    beta: "Version bêta",
    // The same as the source: what a file left untranslated holds.
    ok: "OK",
    close: "",
    // Not a key of the source file.
    missing: "Absent",
  });
  const GUARDED_BEFORE = {
    cta: { text: "Commencer", status: "needs_review" },
    legal: { text: "Conditions", status: "needs_review" },
    beta: { text: "Bêta", status: "needs_review" },
    ok: { text: "D'accord", status: "needs_review" },
    close: { text: "Fermer", status: "needs_review" },
  };

  // @journey offline.import.skip
  it(
    "leaves locked, hidden, untranslated, empty and unknown rows alone",
    async () => {
      const { page, project, file, dialog } = await openImportDialog(
        "admin",
        GUARDED_STRINGS,
        GUARDED_FILE,
      );
      await hideStrings([file.keyIds.beta!]);

      await startImport(dialog);
      await waitForResult(page, importTranslationsDialogMessages.resultsTitleDone);

      expect(await readTranslations(project.projectId)).toEqual({
        ...GUARDED_BEFORE,
        cta: { text: "Démarrer", status: "needs_review" },
      });
      expect(Object.keys(await readSourceTexts(project.projectId)).sort()).toEqual(
        GUARDED_STRINGS.map((string) => string.key).sort(),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.import.same
  it(
    "imports rows equal to the source only when asked, still leaving locked and hidden rows",
    async () => {
      const { page, project, file, dialog } = await openImportDialog(
        "admin",
        GUARDED_STRINGS,
        GUARDED_FILE,
      );
      await hideStrings([file.keyIds.beta!]);
      await tick(dialog, translationImportProtectionOptionsMessages.allowEqualToSource);

      await startImport(dialog);
      await waitForResult(page, importTranslationsDialogMessages.resultsTitleDone);

      expect(await readTranslations(project.projectId)).toEqual({
        ...GUARDED_BEFORE,
        cta: { text: "Démarrer", status: "needs_review" },
        ok: { text: "OK", status: "needs_review" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.import.refused
  it(
    "refuses a file in another format before importing anything",
    async () => {
      const { project, dialog } = await openImportDialog("admin", IMPORT_STRINGS, {
        name: `${TARGET_LOCALE}.csv`,
        mimeType: "text/csv",
        content: "key,text\ncta,Démarrer\n",
      });
      const before = await readTranslations(project.projectId);
      await dialog
        .getByText(uiPattern(importTranslationsDialogMessages.formatMismatch))
        .waitFor({ state: "visible" });

      await startImport(dialog);

      await dialog
        .getByText(uiText(importTranslationsDialogMessages.fixFormatFirst))
        .waitFor({ state: "visible" });
      expect(await readTranslations(project.projectId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.import.refused
  it(
    "reports a broken file and changes nothing",
    async () => {
      const { page, project, dialog } = await openImportDialog("admin", IMPORT_STRINGS, {
        name: `${TARGET_LOCALE}.json`,
        mimeType: "application/json",
        content: '{"cta": "Démarrer",',
      });
      const before = await readTranslations(project.projectId);

      await startImport(dialog);
      await waitForResult(page, importTranslationsDialogMessages.resultsTitleFailed);

      expect(await readTranslations(project.projectId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("editing a spreadsheet export", () => {
  useE2eBrowser();

  const STRINGS: SeededString[] = [
    { key: "greeting", sourceText: "Hello", text: "Bonjour", status: "needs_review" },
    { key: "farewell", sourceText: "Goodbye", text: "Au revoir", status: "needs_review" },
    { key: "thanks", sourceText: "Thank you", text: "Merci", status: "approved" },
    { key: "later", sourceText: "See you later", text: "À plus tard", status: "draft" },
    { key: "terms", sourceText: "Terms", text: "Conditions", locked: true },
  ];

  /** Signs in with this role and opens a new file of `STRINGS` in the editor. */
  async function openEditor(role: OrganizationMembershipRole) {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginWithRole(page, role);
    const { project, file } = await provisionEditorFixture(identity, STRINGS);
    await openContentEditor(page, project, file.sourcePath);
    return { page, project, file, before: await readTranslations(project.projectId) };
  }

  async function openOverflowAction(page: Page, label: MessageDescriptor) {
    await page
      .getByRole("button", { name: uiText(contentEditorOverflowMenuMessages.triggerAria) })
      .first()
      .click();
    await page.getByRole("menuitem", { name: uiText(label) }).click();
  }

  /** Downloads the editor's rows as an XLSX workbook. */
  async function exportWorkbook(page: Page) {
    await openOverflowAction(page, contentEditorOverflowMenuMessages.downloadFilteredView);
    const dialog = page.getByRole("dialog", {
      name: uiText(contentEditorExportDialogMessages.title),
    });
    await dialog.waitFor({ state: "visible" });
    // The format buttons show the file extension, which has no message.
    await dialog.getByRole("radio", { name: "XLSX", exact: true }).click();
    const download = page.waitForEvent("download", { timeout: DOWNLOAD_TIMEOUT_MS });
    await dialog
      .getByRole("button", {
        name: uiText(contentEditorExportDialogMessages.download),
        exact: true,
      })
      .click();
    const workbook = await readDownload(await download);
    await dialog.waitFor({ state: "hidden" });
    return workbook;
  }

  /** Replaces the text of cells in the first sheet; each `from` must be in exactly one cell. */
  function editCells(workbook: Buffer, edits: Record<string, string>) {
    const book = XLSX.read(workbook, { type: "buffer" });
    const sheet = book.Sheets[book.SheetNames[0]!]!;
    for (const [from, to] of Object.entries(edits)) {
      const cells = Object.keys(sheet).filter(
        (address) => !address.startsWith("!") && sheet[address]?.v === from,
      );
      expect(cells, `cells holding "${from}"`).toHaveLength(1);
      sheet[cells[0]!] = { t: "s", v: to };
    }
    return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
  }

  /** Opens the bilingual import dialog and adds a workbook to it. */
  async function openImport(page: Page, workbook: Buffer, name = "edited.xlsx") {
    await openOverflowAction(page, contentEditorOverflowMenuMessages.importBilingualFile);
    const dialog = page.getByRole("dialog", {
      name: uiText(contentEditorImportDialogMessages.title),
    });
    await dialog.waitFor({ state: "visible" });
    await dialog
      .locator('input[type="file"]')
      .setInputFiles({ name, mimeType: XLSX_TYPE, buffer: workbook });
    return dialog;
  }

  async function startImport(dialog: Locator) {
    await dialog
      .getByRole("button", { name: uiText(contentEditorImportDialogMessages.import), exact: true })
      .click();
  }

  // @journey offline.excel
  it(
    "changes only the row edited in the spreadsheet",
    async () => {
      const { page, project, before } = await openEditor("admin");
      const edited = editCells(await exportWorkbook(page), { "Au revoir": "À bientôt" });

      await startImport(await openImport(page, edited));

      await toast(page, uiPattern(contentEditorImportDialogMessages.importSuccess, { imported: 1 }))
        .first()
        .waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
      expect(await readTranslations(project.projectId)).toEqual({
        ...before,
        farewell: { text: "À bientôt", status: "needs_review" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.excel
  it(
    "leaves edits to approved and locked rows, and cleared cells, alone",
    async () => {
      const { page, project, before } = await openEditor("admin");
      const edited = editCells(await exportWorkbook(page), {
        "Au revoir": "À bientôt",
        Merci: "Merci beaucoup",
        Conditions: "Conditions générales",
        Bonjour: "",
      });

      await startImport(await openImport(page, edited));

      await toast(page, uiPattern(contentEditorImportDialogMessages.importSuccess, { imported: 1 }))
        .first()
        .waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
      expect(await readTranslations(project.projectId)).toEqual({
        ...before,
        farewell: { text: "À bientôt", status: "needs_review" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.excel
  it(
    "replaces an approved row when an approver asks, still leaving the locked row",
    async () => {
      const { page, project, before } = await openEditor("admin");
      const edited = editCells(await exportWorkbook(page), {
        Merci: "Merci beaucoup",
        Conditions: "Conditions générales",
      });
      const dialog = await openImport(page, edited);
      await dialog
        .getByRole("checkbox", {
          name: uiText(translationImportProtectionOptionsMessages.overwriteApproved),
        })
        .click();

      await startImport(dialog);

      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toEqual({
          ...before,
          thanks: { text: "Merci beaucoup", status: "needs_review" },
        });
      }, BACKGROUND_WORK);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.import.roles
  it(
    "sends a developer's edits to review and keeps approved text, with no way to replace it",
    async () => {
      const { page, project, before } = await openEditor("developer");
      const edited = editCells(await exportWorkbook(page), {
        "Au revoir": "À bientôt",
        Merci: "Merci beaucoup",
      });
      const dialog = await openImport(page, edited);
      await dialog
        .getByText(uiText(translationImportProtectionOptionsMessages.reviewOnly))
        .waitFor({ state: "visible" });
      expect(
        await dialog
          .getByRole("checkbox", {
            name: uiText(translationImportProtectionOptionsMessages.overwriteApproved),
          })
          .count(),
      ).toBe(0);

      await startImport(dialog);

      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toEqual({
          ...before,
          farewell: { text: "À bientôt", status: "needs_review" },
        });
      }, BACKGROUND_WORK);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.import.roles
  it(
    "lets a translator download the file but not import it, or any translation file",
    async () => {
      const { page, project, file, before } = await openEditor("translator");
      const edited = editCells(await exportWorkbook(page), { "Au revoir": "À bientôt" });
      await page
        .getByRole("button", { name: uiText(contentEditorOverflowMenuMessages.triggerAria) })
        .first()
        .click();
      await page
        .getByRole("menuitem", {
          name: uiText(contentEditorOverflowMenuMessages.downloadFilteredView),
        })
        .waitFor({ state: "visible" });
      expect(
        await page
          .getByRole("menuitem", {
            name: uiText(contentEditorOverflowMenuMessages.importBilingualFile),
          })
          .count(),
      ).toBe(0);
      await page.keyboard.press("Escape");

      const auth = await captureGoSvcAuth(
        page,
        new RegExp(`/projects/${project.projectId}/files$`),
        () => openFilesPage(page, project, file.sourcePath),
      );
      await openFileMenu(page, file.sourcePath);
      expect(
        await fileMenuItem(page, projectFileTreeContextMenuMessages.importTranslations).count(),
      ).toBe(0);

      const imports = [
        { path: ["bilingual", "import"], filename: "edited.xlsx", content: edited },
        {
          path: ["translations", "import"],
          filename: `${TARGET_LOCALE}.json`,
          content: Buffer.from(JSON.stringify({ farewell: "À bientôt" })),
        },
      ];
      for (const { path, filename, content } of imports) {
        const response = await callGoSvc(
          auth,
          "POST",
          goSvcOrgUrl(
            auth,
            project.organizationSlug,
            "projects",
            project.projectId,
            "files",
            ...path,
          ),
          {
            sourcePath: file.sourcePath,
            locale: TARGET_LOCALE,
            filename,
            contentBase64: content.toString("base64"),
          },
        );
        expect(response.status, `${path.join("/")}: ${response.text}`).toBe(403);
      }
      expect(await readTranslations(project.projectId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.excel
  it(
    "ignores an edited source text",
    async () => {
      const { page, project, before } = await openEditor("admin");
      const sources = await readSourceTexts(project.projectId);
      const edited = editCells(await exportWorkbook(page), { Goodbye: "Bye" });

      await startImport(await openImport(page, edited));

      await page.locator("[data-sonner-toast]").first().waitFor({ state: "visible" });
      expect(await readTranslations(project.projectId)).toEqual(before);
      expect(await readSourceTexts(project.projectId)).toEqual(sources);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.excel.refused
  it(
    "imports nothing from a workbook that is not an export of this file",
    async () => {
      const { page, project, before } = await openEditor("admin");
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        book,
        XLSX.utils.aoa_to_sheet([
          ["Name", "Price"],
          ["Coffee", "3"],
        ]),
        "Menu",
      );
      const workbook = XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;

      await startImport(await openImport(page, workbook, "menu.xlsx"));

      await page
        .locator('[data-sonner-toast][data-type="error"], [data-sonner-toast][data-type="warning"]')
        .first()
        .waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
      expect(await readTranslations(project.projectId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );
});
