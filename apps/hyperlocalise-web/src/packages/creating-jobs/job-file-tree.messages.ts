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

export const jobFileTreeMessages = defineMessages({
  selectAll: {
    defaultMessage: "Select all",
    id: "rGfiaZLTZ0",
    description: "Button to select all target locales",
  },
  clear: {
    defaultMessage: "Clear",
    id: "mAyP67aqS8",
    description: "Button to clear all selected target locales",
  },
  filesLabel: {
    defaultMessage: "Files",
    id: "1ToGNDd6TO",
    description: "Label for the files selection list",
  },
  filesSelectedCount: {
    defaultMessage: "{count, number} of {total, number}",
    id: "n3nNm8vj4I",
    description: "After the heading Files in the New job dialog: how many of all files are picked",
  },
  searchFiles: {
    defaultMessage: "Search files…",
    id: "hZtUjyTrTe",
    description: "Search placeholder in the files picker",
  },
  filesSearchEmpty: {
    defaultMessage: "No files match this search.",
    id: "q0vQCpRAVI",
    description: "Empty state when the create job file tree search has no matches",
  },
  expandFolder: {
    defaultMessage: "Expand {folder}",
    id: "lwgrrpA8Lf",
    description: "Accessible label to expand a folder in the create job file tree",
  },
  collapseFolder: {
    defaultMessage: "Collapse {folder}",
    id: "b7iFjKUEa6",
    description: "Accessible label to collapse a folder in the create job file tree",
  },
  selectFolder: {
    defaultMessage: "Select all files in {folder}",
    id: "8HnJuAO7Ry",
    description: "Accessible label to select every file in a folder",
  },
  noFilesAvailable: {
    defaultMessage: "No files available in this project.",
    id: "izy21loiHb",
    description: "Empty state when the project has no selectable files",
  },
  loading: {
    defaultMessage: "Loading…",
    id: "iD0GLTqlIQ",
    description: "Loading label inside create job property pickers",
  },
  loadFilesFailed: {
    defaultMessage: "Couldn't load files",
    id: "lbfdm9CCE9",
    description: "Fallback error when native project files fail to load",
  },
  fileStringCount: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "0Mx1Va0gEb",
    description: "Number of strings in a file in the create job file tree",
  },
  fileInOpenJob: {
    defaultMessage: "In a job",
    id: "Jx3ULBkV9G",
    description: "Badge on a file that already has an open job",
  },
  fileInOpenJobTitle: {
    defaultMessage: "This file already has an open job",
    id: "XfNjZY+QT6",
    description: "Tooltip on the In a job badge",
  },
  retryFiles: {
    defaultMessage: "Try again",
    id: "wwrKT2bwIr",
    description: "Button that loads the files of the New job dialog again after that failed",
  },
});
