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

export const contentEditorFilesSidebarMessages = defineMessages({
  filesTitle: {
    defaultMessage: "Files",
    id: "9WopMrDQia",
    description: "Content editor left sidebar title for the project file tree",
  },
  sourceFilesAriaLabel: {
    defaultMessage: "Source files",
    id: "5Kkn3le6n+",
    description: "Accessible label for the source files tree in the content editor sidebar",
  },
  hideHiddenFiles: {
    defaultMessage: "Hide hidden files",
    id: "evNuXp5plG",
    description:
      "Content editor file sidebar button that hides files whose strings are all hidden from translators",
  },
  showHiddenFiles: {
    defaultMessage: "Show hidden files",
    id: "ETBYkoWGcl",
    description:
      "Content editor file sidebar button that shows files whose strings are all hidden from translators",
  },
  noFiles: {
    defaultMessage: "No files yet",
    id: "KZEZNP0+l8",
    description: "Content editor files panel when the project has no files",
  },
  fileHidden: {
    defaultMessage: "Hid {filename} for everyone on this project",
    id: "/8YTohqUPT",
    description:
      "Toast after a manager hides a file from the Content Editor's files panel. View → Show hidden files brings it back",
  },
  fileUnhidden: {
    defaultMessage: "{filename} is no longer hidden",
    id: "nvRHvxv4jF",
    description:
      "Toast after a manager brings back a file they hid from the Content Editor's files panel",
  },
});

export const pageWithFilesMessages = defineMessages({
  resizeFilesPanel: {
    defaultMessage: "Resize files panel",
    id: "35isho44eM",
    description: "Accessible name for the horizontal handle that resizes the CAT files panel",
  },
});
