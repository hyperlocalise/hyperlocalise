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

export const memberProjectAccessSheetMessages = defineMessages({
  title: {
    defaultMessage: "Project access",
    id: "ajRya9nvQu",
    description: "Heading of the list of projects one workspace member can reach",
  },
  count: {
    defaultMessage: "{count, number} of {total, plural, one {# project} other {# projects}}",
    id: "qO+UvPdtOQ",
    description: "How many of the workspace's projects one member can reach",
  },
  allProjects: {
    defaultMessage: "As {role}, {name} sees every project in the workspace, in every language.",
    id: "mqkmVS6H3a",
    description:
      "Shown for an admin or localization manager instead of a project list: their role shows them every project",
  },
  explanation: {
    defaultMessage:
      "People see projects their teams own and projects shared with them. Admins and localization managers see every project.",
    id: "UjdzCsr/0C",
    description: "Explains how members reach projects, above one member's project list",
  },
  empty: {
    defaultMessage:
      "{name} can't see any project yet. Add them to a team, or share a project with them.",
    id: "mrYiPIm6Ov",
    description: "Shown when a workspace member reaches no project",
  },
  changeHint: {
    defaultMessage: "To change access, open the project's People settings or the team.",
    id: "k8NNf4pOCS",
    description: "Hint under one member's project list about where access is changed",
  },
  loadFailed: {
    defaultMessage: "Couldn't load project access",
    id: "mI8yBKO2K8",
    description: "Error when one member's project access cannot be loaded",
  },
});
