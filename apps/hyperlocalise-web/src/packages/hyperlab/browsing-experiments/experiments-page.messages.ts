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

export const experimentsPageMessages = defineMessages({
  columnDates: {
    defaultMessage: "Dates",
    id: "0QATdrkKob",
    description: "List column: the first and the last day of the experiment",
  },
  experimentsEmptyTitle: {
    defaultMessage: "No experiments yet",
    id: "S8IeRUW8pF",
    description: "Empty state title for the experiments list",
  },
  experimentsEmpty: {
    defaultMessage: "Create a test, pick who sees it, then turn it on when you are ready.",
    id: "ewtw4dTf/D",
    description: "Empty state for the experiments list",
  },
  createExperiment: {
    defaultMessage: "New experiment",
    id: "GSXicc8Q67",
    description: "Primary action to create an experiment",
  },
  experimentStatusLabel: {
    defaultMessage: "Status",
    id: "wk3PSCT0hz",
    description: "Label for experiment status",
  },
  viewAll: {
    defaultMessage: "All",
    id: "GugDSmWOZM",
    description: "List view with every experiment",
  },
  scopeLabel: {
    defaultMessage: "Project",
    id: "gj4GeNL2AN",
    description: "Label of the select that limits the list to one project",
  },
  scopeWorkspace: {
    defaultMessage: "All workspace experiments",
    id: "RlwNlmZo74",
    description: "Option that lists every experiment in the workspace, whatever project it uses",
  },
  columnControl: {
    defaultMessage: "Control distribution",
    id: "p8x/9a7j2d",
    description: "List column: the string distribution of the control version",
  },
  columnAudience: {
    defaultMessage: "Audience",
    id: "Tq05VRLzQV",
    description: "List column: who sees the experiment",
  },
  columnSplit: {
    defaultMessage: "Split",
    id: "Qm9DAwcOWQ",
    description: "List column: how visitors are split",
  },
  noMatchesTitle: {
    defaultMessage: "No experiments match",
    id: "voguCCmoRb",
    description: "Empty state when no experiment fits the chosen view and project",
  },
  noMatchesBody: {
    defaultMessage:
      "Try another view or project. Experiments that only use flags are listed under all workspace experiments.",
    id: "j3itQdys8Z",
    description: "Empty state hint. A flag-only experiment uses no string distribution",
  },
  showAll: {
    defaultMessage: "Show all",
    id: "CiZWy9vc6H",
    description: "Button that clears the view and project",
  },
});
