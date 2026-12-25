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

export const contentEditorHeaderPickersMessages = defineMessages({
  allFiles: {
    defaultMessage: "All Files",
    id: "xC7u8V65Ad",
    description: "Label for selecting every source file in the CAT header file picker",
  },
  sourceFileAriaLabel: {
    defaultMessage: "Source file",
    id: "mGMHPd7U67",
    description: "Accessible label for the CAT header source file picker trigger",
  },
  chooseSourceFileTitle: {
    defaultMessage: "Choose source file",
    id: "v4h0afylvD",
    description: "Title of the CAT header dialog for picking a source file",
  },
  chooseSourceFileDescription: {
    defaultMessage: "Browse the file tree, or choose All Files to edit content across every file.",
    id: "mDjF2xCptL",
    description: "Description of the Content Editor header source file picker dialog",
  },
  sourceFilesAriaLabel: {
    defaultMessage: "Source files",
    id: "tmfZmWyVtO",
    description: "Accessible label for the source files tree in the CAT file picker dialog",
  },
  openFile: {
    defaultMessage: "Open file",
    id: "1fbz+5ygrq",
    description: "Confirm button that opens the selected source file in the CAT header",
  },
  targetLocaleAriaLabel: {
    defaultMessage: "Target locale",
    id: "McaXYZeuHm",
    description: "Accessible label for the CAT header target locale select",
  },
  localePlaceholder: {
    defaultMessage: "Locale",
    id: "YOYL3H2qOe",
    description: "Placeholder for the CAT header target locale select when empty",
  },
  localeCode: {
    defaultMessage: "({locale})",
    id: "ZBPKpZ5WZT",
    description: "Locale code shown in parentheses next to the locale display name",
  },
  searchLocales: {
    defaultMessage: "Search locales",
    id: "XcFJwnnrYw",
    description: "Placeholder and label for the search box in the CAT header target locale picker",
  },
  noMatchingLocales: {
    defaultMessage: "No matching locales",
    id: "erBXPIZo2r",
    description: "Empty state when the CAT header target locale search matches nothing",
  },

  githubRepositoryAriaLabel: {
    defaultMessage: "Code repositories for string context",
    id: "iKFifz58Ma",
    description: "Accessible label for the CAT repository select that scopes String Context",
  },
  githubRepoPlaceholder: {
    defaultMessage: "Repository",
    id: "LJBz734c1i",
    description: "Placeholder for the CAT repository select when empty",
  },
  allRepositories: {
    defaultMessage: "All repositories ({count})",
    id: "+ee5qiIGot",
    description: "CAT repository select option that searches every repository of the project",
  },
  searchRepositories: {
    defaultMessage: "Search repositories...",
    id: "dCGxKBPb58",
    description: "Search field of the list of code repositories in the CAT source file dialog",
  },
  repositoryDialogLabel: {
    defaultMessage: "Code repository",
    id: "8KyIN20F1O",
    description: "Visible label for the code repository select in the CAT source file dialog",
  },
});
