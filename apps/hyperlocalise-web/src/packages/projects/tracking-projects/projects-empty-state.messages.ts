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

export const projectsEmptyStateMessages = defineMessages({
  title: {
    defaultMessage: "Create your first localization project",
    id: "i6UPJF+bzY",
    description: "Heading of the projects page when the workspace has no projects",
  },
  description: {
    defaultMessage:
      "A project keeps your source files, languages and translation work in one place.",
    id: "UqxwIHNPoO",
    description: "Text under the heading of the projects page when there are no projects",
  },
  filesTitle: {
    defaultMessage: "Bring in your content",
    id: "lAxaeHsY/z",
    description: "Title of the first point about what a project does",
  },
  filesDescription: {
    defaultMessage: "Upload source files, or connect a repository.",
    id: "D1rwlQ+F/S",
    description: "Description of the first point about what a project does",
  },
  languagesTitle: {
    defaultMessage: "Choose your languages",
    id: "OePP9NoY8P",
    description: "Title of the second point about what a project does",
  },
  languagesDescription: {
    defaultMessage: "Choose the language you write in and the ones you translate into.",
    id: "2l7btvR8eh",
    description: "Description of the second point about what a project does",
  },
  workTitle: {
    defaultMessage: "Translate and review",
    id: "cQobUdUN4e",
    description: "Title of the third point about what a project does",
  },
  workDescription: {
    defaultMessage: "Give jobs to people or agents, and follow their progress.",
    id: "2b4DClCjzU",
    description: "Description of the third point about what a project does",
  },
  readOnlyTitle: {
    defaultMessage: "No projects yet",
    id: "7pn4s+/rto",
    description: "Empty projects page title for people who cannot create projects",
  },
  readOnlyDescription: {
    defaultMessage: "Projects you can open show up here. Ask a workspace admin to create one.",
    id: "5lI8luqOQI",
    description: "Empty projects page description for people who cannot create projects",
  },
});
