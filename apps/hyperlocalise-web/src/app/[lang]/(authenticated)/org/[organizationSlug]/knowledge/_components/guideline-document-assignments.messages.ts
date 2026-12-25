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

export const guidelineDocumentAssignmentsMessages = defineMessages({
  sectionTitle: {
    defaultMessage: "Projects",
    id: "ZJhPtQTx1U",
    description: "Section title for per-document project assignments",
  },
  sectionDescription: {
    defaultMessage:
      "Unassigned documents apply to no project. Turn on All projects or assign specific projects to scope this document.",
    id: "5vT3Efe6qS",
    description: "Description for per-document project assignments",
  },
  noProjects: {
    defaultMessage: "No projects",
    id: "qY3Pg1S0PG",
    description: "Badge when a guideline applies to no project",
  },
  allProjects: {
    defaultMessage: "All projects",
    id: "sgEffgFAQO",
    description: "Badge when a guideline applies to every project",
  },
  selectedProjects: {
    defaultMessage: "{count, plural, one {# project} other {# projects}}",
    id: "0jMUHyL955",
    description: "Badge when a guideline applies to selected projects",
  },
  selectProject: {
    defaultMessage: "Select a project",
    id: "sND7XTxqIV",
    description: "Placeholder for the project picker",
  },
  assign: {
    defaultMessage: "Assign",
    id: "ME7oVCs6tD",
    description: "Assign a guideline to a project",
  },
  remove: {
    defaultMessage: "Unassign",
    id: "wMAlJEC29X",
    description: "Unassign a project from this guideline",
  },
  loadFailed: {
    defaultMessage: "Couldn't load assignments.",
    id: "JTrsfrJzbI",
    description: "Error when assignment data fails to load",
  },
  assignFailed: {
    defaultMessage: "Couldn't assign the project.",
    id: "er0AUB/4sa",
    description: "Error when attaching a project fails",
  },
  scopeFailed: {
    defaultMessage: "Couldn't change which projects use this guideline",
    id: "P79BHx8t8D",
    description: "Title of the notice when All projects could not be switched on or off",
  },
  removeFailed: {
    defaultMessage: "Couldn't unassign the project.",
    id: "1nDFWOQj8/",
    description: "Error when detaching a project fails",
  },
  undoRemove: {
    defaultMessage: "Undo unassigning {name}",
    id: "otcEaFDo0z",
    description:
      "Accessible name of the button that assigns the guideline again to the project it was just unassigned from",
  },
});
