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

export const filesToUploadMessages = defineMessages({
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
      "{count, plural, one {{locale} isn't a target language of this project, so only the source is uploaded. Add it in project settings to import translations.} other {{locale} aren't target languages of this project, so only the source is uploaded. Add them in project settings to import translations.}}",
    id: "VQLITOJ5hz",
    description:
      "Shown on a bilingual file whose target locales the project does not translate into. {locale} lists the locales from the file, {count} how many",
  },
  bilingualLocaleUnknown: {
    defaultMessage:
      "This file doesn't name its target language. After uploading, use Import translations to choose one.",
    id: "YCi6UJOON4",
    description: "Shown on a bilingual XLIFF file that has translations but no target locale",
  },
  bilingualLocalesSkipped: {
    defaultMessage:
      "{locales} {count, plural, one {isn't a target language, so it's} other {aren't target languages, so they're}} skipped.",
    id: "XgydKY5+n/",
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
    defaultMessage:
      "String Catalog · {source} → {count, plural, one {# language} other {# languages}}",
    id: "wedzd2/hQF",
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
  keepApprovedTranslationsHelp: {
    defaultMessage:
      "For typo or punctuation fixes. Leave it off when the meaning changed, so changed strings go back to review.",
    id: "awzg52dTuv",
    description: "Help text under the upload checkbox that keeps approved translations approved",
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
    defaultMessage: "{count, plural, one {Uploading # file} other {Uploading # files}}",
    id: "uhpBpEWH43",
    description: "Label beside the sizes, the percent and the bar while files upload",
  },
  finishing: {
    defaultMessage: "Finishing the upload",
    id: "QVI+j0qMnF",
    description: "Label once every byte was sent and the server still has to save the files",
  },
  fileWaiting: {
    defaultMessage: "{size} · Waiting",
    id: "MpNxr5ngqU",
    description: "Under a file that waits for the files before it to upload",
  },
  fileSending: {
    defaultMessage: "{sent} of {size} · {percent}",
    id: "HCWk6drc2Q",
    description: "Under a file while it uploads, such as 7.5 MB of 11 MB · 68%",
  },
  fileFinishing: {
    defaultMessage: "{size} · Finishing",
    id: "bVf79KeATd",
    description: "Under a file that was sent in full, while the server saves it",
  },
  fileUploaded: {
    defaultMessage: "{size} · Uploaded",
    id: "r8OOg2ypY6",
    description: "Under a file that uploaded, while the files after it still do",
  },
  fileFailed: {
    defaultMessage: "Couldn't upload",
    id: "AWcgdlLDsp",
    description: "Under a file that failed to upload, when there is no reason to show",
  },
  fileFailedWithReason: {
    defaultMessage: "Couldn't upload: {reason}",
    id: "ut6b/Tquvi",
    description:
      "Under a file that failed to upload. {reason} is why, from the server, such as The file is empty",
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
});
