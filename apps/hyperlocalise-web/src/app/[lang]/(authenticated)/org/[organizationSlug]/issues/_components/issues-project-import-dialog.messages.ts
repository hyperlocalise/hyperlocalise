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

export const issuesProjectImportDialogMessages = defineMessages({
  emptyProjects: {
    defaultMessage: "Create a project first. Queries belong to a project.",
    id: "qsRF5V8qIw",
    description: "Below the project of a query import when the workspace has no project",
  },
  columnsFailed: {
    defaultMessage: "Couldn't load the project's columns. Close this and try again.",
    id: "50BaX+T5GH",
    description: "Below the chosen project of a query import when its columns did not load",
  },
  chooseProject: {
    defaultMessage: "Choose a project",
    id: "JZvg+4cMXG",
    description: "Shown while no project is chosen for a query import",
  },
  searchProject: {
    defaultMessage: "Find a project…",
    id: "TPyAM3sFcP",
    description: "Placeholder of the search field above the projects to import queries into",
  },
  projectPlaceholder: {
    defaultMessage: "Project",
    id: "jY45D8dC9Z",
    description: "Label of the project that a query import adds to",
  },
});
