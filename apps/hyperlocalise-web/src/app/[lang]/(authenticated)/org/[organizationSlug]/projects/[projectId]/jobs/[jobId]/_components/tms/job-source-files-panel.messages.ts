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

export const jobSourceFilesPanelMessages = defineMessages({
  noTargetLocaleForTaskFile: {
    defaultMessage: "No target locale is available for this task file.",
    id: "6euABf86mn",
    description: "Error when opening CAT without a target locale for a task file",
  },
  fileCantOpenInContentEditor: {
    defaultMessage: "This file can’t be opened in the Content Editor.",
    id: "ODdrcnPdPR",
    description: "Error when a selected source file cannot be opened in the Content Editor",
  },
  defaultEmptyMessage: {
    defaultMessage: "No source files linked to this job.",
    id: "Jea+rLOA7K",
    description: "Default empty state when a job has no source files",
  },
  sourceFilesHeading: {
    defaultMessage: "Source files",
    id: "EReC/afPt5",
    description: "Heading for the job source files panel",
  },
  unableToLoadSourceFiles: {
    defaultMessage: "Couldn't load source files.",
    id: "TEq2I50sMG",
    description: "Fallback error when source files fail to load",
  },
  contentEditorWorkspaceHintWithLocale: {
    defaultMessage: "Double-click a file or use Open Editor to edit {targetLocale}.",
    id: "U1nd6V4lHp",
    description: "Hint explaining how to open the Content Editor for the selected file and locale",
  },
  openEditor: {
    defaultMessage: "Open Editor",
    id: "x5IFswpz2S",
    description: "Button to open the selected source file in the Content Editor",
  },
  jobSourceFilesAriaLabel: {
    defaultMessage: "Job source files",
    id: "uHYVTMAjs/",
    description: "Accessible label for the job source files tree",
  },
  openFileFailed: {
    defaultMessage: "Couldn't open {filename}",
    id: "bMdHXLhuIJ",
    description:
      "Title of the message when a file of a job cannot be opened in the Content Editor. The reason follows it.",
  },
});
