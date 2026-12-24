"use client";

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
import { defineMessages } from "react-intl";

export const projectFilesPageContentMessages = defineMessages({
  sectionTitle: {
    defaultMessage: "Files",
    id: "kvA8//3BBl",
    description: "Section title for the project files page",
  },
  addFiles: {
    defaultMessage: "Add files",
    id: "Zh1+GZ3Hje",
    description: "Button to choose source files for upload",
  },
  importTranslations: {
    defaultMessage: "Import translations",
    id: "vEbPV7+gns",
    description: "Toolbar button that opens the dialog for importing translated files",
  },
  bilingualBadge: {
    defaultMessage: "Bilingual · {source} → {target}",
    id: "4UY5GiLH78",
    description:
      "Badge on a picked XLIFF file that already carries translations. {source} and {target} are the locales the file names",
  },
  bilingualAlsoImport: {
    defaultMessage: "Also import the {locale} translations",
    id: "LsfCnA8Jav",
    description: "Checkbox that imports a bilingual file's translations along with its source",
  },
  bilingualAlsoImportHelp: {
    defaultMessage:
      "{translated, number} of {total, number} units are translated. Empty targets are skipped.",
    id: "1d5p/VMJA4",
    description: "Help under the bilingual import checkbox",
  },
  bilingualLocaleMissing: {
    defaultMessage:
      "{count, plural, one {{locale} isn't a target locale of this project, so only the source is uploaded. Add it in project settings to import translations.} other {{locale} aren't target locales of this project, so only the source is uploaded. Add them in project settings to import translations.}}",
    id: "Xr6vM4uiCp",
    description:
      "Shown on a bilingual file whose target locales the project does not translate into. {locale} lists the locales from the file, {count} how many",
  },
  bilingualLocaleUnknown: {
    defaultMessage:
      "This file doesn't name its target locale. After uploading, use Import translations to choose one.",
    id: "WJfywsEm7X",
    description: "Shown on a bilingual XLIFF file that has translations but no target locale",
  },
  bilingualLocalesSkipped: {
    defaultMessage:
      "{locales} {count, plural, one {isn't a target locale, so it's} other {aren't target locales, so they're}} skipped.",
    id: "EkgcvdL6P0",
    description:
      "Follows the bilingual import help when some locales in the file are not project target locales. {locales} lists them",
  },
  bilingualWrongSource: {
    defaultMessage:
      "This file's source language is {fileLocale}, but this project translates from {projectLocale}. Remove it, or upload it to a project with that source language.",
    id: "eqOmICg2+a",
    description:
      "Shown on a picked bilingual file whose source language is not the project's, which blocks the upload. {fileLocale} and {projectLocale} are locale codes",
  },
  catalogBadge: {
    defaultMessage: "String Catalog · {source} → {count, plural, one {# locale} other {# locales}}",
    id: "GUl9962HVy",
    description:
      "Badge on a picked .xcstrings file that already carries translations. {source} is its source language, {count} how many locales it translates",
  },
  catalogAlsoImport: {
    defaultMessage: "Also import translations for {locales}",
    id: "piXpCuggpA",
    description:
      "Checkbox that imports a String Catalog's translations along with its source. {locales} lists the project locales it translates",
  },
  catalogAlsoImportHelp: {
    defaultMessage: "{details}. Empty strings are skipped.",
    id: "KcFRn7ISfg",
    description:
      "Help under the String Catalog import checkbox. {details} lists each locale with its translated count",
  },
  catalogLocaleProgress: {
    defaultMessage: "{locale} {translated, number} of {total, number}",
    id: "AZGIKMXV8R",
    description:
      "One locale's translated string count in a String Catalog, such as fr-FR 120 of 150",
  },
  keepApprovedTranslations: {
    defaultMessage: "Keep translations approved",
    id: "NJW4T3bL57",
    description:
      "Upload checkbox that keeps approved translations approved when source text changes",
  },
  deleteMissingKeys: {
    defaultMessage: "Delete strings missing from this upload",
    id: "8QKMGE3icJ",
    description:
      "Upload checkbox that deletes the strings an uploaded file no longer has, with their translations",
  },
  deleteMissingKeysHelp: {
    defaultMessage:
      "Deletes them with their translations, history and comments. You can't undo this. Left off, they're hidden and come back with their translations if a later upload has them.",
    id: "0jvIpPGHRS",
    description: "Help text under the upload checkbox that deletes strings missing from the upload",
  },
  keepApprovedTranslationsHelp: {
    defaultMessage:
      "For typo or punctuation fixes. Leave it off when the meaning changed, so changed strings go back to review.",
    id: "awzg52dTuv",
    description: "Help text under the upload checkbox that keeps approved translations approved",
  },
  readyToUpload: {
    defaultMessage: "Ready to upload",
    id: "DPeiBFpfQD",
    description: "Title of the pending file upload section",
  },
  filesSelected: {
    defaultMessage:
      "{count, plural, one {# file selected (max {max}).} other {# files selected (max {max}).}}",
    id: "eETDpPUyD4",
    description: "Count of files staged for upload with the maximum allowed",
  },
  uploadProgress: {
    defaultMessage: "Uploading files",
    id: "yTQlUyNu6m",
    description: "Label beside the count and bar while several files upload",
  },
  uploading: {
    defaultMessage: "Uploading…",
    id: "q3g6c65hVD",
    description: "Upload button label while files are uploading",
  },
  upload: {
    defaultMessage: "Upload",
    id: "0K98KjAVAs",
    description: "Button to upload the staged source files",
  },
  remove: {
    defaultMessage: "Remove",
    id: "pMpF//U8ui",
    description: "Button to remove a staged file from the upload list",
  },
  projectFilesTitle: {
    defaultMessage: "Project files",
    id: "gXiv06K7yv",
    description: "Title of the project files list section",
  },
  loading: {
    defaultMessage: "Loading…",
    id: "fmoDfLltk/",
    description: "Short loading status under the project files list title",
  },
  couldNotLoad: {
    defaultMessage: "Couldn't load files",
    id: "YOR54Yk2C7",
    description: "Status under the project files list title when loading fails",
  },
  fileCount: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "RjFpl2Iinv",
    description: "Count of project files in the list header",
  },
  loadingFiles: {
    defaultMessage: "Loading files…",
    id: "e8ygO/tdr3",
    description: "Loading state body while project files are fetched",
  },
  noFilesYet: {
    defaultMessage: "No files yet",
    id: "0DSwLmDrDB",
    description: "Empty-state title when the project has no files",
  },
  noProviderFiles: {
    defaultMessage: "No provider files were found for this project.",
    id: "rh4QHX9qYb",
    description: "Empty-state description for provider projects with no files",
  },
  noNativeFiles: {
    defaultMessage:
      "Use Add files above to upload JSON, YAML, XLIFF, PO, Qt TS, images, Office files, and other supported formats.",
    id: "fBUXcsxgXO",
    description: "Empty-state description for native projects with no uploaded files",
  },
  branchNotFoundTitle: {
    defaultMessage: "Branch not found",
    id: "UhfJUXvBj9",
    description: "Title on the project files page when the branch in the link does not exist",
  },
  branchNotFoundDescription: {
    defaultMessage:
      "This project has no branch named “{branch}”. It may have been merged, renamed, or deleted.",
    id: "o/iHN1210F",
    description: "Description on the project files page when the branch in the link does not exist",
  },
  viewDefaultBranch: {
    defaultMessage: "View {branch}",
    id: "/OVelg95+D",
    description:
      "Button that opens the project files of the default branch when the requested branch does not exist",
  },
  filesFailedToLoad: {
    defaultMessage: "Couldn't load files.",
    id: "HCFyGKWRFA",
    description: "Error title when the project files list fails to load",
  },
  loadFailedFallback: {
    defaultMessage: "Couldn't load files.",
    id: "iyb1WfnTtv",
    description: "Fallback error when project files fail without a detailed message",
  },
  uploadFileFailed: {
    defaultMessage: "Couldn't upload {sourcePath}",
    id: "JRe8xKtZnD",
    description: "Fallback API error when a specific source file upload fails",
  },
  uploadFileFailedWithReason: {
    defaultMessage: "Couldn't upload {sourcePath}: {reason}",
    id: "L5m7OewQDl",
    description:
      "Error toast when the server refuses a file. {sourcePath} is the file, {reason} is why, such as Unsupported source file",
  },
  uploadSuccess: {
    defaultMessage: "{count, plural, one {File uploaded} other {# files uploaded}}",
    id: "eJpbr2p2dc",
    description: "Toast after source files upload successfully",
  },
  uploadPartial: {
    defaultMessage:
      "{succeeded} of {total} files uploaded. The rest are still in the list. {reason}",
    id: "EJz+nLUidn",
    description:
      "Toast when some of several files did not upload. {reason} is a sentence naming the first file that failed and why",
  },
  uploadNone: {
    defaultMessage:
      "{count, plural, one {# file wasn't uploaded.} other {# files weren't uploaded.}} {reason}",
    id: "ZaWizy6Xq0",
    description:
      "Toast when none of several files uploaded. {reason} is a sentence naming the first file that failed and why",
  },
  uploadStopped: {
    defaultMessage:
      "Upload stopped. {succeeded} of {total} files uploaded. The rest are still in the list.",
    id: "gGgcXvYRWd",
    description: "Toast after the person stops an upload of several files part way",
  },
  uploadFailed: {
    defaultMessage: "Couldn't upload files",
    id: "NO4ulKlDxo",
    description: "Fallback toast when source file upload fails",
  },
  cannotOpenContentEditor: {
    defaultMessage: "This file can’t be opened in the Content Editor.",
    id: "+f0xDGLORc",
    description: "Toast when a selected file cannot open in the Content Editor",
  },
  noTargetLocale: {
    defaultMessage: "No target locale is available for this file.",
    id: "zVQz/HoyEL",
    description: "Toast or hint when a file has no usable target locale for CAT",
  },
  localeFallbackToast: {
    defaultMessage:
      "{requestedLocale} is not a target locale for this file. Opening {targetLocale} instead.",
    id: "G2WzhHiN3d",
    description: "Warning toast when CAT opens a fallback target locale",
  },
  localeFallbackHint: {
    defaultMessage:
      "{requestedLocale} is not a target locale for this file. Double-click a file or use Open Editor to edit {targetLocale}.",
    id: "pWLMdEuyPH",
    description: "Hint when the requested locale is unavailable and a fallback will be used",
  },
  openContentEditorHint: {
    defaultMessage: "Double-click a file or use Open Editor to edit {targetLocale}.",
    id: "Ik3lLiqJti",
    description: "Hint explaining how to open the selected file in the Content Editor",
  },
  openFileFailed: {
    defaultMessage: "Couldn't open {filename}",
    id: "+9SAFskm7+",
    description:
      "Title of the message when a file cannot be opened in the Content Editor. The reason follows it.",
  },
});
