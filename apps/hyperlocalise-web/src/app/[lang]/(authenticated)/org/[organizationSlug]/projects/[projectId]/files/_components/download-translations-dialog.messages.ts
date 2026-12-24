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

export const downloadTranslationsDialogMessages = defineMessages({
  title: {
    defaultMessage: "Download translations",
    id: "jLj2gSiaUS",
    description: "Title of the download translations dialog",
  },
  description: {
    defaultMessage: "Choose source files and a target locale to export translated content.",
    id: "GomMnQmb4q",
    description: "Description of the download translations dialog",
  },
  noSourceFiles: {
    defaultMessage: "No source files are available to download.",
    id: "IKqMePX2fP",
    description: "Empty state when there are no source files to download",
  },
  noTargetLocales: {
    defaultMessage: "Add target locales in project settings before downloading translations.",
    id: "v2bCyXiSqg",
    description: "Hint when the project has no target locales for download",
  },
  sourceFilesLabel: {
    defaultMessage: "Source files",
    id: "eKl5zUCITU",
    description: "Label for the source files checklist in the download dialog",
  },
  targetLocaleLabel: {
    defaultMessage: "Target locale",
    id: "XqfvXT5zJ1",
    description: "Label for the target locale radio list in the download dialog",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "mPLVbw9Dvq",
    description: "Cancel button in the download translations dialog footer",
  },
  download: {
    defaultMessage: "Download",
    id: "alKFWoCQYb",
    description: "Submit button in the download translations dialog footer",
  },
  selectLocale: {
    defaultMessage: "Select a target locale.",
    id: "3f7/j1QWK0",
    description: "Toast when download is attempted without a target locale",
  },
  selectSourceFile: {
    defaultMessage: "Select at least one source file.",
    id: "/TETuqYPDH",
    description: "Toast when download is attempted without selecting source files",
  },
  downloadSuccess: {
    defaultMessage:
      "{count, plural, one {Translation file downloaded.} other {# translation files downloaded.}}",
    id: "lH4tr3c/1j",
    description: "Toast after translation files download successfully",
  },
  downloadFailed: {
    defaultMessage: "Failed to download translations",
    id: "u9Z5lV8isJ",
    description: "Fallback toast when downloading translations fails",
  },
  downloadFileFailed: {
    defaultMessage: "Failed to download {sourcePath}",
    id: "9hJA/KTyJf",
    description: "Fallback API error when a specific translation file fails to download",
  },
  allLocales: {
    defaultMessage: "All target locales",
    id: "kB9RxeOy0c",
    description: "Option in the download dialog that downloads every target locale as one zip",
  },
  optionsLabel: {
    defaultMessage: "Export options",
    id: "jdiSGHuVem",
    description: "Label for the export options in the download translations dialog",
  },
  approvedOnly: {
    defaultMessage: "Approved translations only",
    id: "nHBg8n7axN",
    description: "Download option that exports only approved translations",
  },
  deliveryApprovedHint: {
    defaultMessage:
      "This project delivers approved translations only. Other strings count as untranslated.",
    id: "FnNv0xVHdC",
    description: "Why the approved-only download option is fixed: the project requires approval",
  },
  deliveryOneReviewHint: {
    defaultMessage:
      "This project delivers a translation once it is approved and one review task is finished. Other strings count as untranslated.",
    id: "0C/sMt13RU",
    description: "Why the approved-only download option is fixed: the project requires one review",
  },
  deliveryTwoReviewsHint: {
    defaultMessage:
      "This project delivers a translation once it is approved and two people have finished a review task. Other strings count as untranslated.",
    id: "sCYgL0ynNE",
    description: "Why the approved-only download option is fixed: the project requires two reviews",
  },
  skipUntranslatedStrings: {
    defaultMessage: "Leave out untranslated strings (JSON and YAML)",
    id: "R3LGW0E72R",
    description: "Download option that removes untranslated strings instead of keeping source text",
  },
  skipUntranslatedFiles: {
    defaultMessage: "Skip files with no translations",
    id: "JPOByUxd9E",
    description: "Download option that leaves out files with no translated strings",
  },
  zipHint: {
    defaultMessage: "Several files or all locales download as one zip.",
    id: "Rk5NB3qxpI",
    description: "Hint in the download dialog that multi-file downloads are zipped",
  },
  buildFailed: {
    defaultMessage: "The zip could not be built. Try again.",
    id: "Yw1O7f3fsL",
    description: "Toast when building a zip of translations fails",
  },
  buildSuccess: {
    defaultMessage:
      "{count, plural, one {Downloaded a zip with # file.} other {Downloaded a zip with # files.}}",
    id: "4S4dnR8scE",
    description: "Toast after a zip of translations downloads",
  },
  buildIncomplete: {
    defaultMessage:
      "{count, plural, one {# file was left out of the zip because it has no translations or could not be written.} other {# files were left out of the zip because they have no translations or could not be written.}}",
    id: "tCY+cc89GI",
    description: "Warning after a zip downloads when some files were skipped or failed",
  },
  buildLeftOutFile: {
    defaultMessage: "{sourcePath} ({locale})",
    id: "DFoZHPKqgO",
    description:
      "A file and target locale left out of a downloaded zip, in the warning toast's list",
  },
  buildLeftOutMore: {
    defaultMessage: "{count, plural, one {and # more} other {and # more}}",
    id: "dfi6gpLIHP",
    description:
      "End of the warning toast's list of files left out of a zip, when it is too long to show in full",
  },
  buildEmpty: {
    defaultMessage: "None of the chosen files have translations to download.",
    id: "CjNqMhOk1R",
    description: "Toast when a zip build has no files because none were translated",
  },
});
