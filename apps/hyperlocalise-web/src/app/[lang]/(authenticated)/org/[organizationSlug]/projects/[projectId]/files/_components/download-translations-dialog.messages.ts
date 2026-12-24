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
    defaultMessage: "Add target locales in project settings to download translations.",
    id: "pnn0+z//wD",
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
  deliveryHint: {
    defaultMessage: "Set by this project. Other strings count as untranslated.",
    id: "YvlnGg4tak",
    description:
      "Why the approved-only download option is fixed. Badges above it say what a translation needs, such as approval and two reviewers",
  },
  deliveryUnknown: {
    defaultMessage: "Couldn't check what this project delivers. Some strings may be left out.",
    id: "ZQrPmPx/4C",
    description:
      "Warning in the download dialog when the project's delivery setting could not be loaded",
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
  pseudo: {
    defaultMessage: "Pseudo-translation",
    id: "IK6wcKAqjQ",
    description:
      "Option in the download dialog's language list: files with made-up accented text for testing layouts",
  },
  pseudoDescription: {
    defaultMessage: "Changed source text, to test layouts before you translate.",
    id: "K4bcxNxJYK",
    description: "Explains the pseudo-translation option in the download dialog",
  },
  pseudoLocaleLabel: {
    defaultMessage: "Pseudo-locale",
    id: "kqf5hVOr/2",
    description:
      "Label of the choice between made-up locales such as en-XA, which change text in different ways",
  },
  pseudoAccents: {
    defaultMessage: "Accented letters: {example}",
    id: "FhgUxAFlyx",
    description: "Describes the pseudo-locale en-XA. The example shows a changed text",
  },
  pseudoBrackets: {
    defaultMessage: "Accents, repeated letters and brackets: {example}",
    id: "UK8lUVWf+W",
    description: "Describes the pseudo-locale en-XB. The example shows a changed text",
  },
  pseudoLong: {
    defaultMessage: "Accents and much longer text, with a tall letter at both ends: {example}",
    id: "5Pko1ME9vR",
    description: "Describes the pseudo-locale en-XC. The example shows a changed text",
  },
  pseudoReadable: {
    defaultMessage: "Like {locale}, but easier to read, also with dyslexia: {example}",
    id: "VZ/lxNfOq4",
    description:
      "Describes the pseudo-locale en-XD. Locale is a code such as en-XC. The example shows a changed text",
  },
  pseudoZipHint: {
    defaultMessage: "Several files download as one zip.",
    id: "DBs4Ln0fQY",
    description: "Hint in the download dialog when a pseudo-translation is chosen",
  },
});
