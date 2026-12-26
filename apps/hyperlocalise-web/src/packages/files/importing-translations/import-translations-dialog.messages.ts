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
    defaultMessage: "Adds translated files and matches their keys to the source files.",
    id: "nkSv/xWYwM",
    description: "Read out to screen readers when the import translations dialog opens",
  },
  dropMoreFiles: {
    defaultMessage: "Drop more files here",
    id: "0s8jG+yBV1",
    description: "Title of the drop area in the import translations dialog once it has files",
  },
  fileTypes: {
    defaultMessage: "JSON, XLIFF, PO, CSV, Excel and more, up to {count, number} at a time",
    id: "5G20IF/uGb",
    description:
      "Hint in the drop area of the import translations dialog. {count} is how many files fit",
  },
  filesLabel: {
    defaultMessage: "Files to import",
    id: "KGrVmiUQ+F",
    description: "Name of the list of picked files, for screen readers",
  },
  searchSourceFile: {
    defaultMessage: "Find a source file…",
    id: "o1EbUy/MZg",
    description: "Placeholder of the search field above the list of source files",
  },
  needsBoth: {
    defaultMessage: "No source file matches, and the file doesn't say its language. Choose both.",
    id: "+iT9gBuYqG",
    description: "Error below a picked file that needs a source file and a target locale",
  },
  needsSourceFile: {
    defaultMessage: "No source file matches. Choose one.",
    id: "Oq8C8mEXNS",
    description: "Error below a picked file whose source file could not be guessed",
  },
  needsLocale: {
    defaultMessage: "The file doesn't say its language. Choose one.",
    id: "4+LHyEYxkH",
    description: "Error below a picked file whose target locale could not be guessed",
  },
  localeNotInProject: {
    defaultMessage:
      "{locale} {count, plural, one {isn't a target language} other {aren't target languages}}. Choose one.",
    id: "6t1aOi9nJs",
    description:
      "Error below a picked file that names locales the project does not translate into. {locale} lists the locales from the file, {count} how many",
  },
  filesNeedChoice: {
    defaultMessage: "Files that need a choice: {count, number} of {total, number}",
    id: "DUJt9v4EJ/",
    description:
      "Beside the disabled Import button: how many of the picked files can't be imported yet",
  },
  noTargetLocales: {
    defaultMessage: "Add target languages in project settings before importing translations.",
    id: "pn0lvrjwtd",
    description: "Shown in the import dialog when the project has no target locales",
  },
  noSourceFiles: {
    defaultMessage: "Add a source file before importing its translations.",
    id: "1y8stUMXYO",
    description: "Shown in the import dialog when the project has no source files to match",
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
    defaultMessage: "Target language",
    id: "lgV1FwEMv8",
    description: "Accessible label of the target locale select for one import file",
  },
  chooseLocale: {
    defaultMessage: "Choose a language",
    id: "Y4u7MGtWlu",
    description: "Placeholder of the target locale select when no locale was found in the file",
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
  unitsTranslated: {
    defaultMessage: "{translated, number} of {total, number} units translated",
    id: "oNz0Z5CJKk",
    description: "How many units of a bilingual XLIFF file already carry a translation",
  },
  importFiles: {
    defaultMessage: "{count, plural, =0 {Import} one {Import file} other {Import # files}}",
    id: "ILLhkG4cbg",
    description: "Starts importing the listed translation files. {count} is how many",
  },
  startingImports: {
    defaultMessage: "Uploading translations",
    id: "zXA593hLUs",
    description:
      "Label beside a count and bar while each translated file, or each locale of a String Catalog, is sent for import",
  },
  importStopped: {
    defaultMessage: "Not imported. You stopped before this one.",
    id: "xiE9Dk53/D",
    description: "Reason on an import the person stopped before it was sent",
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
  unchangedCount: {
    defaultMessage: "{count, number} unchanged, status kept",
    id: "m8M5STxHul",
    description:
      "Number of rows an import left as they were because their text matched the current translation",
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
  protectedCount: {
    defaultMessage: "{count, number} left alone (locked, hidden, approved or same as source)",
    id: "wtPnTJl4LS",
    description:
      "Number of units an import skipped to protect them: locked, hidden, already approved, or equal to the source text",
  },
  qaMustFixCount: {
    defaultMessage: "{count, number} not saved: they fail a QA check the project requires fixing",
    id: "G2H9nqj8o0",
    description:
      "Number of units an import did not save because their translation fails a QA check the project marks must fix",
  },
  failedSourceIngest: {
    defaultMessage: "Couldn't read the source file, so nothing was imported.",
    id: "6ALNY2yfNK",
    description: "Import row error when the source file failed to ingest",
  },
  failedSourceTimeout: {
    defaultMessage: "The source file took too long to read. Import this file again.",
    id: "OU8fBJwEsj",
    description: "Import row error when the source file was not ready in time",
  },
  failedNotUtf8: {
    defaultMessage:
      "The file isn't saved as UTF-8, so nothing was imported. Save it as UTF-8 (in Excel, as “CSV UTF-8”) and import it again.",
    id: "iHUxog3EEi",
    description: "Import row error when the file is saved in an encoding other than UTF-8",
  },
  failedImport: {
    defaultMessage: "Couldn't import the file. Check that it matches the source file.",
    id: "3IbGu+RTF/",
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
