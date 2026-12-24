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

export const issueLinearRowMessages = defineMessages({
  trigger: {
    defaultMessage: "Send to Linear",
    id: "wJGifE7jn7",
    description: "Button in a query's side panel that creates a Linear issue from the query",
  },
  chooseDestination: {
    defaultMessage: "Create an issue in team",
    id: "Ikgbj8BnNx",
    description: "Label above the list of Linear teams to create a query's issue in",
  },
  notConnected: {
    defaultMessage: "Connect your Linear account to send queries there.",
    id: "4ZoR2FUYOB",
    description: "Shown on a query when the person has not connected their Linear account",
  },
  sendError: {
    defaultMessage: "Could not create the Linear issue.",
    id: "uxcjVXeMct",
    description: "Toast when a query could not be sent to Linear",
  },
  sent: {
    defaultMessage: "Created {identifier} in {destination}",
    id: "DfH6XBJ1/Z",
    description:
      "Toast after a query was sent to Linear, with the number of its issue and the team",
  },
  alreadySent: {
    defaultMessage: "This query already has a Linear issue, {identifier}",
    id: "GvI6Sytgw3",
    description: "Toast when someone else had sent the query to Linear before",
  },
  link: {
    defaultMessage: "Linear {identifier}",
    id: "o+XacSckC+",
    description: "Link in a query's side panel to its issue in Linear, with the issue's number",
  },
});
