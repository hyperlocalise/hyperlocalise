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

export const jobSourceFilesMessages = defineMessages({
  noTargetLocaleForTaskFile: {
    defaultMessage: "No target language is available for this job file.",
    id: "515N3w0v5X",
    description: "Error when opening CAT without a target locale for a job file",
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
  opensInLanguage: {
    defaultMessage: "Click a file to translate it into {language}.",
    id: "fqxrZ+5waE",
    description:
      "Below the heading of the files of a job. A click opens a file in the Content Editor in that language",
  },
  loading: {
    defaultMessage: "Loading source files…",
    id: "+9v5sjD/Rl",
    description: "Read out by screen readers while the files of a job load",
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
