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
"use client";

import { defineMessages } from "react-intl";

export const importTranslationsDialogMessages = defineMessages({
  title: {
    defaultMessage: "Import translations",
    id: "P8KTrbj6Tz",
    description: "Title of the import translations dialog",
  },
  description: {
    defaultMessage: "Upload translated files. Keys are matched to the source file.",
    id: "K1BSw5q5xo",
    description: "Description of the import translations dialog",
  },
  noTargetLocales: {
    defaultMessage: "Add target locales in project settings before importing translations.",
    id: "qGyBLDEXmx",
    description: "Shown in the import dialog when the project has no target locales",
  },
  noSourceFiles: {
    defaultMessage: "Add a source file before importing its translations.",
    id: "1y8stUMXYO",
    description: "Shown in the import dialog when the project has no source files to match",
  },
  dropzone: {
    defaultMessage: "Drop files or <choose>choose files</choose>",
    id: "M5LY0iL3nL",
    description:
      "Drop area in the import translations dialog. <choose> wraps the button that opens the file picker",
  },
  dropzoneActive: {
    defaultMessage: "Drop to add",
    id: "GB6BSfC/1J",
    description: "Drop area text while files are dragged over it",
  },
  removeFile: {
    defaultMessage: "Remove {filename}",
    id: "FeGX7BabZc",
    description: "Accessible label of the button that removes a file from the import list",
  },
  sourceFileLabel: {
    defaultMessage: "Source file",
    id: "zqDK72D1PI",
    description:
      "Accessible label of the select that picks which source file a translation belongs to",
  },
  chooseSourceFile: {
    defaultMessage: "Choose a source file",
    id: "LBjFq15UFX",
    description: "Placeholder of the source file select when no source file matched",
  },
  targetLocaleLabel: {
    defaultMessage: "Target locale",
    id: "jcrH8PK7xS",
    description: "Accessible label of the target locale select for one import file",
  },
  chooseLocale: {
    defaultMessage: "Choose a locale",
    id: "XxOzGSZfRZ",
    description: "Placeholder of the target locale select when no locale was found in the file",
  },
  localeFromFile: {
    defaultMessage: "{locale} · from file",
    id: "GpD0A+xU3l",
    description:
      "Target locale select value when the locale was read from the file. {locale} is the locale code",
  },
  localeNotInProject: {
    defaultMessage:
      "{locale} {count, plural, one {isn't a target locale} other {aren't target locales}}. Choose one.",
    id: "VSgGcyCUYv",
    description:
      "Warning when a file names locales the project does not translate into. {locale} lists the locales from the file, {count} how many",
  },
  stringsTranslated: {
    defaultMessage: "{translated, number} of {total, number} strings translated",
    id: "5EuBLuAe+6",
    description: "How many strings of a String Catalog carry a translation in this row's locale",
  },
  formatMismatch: {
    defaultMessage: "Upload a {format} file or an XLIFF file for this source file.",
    id: "TMzPcKK2V4",
    description:
      "Error when a translated file's format cannot import into the chosen source file. {format} is the source file extension, such as .json",
  },
  fixFormatFirst: {
    defaultMessage: "Some files can't import into the source file you chose.",
    id: "F/6Arqp5F+",
    description: "Inline error when Import is pressed while a row has a format mismatch",
  },
  unitsTranslated: {
    defaultMessage: "{translated, number} of {total, number} units translated",
    id: "oNz0Z5CJKk",
    description: "How many units of a bilingual XLIFF file already carry a translation",
  },
  importAsLabel: {
    defaultMessage: "Import as",
    id: "CkzJ46WuI5",
    description: "Label of the control that picks the status imported translations take",
  },
  statusApproved: {
    defaultMessage: "Approved",
    id: "f+aX1sx5sP",
    description: "Option to import translations as approved",
  },
  statusTranslated: {
    defaultMessage: "Translated",
    id: "xN5eRC7ipk",
    description: "Option to import translations as translated, so they still need review",
  },
  statusApprovedHelp: {
    defaultMessage: "Approved translations are ready to download.",
    id: "LSloL5oS0G",
    description: "Help text under the import status control when Approved is picked",
  },
  statusTranslatedHelp: {
    defaultMessage: "Translated strings still need review in the Content Editor.",
    id: "VH4h83wlBX",
    description: "Help text under the import status control when Translated is picked",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "XzCAhLx62S",
    description: "Closes the import translations dialog without importing",
  },
  importFiles: {
    defaultMessage: "{count, plural, =0 {Import} one {Import file} other {Import # files}}",
    id: "ILLhkG4cbg",
    description: "Starts importing the listed translation files. {count} is how many",
  },
  fixRowsFirst: {
    defaultMessage: "Choose a source file and a target locale for each file.",
    id: "b9SUUbCSr9",
    description: "Inline error when a listed file is missing its source file or target locale",
  },
  addFileFirst: {
    defaultMessage: "Add a translated file to import.",
    id: "FIt4eaikXg",
    description: "Inline error when Import is pressed with no files listed",
  },
  importFailed: {
    defaultMessage: "Couldn't start the import. Try again.",
    id: "OtHoHODwSx",
    description: "Shown for one file when its import could not be started",
  },
  resultsTitleWorking: {
    defaultMessage: "Importing translations",
    id: "YWu3dyjdeY",
    description: "Title of the import dialog while imports are still running",
  },
  resultsTitleDone: {
    defaultMessage: "Translations imported",
    id: "AuDvdjdWQI",
    description: "Title of the import dialog once every import finished",
  },
  resultsTitleFailed: {
    defaultMessage: "Some imports didn't finish",
    id: "AoxtpKAk4T",
    description: "Title of the import dialog when at least one import failed",
  },
  waitingForSource: {
    defaultMessage: "Reading the source file…",
    id: "m2blG6jQZC",
    description: "Import row status while the uploaded source file is still being read",
  },
  importing: {
    defaultMessage: "Importing…",
    id: "QXephha9hX",
    description: "Import row status while translations are being imported",
  },
  importedCount: {
    defaultMessage: "{count, number} imported",
    id: "f19014LSal",
    description: "Number of translations an import saved",
  },
  emptyCount: {
    defaultMessage: "{count, number} empty, skipped",
    id: "7mk/WTtE6u",
    description: "Number of units an import skipped because they had no translation",
  },
  unmatchedCount: {
    defaultMessage: "{count, number} no match",
    id: "1omeAeCqti",
    description: "Number of units an import skipped because their key is not in the source file",
  },
  failedSourceIngest: {
    defaultMessage: "The source file couldn't be read, so nothing was imported.",
    id: "O1QOqGJcSm",
    description: "Import row error when the source file failed to ingest",
  },
  failedSourceTimeout: {
    defaultMessage: "The source file took too long to read. Import this file again.",
    id: "OU8fBJwEsj",
    description: "Import row error when the source file was not ready in time",
  },
  failedImport: {
    defaultMessage: "The file couldn't be imported. Check that it matches the source file.",
    id: "ZnT0J4K4dA",
    description: "Import row error when the import itself failed",
  },
  openInEditor: {
    defaultMessage: "Open in editor",
    id: "d/kJ5CSZD/",
    description: "Link that opens an imported file in the Content Editor for its locale",
  },
  closeWhileWorking: {
    defaultMessage: "You can close this. A notice appears when the import finishes.",
    id: "IonU5Wu5GQ",
    description: "Hint in the import dialog while imports are still running",
  },
  done: {
    defaultMessage: "Done",
    id: "UfoOEVtq8y",
    description: "Closes the import dialog after imports finished",
  },
  close: {
    defaultMessage: "Close",
    id: "RWwt+wNllz",
    description: "Closes the import dialog while imports keep running",
  },
  notifyImported: {
    defaultMessage:
      "{count, plural, one {Imported # translation} other {Imported # translations}} into {locale} for {filename}",
    id: "Y7LalP4Vpz",
    description:
      "Notice when an import finishes after its dialog closed. {count} saved translations, {locale} the locale, {filename} the source file name",
  },
  notifyFailed: {
    defaultMessage: "Couldn't import {locale} translations for {filename}",
    id: "QEPhyQWQ0e",
    description: "Notice when an import fails after its dialog closed",
  },
});
