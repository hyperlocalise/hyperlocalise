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

export const createIssueDialogMessages = defineMessages({
  title: {
    defaultMessage: "Create issue",
    id: "0lP8H6cOuK",
    description: "Title of the window that sends a problem of a UX audit to Linear or Jira",
  },
  description: {
    defaultMessage: "Choose where it goes. The issue says what is wrong, where, and how to fix it.",
    id: "e1Sr45N3RT",
    description:
      "Text under the title of the window that sends a problem of a UX audit to Linear or Jira",
  },
  linear: {
    defaultMessage: "Linear",
    id: "Jn8wDz0iCU",
    description: "Button that shows the Linear teams to create the issue in",
  },
  jira: {
    defaultMessage: "Jira",
    id: "fKCj7UZnmc",
    description: "Button that shows the Jira projects to create the issue in",
  },
  chooseTeam: {
    defaultMessage: "Create the issue in team",
    id: "sVd1zfYcUo",
    description:
      "Label above the list of Linear teams to create the issue of a UX audit problem in",
  },
  chooseProject: {
    defaultMessage: "Create the issue in project",
    id: "M3l2kkJ1D2",
    description:
      "Label above the list of Jira projects to create the issue of a UX audit problem in",
  },
  connectLinear: {
    defaultMessage: "Connect your Linear account to create issues there.",
    id: "jNfETQEKmO",
    description: "Shown when the person has not connected their Linear account",
  },
  connectJira: {
    defaultMessage: "Connect your Jira account to create issues there.",
    id: "yGQZ2xk1Bf",
    description: "Shown when the person has not connected their Jira account",
  },
  linearFailed: {
    defaultMessage: "Couldn't create the Linear issue",
    id: "PbuzGP5r32",
    description: "Shown when a problem of a UX audit could not be sent to Linear",
  },
  jiraFailed: {
    defaultMessage: "Couldn't create the Jira issue",
    id: "8jR+99Uvpl",
    description: "Shown when a problem of a UX audit could not be sent to Jira",
  },
});
