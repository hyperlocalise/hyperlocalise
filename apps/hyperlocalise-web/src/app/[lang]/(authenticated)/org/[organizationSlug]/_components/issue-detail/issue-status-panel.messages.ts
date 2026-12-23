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

export const issueStatusPanelMessages = defineMessages({
  panel: {
    defaultMessage: "Query status",
    id: "TrdL0VP7iK",
    description: "Accessible name of the panel that shows where a query stands",
  },
  people: {
    defaultMessage: "People",
    id: "7j4kIgT9gP",
    description: "Heading of the query status panel group with who works on the query",
  },
  agent: {
    defaultMessage: "Agent",
    id: "TLMp+FQjp/",
    description: "Query status panel row for the AI agent someone asked in the comments",
  },
  agentDone: {
    defaultMessage: "Replied in the comments",
    id: "38QzPeQPH9",
    description: "Accessible label: the AI agent has replied in the query's comments",
  },
  agentFailed: {
    defaultMessage: "Couldn't reply",
    id: "zky7Ds3Ym0",
    description: "Accessible label: the AI agent failed to reply in the query's comments",
  },
  links: {
    defaultMessage: "Links",
    id: "6lRh39bWgE",
    description:
      "Heading of the query status panel group with the string and queries it is linked to",
  },
  assigneeWaiting: {
    defaultMessage: "Waiting for an answer",
    id: "7GfUa7SCYI",
    description: "Accessible label: the query is still open for its assignee",
  },
  assigneeNone: {
    defaultMessage: "Nobody is assigned",
    id: "CM2t0QwRJ4",
    description: "Accessible label: the query is open and has no assignee",
  },
  assigneeDone: {
    defaultMessage: "Finished",
    id: "/2dM87I4ZA",
    description: "Accessible label: the query is closed, so its assignee is done",
  },
  stringLinked: {
    defaultMessage: "String linked",
    id: "znK9H01+Sb",
    description: "Query status panel row for a linked string that has no key",
  },
  openInEditor: {
    defaultMessage: "Open in editor",
    id: "VRHsPmaCkv",
    description: "Link beside the string of a query that opens it in the Content Editor",
  },
  notLinked: {
    defaultMessage: "No string linked",
    id: "aNV+Jl5Lpj",
    description: "Query status panel row when the query is not linked to a string",
  },
  relationships: {
    defaultMessage: "Relationships",
    id: "IRouznr0VR",
    description: "Query status panel row for the queries this one is related to",
  },
  blockedBy: {
    defaultMessage: "Blocked by {count, number}",
    id: "LBQXKRz/Li",
    description: "Query status panel: how many open queries block this one",
  },
  statusWaiting: {
    defaultMessage: "Waiting",
    id: "rK9bqUaFq8",
    description: "Accessible label of a query status panel row that waits for something",
  },
  statusReady: {
    defaultMessage: "Ready",
    id: "2wrPXcRhns",
    description: "Accessible label of a query status panel row that waits for nothing",
  },
});
