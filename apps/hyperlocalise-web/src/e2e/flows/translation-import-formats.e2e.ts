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
import { eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";
import * as XLSX from "xlsx";

import { importTranslationsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/import-translations-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { readTranslations, seedSourceFile } from "../helpers/content-editor-fixture";
import { FRENCH, POLISH } from "../helpers/file-round-trip";
import { callGoSvc, captureGoSvcAuth, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  chooseFileAction,
  downloadTranslations,
  openFilesPage,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import {
  EXTRA_KEY_CASES,
  TRANSLATION_IMPORT_CASES,
  type TranslationImportCase,
  UNFINISHED_PO,
} from "../helpers/translation-import-files";
import { languageOptionText, uiPattern, uiText } from "../helpers/ui-text";

/**
 * Imports finished translations from another tool with **Import translations**, one case for each
 * common file format. `translation-files.e2e.ts` and `multi-language-imports.e2e.ts` cover JSON,
 * XLIFF and String Catalog files, and what the dialog's options do.
 */
const TEST_TIMEOUT_MS = 240_000;
/** Two languages, so the dialog cannot pick the only one. */
const PROJECT_LOCALES = [FRENCH, POLISH];

async function provisionProject() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Import formats E2E", {
    targetLocales: PROJECT_LOCALES,
  });
  return { page, project };
}

/** Uploads the source file and returns its strings once they hold every key to translate. */
async function uploadSource(
  page: Page,
  project: NativeProjectFixture,
  { source, translations }: TranslationImportCase,
) {
  await uploadFileInBrowser(page, project, {
    name: source.filename,
    mimeType: "application/octet-stream",
    content: source.content,
  });
  return vi.waitFor(async () => {
    const strings = await readSourceTexts(project.projectId);
    expect(Object.keys(strings)).toEqual(expect.arrayContaining(Object.keys(translations)));
    return strings;
  }, BACKGROUND_WORK);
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

/** Opens **Import translations** from a file's menu and adds a translated file to it. */
async function openImportDialog(
  page: Page,
  sourcePath: string,
  { filename, content }: TranslationImportCase["translated"],
) {
  await chooseFileAction(page, sourcePath, projectFileTreeContextMenuMessages.importTranslations);
  const dialog = page.getByRole("dialog", { name: uiText(importTranslationsDialogMessages.title) });
  await dialog.waitFor({ state: "visible" });
  await dialog.locator('input[type="file"]').setInputFiles({
    name: filename,
    mimeType: "application/octet-stream",
    buffer: Buffer.from(content),
  });
  await dialog.getByRole("listitem").filter({ hasText: filename }).waitFor({ state: "visible" });
  return dialog;
}

function localeSelect(dialog: Locator) {
  return dialog.getByRole("combobox", {
    name: uiText(importTranslationsDialogMessages.targetLocaleLabel),
  });
}

async function chooseLocale(dialog: Locator, locale: string) {
  await localeSelect(dialog).click();
  await dialog
    .page()
    .getByRole("option", { name: languageOptionText(locale), exact: true })
    .click();
  await localeSelect(dialog).filter({ hasText: locale }).waitFor({ state: "visible" });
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
  const results = page.getByRole("dialog", { name: uiText(title) });
  await results.waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
  return results;
}

/** Uploads a case's source, imports its translated file and returns the source strings before it. */
async function importCase(page: Page, project: NativeProjectFixture, input: TranslationImportCase) {
  const strings = await uploadSource(page, project, input);
  const dialog = await openImportDialog(page, input.source.filename, input.translated);
  await chooseLocale(dialog, input.locale);
  await startImport(dialog);
  const results = await waitForResult(page, importTranslationsDialogMessages.resultsTitleDone);
  return { strings, results };
}

/** What the database must hold after an import nobody asked to approve. */
function inReview(translations: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(translations).map(([key, text]) => [key, { text, status: "needs_review" }]),
  );
}

/** A workbook's first sheet as rows of text. */
function readRows(workbook: string | Buffer) {
  const book = XLSX.read(workbook, { type: "buffer" });
  return XLSX.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]!]!, {
    header: 1,
    defval: "",
  });
}

describe("importing finished translations by file format", () => {
  useE2eBrowser();

  // @journey offline.import
  it.each(TRANSLATION_IMPORT_CASES)(
    "$name",
    async (input) => {
      const { page, project } = await provisionProject();
      const { strings } = await importCase(page, project, input);

      expect(await readTranslations(project.projectId, input.locale)).toEqual(
        inReview(input.translations),
      );
      const otherLocale = input.locale === FRENCH ? POLISH : FRENCH;
      expect(await readTranslations(project.projectId, otherLocale)).toEqual({});
      expect(await readSourceTexts(project.projectId)).toEqual(strings);

      await openFilesPage(page, project, input.source.filename);
      const { content } = await downloadTranslations(page, input.source.filename, input.locale);
      if (typeof input.translated.content === "string") {
        expect(content.toString("utf8")).toBe(input.translated.content);
      } else {
        expect(readRows(content)).toEqual(readRows(input.translated.content));
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.import.skip
  it.each(EXTRA_KEY_CASES)(
    "skips a string the source does not have: $name",
    async (input) => {
      const { page, project } = await provisionProject();
      const { strings, results } = await importCase(page, project, input);

      await results
        .getByText(uiText(importTranslationsDialogMessages.unmatchedCount, { count: 1 }))
        .waitFor({ state: "visible" });
      expect(await readTranslations(project.projectId, input.locale)).toEqual(
        inReview(input.translations),
      );
      expect(await readSourceTexts(project.projectId)).toEqual(strings);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.import.skip
  it(
    "leaves empty PO entries untranslated and sends fuzzy ones to review",
    async () => {
      const { page, project } = await provisionProject();
      await importCase(page, project, UNFINISHED_PO);

      expect(await readTranslations(project.projectId, FRENCH)).toEqual(
        inReview(UNFINISHED_PO.translations),
      );
    },
    TEST_TIMEOUT_MS,
  );
});

describe("choosing the language and format of a translated file", () => {
  useE2eBrowser();

  const FRENCH_ANDROID = `<resources>\n    <string name="save">Enregistrer</string>\n</resources>\n`;

  /** A project with one seeded string in a file at this path, open on the Files page. */
  async function openProjectWithFile(sourcePath: string) {
    const { page, project } = await provisionProject();
    await seedSourceFile(project, sourcePath, [{ key: "save", sourceText: "Save" }]);
    await openFilesPage(page, project, sourcePath);
    return { page, project };
  }

  // Android and Apple name the language in the folder (`values-fr/strings.xml`), and a browser
  // gives only the file's name.
  // @journey offline.import
  it.each([
    ["res/values/strings.xml", { filename: "strings.xml", content: FRENCH_ANDROID }],
    [
      "en.lproj/Localizable.strings",
      { filename: "Localizable.strings", content: `"save" = "Enregistrer";\n` },
    ],
  ])(
    "asks for the language of a file that has the same name in every language: %s",
    async (sourcePath, translated) => {
      const { page, project } = await openProjectWithFile(sourcePath);
      const dialog = await openImportDialog(page, sourcePath, translated);
      await localeSelect(dialog)
        .filter({ hasText: uiText(importTranslationsDialogMessages.chooseLocale) })
        .waitFor({ state: "visible" });

      await startImport(dialog);
      await dialog
        .getByText(uiText(importTranslationsDialogMessages.fixRowsFirst))
        .waitFor({ state: "visible" });
      expect(await readTranslations(project.projectId, FRENCH)).toEqual({});

      await chooseLocale(dialog, FRENCH);
      await startImport(dialog);
      await waitForResult(page, importTranslationsDialogMessages.resultsTitleDone);
      expect(await readTranslations(project.projectId, FRENCH)).toEqual(
        inReview({ save: "Enregistrer" }),
      );
      expect(await readTranslations(project.projectId, POLISH)).toEqual({});
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.import.language
  it(
    "suggests the language a PO file is named after",
    async () => {
      const { page } = await openProjectWithFile("locales/messages.po");
      const dialog = await openImportDialog(page, "locales/messages.po", {
        filename: "fr.po",
        content: `msgid "save"\nmsgstr "Enregistrer"\n`,
      });
      await localeSelect(dialog)
        .filter({
          hasText: uiText(importTranslationsDialogMessages.localeFromFile, { locale: FRENCH }),
        })
        .waitFor({ state: "visible" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.import.refused
  it(
    "refuses a file of another format, in the dialog and in the API, and says why",
    async () => {
      const sourcePath = "res/values/strings.xml";
      const translated = {
        filename: "Localizable.strings",
        content: `"save" = "Enregistrer";\n`,
      };
      const { page, project } = await openProjectWithFile(sourcePath);
      const dialog = await openImportDialog(page, sourcePath, translated);
      await dialog
        .getByText(uiPattern(importTranslationsDialogMessages.formatMismatch))
        .waitFor({ state: "visible" });
      await chooseLocale(dialog, FRENCH);
      await startImport(dialog);
      await dialog
        .getByText(uiText(importTranslationsDialogMessages.fixFormatFirst))
        .waitFor({ state: "visible" });

      const auth = await captureGoSvcAuth(
        page,
        new RegExp(`/projects/${project.projectId}/files$`),
        () => openFilesPage(page, project, sourcePath),
      );
      const response = await callGoSvc(
        auth,
        "POST",
        goSvcOrgUrl(
          auth,
          project.organizationSlug,
          "projects",
          project.projectId,
          "files",
          "translations",
          "import",
        ),
        {
          sourcePath,
          locale: FRENCH,
          filename: translated.filename,
          contentBase64: Buffer.from(translated.content).toString("base64"),
        },
      );
      expect(response.status, response.text).toBe(400);
      expect(JSON.parse(response.text)).toMatchObject({
        error: "translation_file_format_mismatch",
      });
      expect(await readTranslations(project.projectId, FRENCH)).toEqual({});
    },
    TEST_TIMEOUT_MS,
  );
});
