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
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { expect } from "vite-plus/test";

import { projectFileImportSettingsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-import-settings-dialog.messages";
import { projectFileMessageFormatDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-message-format-dialog.messages";
import { projectFileSegmentationDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-segmentation-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl } from "../constants";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { chooseFileAction, fileMenuItem, openFilesPage } from "./project-files";
import { chooseProperty } from "./property-menu";
import { languageNameText, uiText } from "./ui-text";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { waitForDone } from "./done-mark";

const DIALOG_TIMEOUT_MS = 30_000;

type SettingMessages = Record<"title" | "save", MessageDescriptor>;

/** The settings of one file, each in its own dialog under File settings in the file's menu. */
const FILE_SETTINGS = {
  importFilters: {
    menuItem: projectFileTreeContextMenuMessages.importSettings,
    messages: projectFileImportSettingsDialogMessages,
  },
  segmentation: {
    menuItem: projectFileTreeContextMenuMessages.segmentationSettings,
    messages: projectFileSegmentationDialogMessages,
  },
  placeholderFormat: {
    menuItem: projectFileTreeContextMenuMessages.messageFormatSettings,
    messages: projectFileMessageFormatDialogMessages,
  },
} satisfies Record<string, { menuItem: MessageDescriptor; messages: SettingMessages }>;

export type FileSetting = keyof typeof FILE_SETTINGS;

/**
 * Opens the Files page and one of a file's settings, and waits until its dialog has loaded. The
 * file is the one on `main`, or on the version branch named here.
 */
export async function openFileSetting(
  page: Page,
  project: NativeProjectFixture,
  sourcePath: string,
  setting: FileSetting,
  branch?: string,
) {
  const { menuItem, messages } = FILE_SETTINGS[setting];
  await openFilesPage(page, project, sourcePath, branch);
  await chooseFileAction(page, sourcePath, projectFileTreeContextMenuMessages.fileSettings);
  await fileMenuItem(page, menuItem).click();
  const dialog = page.getByRole("dialog", { name: uiText(messages.title) });
  // The fields come after the saved settings; until then the dialog has none.
  await dialog
    .getByRole("checkbox")
    .or(dialog.getByRole("textbox"))
    .or(dialog.getByRole("combobox"))
    .first()
    .waitFor({ state: "visible", timeout: DIALOG_TIMEOUT_MS });
  return dialog;
}

/** The Save button of a file setting's dialog. */
export function saveSettingButton(dialog: Locator, setting: FileSetting) {
  return dialog.getByRole("button", {
    name: uiText(FILE_SETTINGS[setting].messages.save),
    exact: true,
  });
}

/** Chooses how long strings are split in the open segmentation dialog. */
export async function chooseSplit(dialog: Locator, option: MessageDescriptor) {
  await dialog
    .getByRole("combobox", { name: uiText(projectFileSegmentationDialogMessages.rulesLabel) })
    .click();
  // The row goes on with a line that explains it.
  await dialog
    .page()
    .getByRole("option", { name: uiText(option) })
    .click();
}

/** Adds the column of a target language, such as D, in the open import filters of a spreadsheet. */
export async function addTargetColumn(dialog: Locator, locale: string, column: string) {
  await chooseProperty(
    dialog,
    uiText(projectFileImportSettingsDialogMessages.excelTargetsLabel),
    locale,
  );
  await dialog
    .getByRole("textbox", {
      name: uiText(projectFileImportSettingsDialogMessages.targetColumn, {
        language: languageNameText(locale),
      }),
      exact: true,
    })
    .fill(column);
}

/** Saves a file setting's dialog and waits for the app to say so. */
export async function saveFileSetting(dialog: Locator, setting: FileSetting) {
  const page = dialog.page();
  await saveSettingButton(dialog, setting).click();
  await waitForDone(page, doneMarkMessages.saved);
  await dialog.waitFor({ state: "hidden", timeout: DIALOG_TIMEOUT_MS });
}

/**
 * What is saved for a file on `main`, or on the version branch named here: its settings, and which
 * version of it the strings were read from.
 */
export async function readFileSettings(projectId: string, sourcePath: string, branch = "main") {
  const [file] = await db
    .select({
      importSettings: schema.repositorySourceFiles.importSettings,
      segmentation: schema.repositorySourceFiles.segmentationSettings,
      messageFormat: schema.repositorySourceFiles.messageFormat,
      placeholderPatterns: schema.repositorySourceFiles.placeholderPatterns,
    })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.projectId, projectId),
        eq(schema.repositorySourceFiles.sourcePath, sourcePath),
        eq(schema.repositorySourceFiles.branchName, branch),
      ),
    );
  if (!file) {
    throw new Error(`The project has no file ${sourcePath}`);
  }
  return file;
}

/** Every string of one file with its translation, by key, hidden strings included. */
export async function readFileStrings(
  projectId: string,
  sourcePath: string,
  targetLocale = "fr-FR",
  branch = "main",
) {
  const rows = await db
    .select({
      id: schema.projectTranslationKeys.id,
      key: schema.projectTranslationKeys.key,
      sourceText: schema.projectTranslationKeys.sourceText,
      context: schema.projectTranslationKeys.context,
      maxLength: schema.projectTranslationKeys.maxLength,
      isHidden: schema.projectTranslationKeys.isHidden,
      text: schema.projectTranslations.text,
      status: schema.projectTranslations.status,
    })
    .from(schema.projectTranslationKeys)
    .innerJoin(
      schema.repositorySourceFiles,
      eq(schema.repositorySourceFiles.id, schema.projectTranslationKeys.repositorySourceFileId),
    )
    .leftJoin(
      schema.projectTranslations,
      and(
        eq(schema.projectTranslations.translationKeyId, schema.projectTranslationKeys.id),
        eq(schema.projectTranslations.targetLocale, targetLocale),
      ),
    )
    .where(
      and(
        eq(schema.projectTranslationKeys.projectId, projectId),
        eq(schema.repositorySourceFiles.sourcePath, sourcePath),
        eq(schema.repositorySourceFiles.branchName, branch),
      ),
    )
    .orderBy(schema.projectTranslationKeys.position);
  return Object.fromEntries(rows.map(({ key, ...string }) => [key, string]));
}

/** The source texts of the strings of a file that the editor shows, in file order. */
export async function readVisibleSourceTexts(projectId: string, sourcePath: string) {
  return Object.values(await readFileStrings(projectId, sourcePath))
    .filter((string) => !string.isHidden)
    .map((string) => string.sourceText);
}

/**
 * Sends a settings change to the app's API as the person signed in to `page`, without the page, and
 * checks that it is refused with 403.
 */
export async function expectSettingsChangeForbidden(
  page: Page,
  project: NativeProjectFixture,
  method: "PATCH" | "PUT",
  route: string,
  data: Record<string, unknown>,
) {
  const response = await page.request.fetch(
    e2eUrl(`/api/orgs/${project.organizationSlug}/projects/${project.projectId}/${route}`),
    { method, data },
  );
  expect(response.status(), `${method} ${route}: ${await response.text()}`).toBe(403);
}
