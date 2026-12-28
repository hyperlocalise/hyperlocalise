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
  progressLanguage: {
    defaultMessage: "Language of the work left",
    id: "3HyGtfz05q",
    description: "Name of the menu with the language whose translation progress the files show",
  },
  allLanguages: {
    defaultMessage: "All languages",
    id: "oQ+WXg2Dtc",
    description:
      "First choice in the menu of the project's files: shows the work left in every target language added up",
  },
  sectionTitle: {
    defaultMessage: "Files",
    id: "kvA8//3BBl",
    description: "Section title for the project files page",
  },
  importTranslations: {
    defaultMessage: "Import translations",
    id: "vEbPV7+gns",
    description: "Toolbar button that opens the dialog for importing translated files",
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
  uploadNone: {
    defaultMessage: "Couldn't upload {count, plural, one {# file} other {# files}}",
    id: "rSw7TTBUoK",
    description:
      "Above the list of files to upload when some of them did not upload. The next line names the first one and why",
  },
  uploadLimit: {
    defaultMessage: "Couldn't add {count, plural, one {# file} other {# files}}",
    id: "MLyGEQ/ebI",
    description: "Above the list of files to upload, when more were picked than one upload takes",
  },
  uploadLimitHelp: {
    defaultMessage:
      "One upload takes up to {max, number} files. Upload these first, then add {names}.",
    id: "tgjDVxvHWT",
    description:
      "Under Couldn't add 3 files. {names} lists the files that were left out, such as home.json, menu.json and 4 more",
  },
  uploadLimitMore: {
    defaultMessage: "{count, plural, one {# more} other {# more}}",
    id: "UsF6XaiiI7",
    description: "Ends a list of file names that is too long to show, such as home.json and 4 more",
  },
  uploadStopped: {
    defaultMessage:
      "Upload stopped. {count, plural, one {# file is still in the list.} other {# files are still in the list.}}",
    id: "HqMHcnia/O",
    description: "After the person stops an upload of several files part way",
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
    defaultMessage: "No target language is available for this file.",
    id: "Fmbhf392Re",
    description: "Toast or hint when a file has no usable target locale for CAT",
  },
  localeFallbackToast: {
    defaultMessage:
      "{requestedLocale} is not a target language for this file. Opening {targetLocale} instead.",
    id: "WEK0CieAbS",
    description: "Warning toast when CAT opens a fallback target locale",
  },
  localeFallbackHint: {
    defaultMessage:
      "{requestedLocale} is not a target language for this file. Double-click a file or use Open editor to edit {targetLocale}.",
    id: "bP6qwGNUbT",
    description: "Hint when the requested locale is unavailable and a fallback will be used",
  },
  openContentEditorHint: {
    defaultMessage: "Double-click a file or use Open editor to edit {targetLocale}.",
    id: "sdIhy219UF",
    description: "Hint explaining how to open the selected file in the Content Editor",
  },
  openFileFailed: {
    defaultMessage: "Couldn't open {filename}",
    id: "+9SAFskm7+",
    description:
      "Title of the message when a file cannot be opened in the Content Editor. The reason follows it.",
  },
});
