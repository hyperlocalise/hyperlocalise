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

export const repositoryPickerMessages = defineMessages({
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
