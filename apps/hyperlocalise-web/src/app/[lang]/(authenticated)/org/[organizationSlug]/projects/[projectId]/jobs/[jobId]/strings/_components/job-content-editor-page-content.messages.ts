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

export const jobCatPageContentMessages = defineMessages({
  loadingWorkspace: {
    defaultMessage: "Loading workspace…",
    id: "I6/kYi4M/3",
    description: "Loading state while the job CAT workspace is preparing",
  },
  openingWorkspace: {
    defaultMessage: "Opening workspace…",
    id: "HbZmRDMHs3",
    description: "Loading state while navigating into the job CAT workspace",
  },
  unableToLoadTaskFiles: {
    defaultMessage: "Couldn't load this job's files. Refresh the page to try again.",
    id: "zBNuwOTP+A",
    description: "Fallback error when job CAT task files fail to load",
  },
  noTargetLocaleSpecified: {
    defaultMessage: "This job has no target language.",
    id: "2mChysVdWH",
    description: "Empty state when the job has files but no target locale query param",
  },
  noSourceFileLinked: {
    defaultMessage: "This job isn't linked to a file.",
    id: "927YpMF2Xb",
    description: "Empty state when the job has no linked source file for CAT",
  },
  noTargetLocaleForTask: {
    defaultMessage: "This job has no target language.",
    id: "47JbcH39cb",
    description: "Empty state when all-files CAT mode has no selectable target locale",
  },
  noTargetLocaleForTaskFile: {
    defaultMessage: "This job has no target language for this file.",
    id: "2JSgNUI1Bs",
    description: "Empty state when a native job CAT file has no target locale",
  },
  noTargetLocaleForProviderFile: {
    defaultMessage: "This job has no target language for this file.",
    id: "ub2wvTqNrf",
    description: "Empty state when a provider job CAT file has no target locale",
  },
  projectMissingSourceLocale: {
    defaultMessage: "This project does not have a source locale.",
    id: "DQ07Hv8A9f",
    description: "Error when the project has no configured source locale for CAT",
  },
  repositoriesLoadFailed: {
    defaultMessage:
      "GitHub repositories could not be loaded. Repository context lookup is unavailable.",
    id: "9c0o1d89j+",
    description: "Banner when GitHub repositories fail to load on the job CAT page",
  },
  selectRepositoryForContext: {
    defaultMessage:
      "Choose a GitHub repository in the source file picker to look up string context.",
    id: "f22yrNzzSr",
    description: "Banner prompting the user to pick a repository for CAT context lookup",
  },
  listTruncated: {
    defaultMessage:
      "This project has more than {fetchedCount, number} files, so this job's file couldn't be found here. Open the file from the project's Files page instead.",
    id: "vI8CRTOs7b",
    description:
      "Error when the project file list was truncated before the Content Editor source file could be found",
  },
  sourceFileNoLongerLinked: {
    defaultMessage:
      "This job's file is no longer in the project. It may have been deleted, or moved to a new path.",
    id: "E+i4XsrZmH",
    description: "Empty state when the requested CAT source file is missing from the job",
  },
  stringEditingUnsupported: {
    defaultMessage: "This file type can't be edited in the Content Editor.",
    id: "savjGXlir4",
    description: "Empty state when the selected provider file cannot open in CAT",
  },
  providerKindAndFormat: {
    defaultMessage: "{kind} · {format}",
    id: "j7qlYfJ6Qt",
    description: "Provider kind and file format shown in the job CAT header",
  },
  fileFormatFallback: {
    defaultMessage: "file",
    id: "B9aG0nitRg",
    description: "Fallback label when a provider task file has no format metadata",
  },
  backToJob: {
    defaultMessage: "Back to job",
    id: "b69F3+5a0u",
    description: "Link from a Content Editor error card back to the job's page",
  },
});
