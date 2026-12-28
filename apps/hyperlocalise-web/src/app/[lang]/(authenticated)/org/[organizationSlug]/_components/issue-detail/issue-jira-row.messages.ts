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

export const issueJiraRowMessages = defineMessages({
  trigger: {
    defaultMessage: "Send to Jira",
    id: "m4ZDQoaa0t",
    description: "Button in a query's side panel that creates a Jira issue from the query",
  },
  chooseDestination: {
    defaultMessage: "Create an issue in project",
    id: "lN4PJOn9dl",
    description: "Label above the list of Jira projects to create a query's issue in",
  },
  notConnected: {
    defaultMessage: "Connect your Jira account to send queries there.",
    id: "+LDk9/0Nl3",
    description: "Shown on a query when the person has not connected their Jira account",
  },
  sendError: {
    defaultMessage: "Couldn't create the Jira issue.",
    id: "ag719qKuyx",
    description: "Toast when a query could not be sent to Jira",
  },
  alreadySent: {
    defaultMessage: "Already in Jira",
    id: "9wCVlmIqGC",
    description:
      "Beside the link to a query's Jira issue, when someone else had sent the query there before",
  },
  link: {
    defaultMessage: "Jira {identifier}",
    id: "Y5GLrCV6bA",
    description: "Link in a query's side panel to its issue in Jira, with the issue's number",
  },
});
