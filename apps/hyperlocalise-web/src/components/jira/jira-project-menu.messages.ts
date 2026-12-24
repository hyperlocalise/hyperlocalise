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
"use client";

import { defineMessages } from "react-intl";

export const jiraProjectMenuMessages = defineMessages({
  searchProjects: {
    defaultMessage: "Find a project…",
    id: "gwuRn+8Y7w",
    description: "Placeholder of the search field above the list of Jira projects",
  },
  loadingProjects: {
    defaultMessage: "Loading projects…",
    id: "9JLzgAM43d",
    description: "Shown while the Jira projects list loads",
  },
  noProjects: {
    defaultMessage: "You can’t create issues in any Jira project.",
    id: "zaDBCAv//2",
    description:
      "Shown when the connected Jira account has no project in which it may create issues",
  },
  noMatches: {
    defaultMessage: "No projects found",
    id: "W6DzMk25Ip",
    description: "Shown when no Jira project matches the search",
  },
  connect: {
    defaultMessage: "Connect Jira",
    id: "hWfSOuSb/H",
    description: "Button that opens a window to connect the person's own Jira account",
  },
  connectBlocked: {
    defaultMessage: "Allow pop-ups to connect Jira.",
    id: "mcCGU4hqax",
    description: "Toast when the browser blocks the window that connects a Jira account",
  },
  connectError: {
    defaultMessage: "Could not start connecting Jira.",
    id: "5xZUMvpHF3",
    description: "Toast when the window that connects a Jira account cannot load",
  },
  loadError: {
    defaultMessage: "Could not load Jira projects.",
    id: "1p2GbWEMwK",
    description: "Shown when the Jira projects list fails to load",
  },
  requiredFields: {
    defaultMessage:
      "This Jira project requires fields we can’t fill: {fields}. Ask its admin to make them optional, or choose another project.",
    id: "SNwvMqAOb3",
    description:
      "Toast when no Jira issue was made because the project requires more fields than we send. fields is a list of field names in Jira",
  },
  projectUnavailable: {
    defaultMessage: "You can’t create issues in this Jira project.",
    id: "VI0uQkAqQc",
    description:
      "Toast when the person may no longer create issues in the Jira project they picked",
  },
  openIssue: {
    defaultMessage: "Open {identifier}",
    id: "8LN83gijNm",
    description: "Toast action that opens the Jira issue just created",
  },
});
