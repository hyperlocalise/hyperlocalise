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
    id: "9G6rBoHviZ",
    description: "Label for the source files field in the download dialog",
  },
  targetLocaleLabel: {
    defaultMessage: "Target locale",
    id: "3kgP9fl+6K",
    description: "Label for the target locale field in the download dialog",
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
    id: "kY0Sas2zzj",
    description: "Beside the Download button while no source file is chosen",
  },
  downloadSuccess: {
    defaultMessage:
      "{count, plural, one {Translation file downloaded.} other {# translation files downloaded.}}",
    id: "lH4tr3c/1j",
    description: "Toast after translation files download successfully",
  },
  downloadFailed: {
    defaultMessage: "Couldn't download translations",
    id: "bvXbSaaPdP",
    description: "Fallback toast when downloading translations fails",
  },
  downloadFileFailed: {
    defaultMessage: "Couldn't download {sourcePath}",
    id: "sjRzIxokXo",
    description: "Fallback API error when a specific translation file fails to download",
  },
  allLocales: {
    defaultMessage: "All {count, plural, one {# target locale} other {# target locales}}",
    id: "KqEB4JD3dr",
    description: "Option in the download dialog that downloads every target locale as one zip",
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
  buildFailed: {
    defaultMessage: "Couldn't build the zip. Try again.",
    id: "0tkijTs/It",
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
      "{count, plural, one {# file was left out of the zip because it has no translations or couldn't be written.} other {# files were left out of the zip because they have no translations or couldn't be written.}}",
    id: "g6zQF4F3rF",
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
    id: "SN+9MeccF0",
    description:
      "Heading in the download dialog's language list, above locales that give made-up accented text for testing layouts",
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
  allFiles: {
    defaultMessage: "All {count, plural, one {# file} other {# files}}",
    id: "dmE4dtV5IT",
    description: "Value of the source files field when every file of the project is chosen",
  },
  sourceFilesPlaceholder: {
    defaultMessage: "Choose files",
    id: "XHN4IlIy4O",
    description: "Value of the source files field while no file is chosen",
  },
  searchFiles: {
    defaultMessage: "Search files…",
    id: "Dx6r0Ya3TU",
    description: "Search field above the list of source files to download",
  },
  searchLocales: {
    defaultMessage: "Search locales…",
    id: "qLL6JcxGz7",
    description: "Search field above the list of target locales to download",
  },
  pseudoValue: {
    defaultMessage: "Pseudo-translation ({locale})",
    id: "48Y+9vPsGW",
    description:
      "Value of the target locale field when a made-up locale such as en-XC is chosen, which gives accented text for testing layouts",
  },
  stringsLabel: {
    defaultMessage: "Strings",
    id: "jbahEZlTy/",
    description:
      "Label for which strings to download: every translation, or only approved translations",
  },
  allTranslations: {
    defaultMessage: "All translations",
    id: "abs6BAYYIg",
    description: "Download option that also exports translations that are not approved",
  },
  allTranslationsNote: {
    defaultMessage: "Also those waiting for approval.",
    id: "x5v5zhFKvP",
    description: "Explains the download option All translations",
  },
  approvedOnlyNote: {
    defaultMessage: "Other strings count as untranslated.",
    id: "YdT/kD1AZh",
    description: "Explains the download option Approved translations only",
  },
  untranslatedLabel: {
    defaultMessage: "Untranslated",
    id: "T0R6z+6ji1",
    description: "Label beside the checkbox that leaves out untranslated strings",
  },
  emptyFilesLabel: {
    defaultMessage: "Empty files",
    id: "hEa0cSJQfL",
    description: "Label beside the checkbox that skips files with no translations",
  },
  fileCount: {
    defaultMessage: "{count, plural, one {# file} other {# files in one zip}}",
    id: "lj7mwoVHha",
    description: "Beside the Download button: how many files the person gets",
  },
  fileCountAtMost: {
    defaultMessage: "{count, plural, one {# file} other {Up to # files in one zip}}",
    id: "1WXR4O39Hg",
    description:
      "Beside the Download button: how many files the person gets at most, as files with no translations are skipped",
  },
});
