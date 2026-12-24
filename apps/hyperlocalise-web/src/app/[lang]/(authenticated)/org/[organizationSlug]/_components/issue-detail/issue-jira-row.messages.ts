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
    defaultMessage: "Could not create the Jira issue.",
    id: "6pIgAg7qAY",
    description: "Toast when a query could not be sent to Jira",
  },
  sent: {
    defaultMessage: "Created {identifier} in {destination}",
    id: "16AgdKz8tw",
    description:
      "Toast after a query was sent to Jira, with the number of its issue and the project",
  },
  alreadySent: {
    defaultMessage: "This query already has a Jira issue, {identifier}",
    id: "H5PhMmbcr4",
    description: "Toast when someone else had sent the query to Jira before",
  },
  link: {
    defaultMessage: "Jira {identifier}",
    id: "Y5GLrCV6bA",
    description: "Link in a query's side panel to its issue in Jira, with the issue's number",
  },
});
