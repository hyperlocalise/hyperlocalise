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

export const sourceUploadFilePickerDialogMessages = defineMessages({
  title: {
    defaultMessage: "Choose files and folders",
    id: "BQqGJBvPzx",
    description:
      "Title of the dialog where a person picks files and folders for a Source upload trigger",
  },
  description: {
    defaultMessage:
      "Uploads to what you check start the workflow. A checked folder also covers files added to it later.",
    id: "i7n9JnqK/y",
    description: "Explains the Source upload file picker",
  },
  projectLabel: {
    defaultMessage: "Project",
    id: "fuNmLwFWN4",
    description: "Label of the project to browse in the Source upload file picker",
  },
  projectPlaceholder: {
    defaultMessage: "Choose a project",
    id: "STVQxeYqgC",
    description: "Placeholder of the project select in the Source upload file picker",
  },
  noProjects: {
    defaultMessage: "No projects take file uploads yet.",
    id: "9Zb6natuzg",
    description:
      "Shown in the Source upload file picker when the workspace has no projects to browse",
  },
  searchLabel: {
    defaultMessage: "Search files",
    id: "gjlW7Fs1qx",
    description: "Accessible label of the search box in the Source upload file picker",
  },
  searchPlaceholder: {
    defaultMessage: "Search files and folders",
    id: "gvzHOCSMnw",
    description: "Placeholder of the search box in the Source upload file picker",
  },
  treeLabel: {
    defaultMessage: "Project files",
    id: "8+MJj5Rbk9",
    description: "Accessible label of the file tree in the Source upload file picker",
  },
  openFolder: {
    defaultMessage: "Open {name}",
    id: "2Rcv0a4KGn",
    description: "Accessible label of the button that expands a folder in the file picker",
  },
  closeFolder: {
    defaultMessage: "Close {name}",
    id: "hFFchwDG5U",
    description: "Accessible label of the button that collapses a folder in the file picker",
  },
  wholeFolder: {
    defaultMessage: "Whole folder",
    id: "9eTZCMtxjg",
    description: "Shown beside a checked folder: every file in it, now and later, is included",
  },
  loading: {
    defaultMessage: "Loading files…",
    id: "mYz3PFUfCm",
    description: "Shown while the Source upload file picker loads a project's files",
  },
  loadFailed: {
    defaultMessage: "The files did not load.",
    id: "rz9IQT3ABj",
    description: "Shown when the Source upload file picker cannot load a project's files",
  },
  retry: {
    defaultMessage: "Try again",
    id: "AoReSZAbEx",
    description: "Button that reloads a project's files in the Source upload file picker",
  },
  noFiles: {
    defaultMessage: "This project has no files yet.",
    id: "eLMTQabN3g",
    description: "Shown in the Source upload file picker when the project has no files",
  },
  noSearchResults: {
    defaultMessage: "No files or folders match.",
    id: "JZtX9MeY3P",
    description: "Shown in the Source upload file picker when the search finds nothing",
  },
  truncated: {
    defaultMessage: "Showing the first {limit, number} files. Type a pattern for files not listed.",
    id: "k7DcCo/Duy",
    description:
      "Shown under the Source upload file picker when the project has more files than it lists",
  },
  selectedLabel: {
    defaultMessage: "{count, plural, one {# selected} other {# selected}}",
    id: "l4ofVFT2RX",
    description: "Heading above the files and folders checked in the Source upload file picker",
  },
  removePick: {
    defaultMessage: "Remove {name}",
    id: "7IDG5PnuIa",
    description: "Accessible label of the button that unchecks one picked file or folder",
  },
  tooMany: {
    defaultMessage:
      "Pick at most {max, plural, one {# file or folder} other {# files and folders}}. Check a parent folder to cover several at once.",
    id: "+i0FRC4xHg",
    description:
      "Error in the Source upload file picker when too many files and folders are checked",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "ptaYkXkeiq",
    description: "Closes the Source upload file picker without changing the trigger",
  },
  confirm: {
    defaultMessage: "Use selection",
    id: "HaF581Tj/l",
    description: "Saves the checked files and folders as the Source upload trigger's filter",
  },
});
