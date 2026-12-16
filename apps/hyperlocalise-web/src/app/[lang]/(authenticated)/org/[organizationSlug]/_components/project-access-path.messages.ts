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

export const projectAccessPathMessages = defineMessages({
  workspaceRole: {
    defaultMessage: "Workspace role",
    id: "fse34c0YOt",
    description:
      "How someone reaches a project: their workspace role (admin or localization manager) shows them every project",
  },
  owningTeam: {
    defaultMessage: "{team} · owning team",
    id: "8uYfeQksVu",
    description: "How someone reaches a project: they are in the team that owns it",
  },
  directGrant: {
    defaultMessage: "Shared directly · {role}",
    id: "0NM20vMm6j",
    description: "How someone reaches a project: it was shared with them, with this project role",
  },
  teamGrant: {
    defaultMessage: "Shared with {team} · {role}",
    id: "iyz4Ov9jHy",
    description:
      "How someone reaches a project: it was shared with a team they are in, with this project role",
  },
  allLanguages: {
    defaultMessage: "All languages",
    id: "EDA37dkZLF",
    description: "The person works on every language of the project",
  },
});
