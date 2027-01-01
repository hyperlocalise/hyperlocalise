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
  askAgentComment: {
    defaultMessage: "Can you find context for this query?",
    id: "4fBFHt6Acj",
    description:
      "Comment posted in the person's name, after a mention of the AI agent, when they press Ask for context",
  },
  askAgentError: {
    defaultMessage: "Couldn't ask the agent. Try again.",
    id: "zhgaDYgTYc",
    description: "Toast when asking the AI agent for context failed",
  },
  addFile: {
    defaultMessage: "Add file",
    id: "uPNENlyAXS",
    description: "Button in the query side panel that links a source file to the query",
  },
  related: {
    defaultMessage: "Related",
    id: "J4msimm340",
    description: "Heading of the query side panel group with the queries it is linked to",
  },
  timeInStatus: {
    defaultMessage: "Time in status",
    id: "sQ1HIjeHDA",
    description: "Heading of the card with how long a query has had its status",
  },
  changeStatus: {
    defaultMessage: "Change status",
    id: "Te+jG8aTW2",
    description: "Keyboard shortcut and hint for changing a query's status",
  },
  changePriority: {
    defaultMessage: "Change priority",
    id: "qieM5lxLqr",
    description: "Keyboard shortcut and hint for changing a query's priority",
  },
  changeAssignee: {
    defaultMessage: "Change assignee",
    id: "nDamXsYArH",
    description: "Keyboard shortcut and hint for giving a query to someone",
  },
  searchStatus: {
    defaultMessage: "Change status…",
    id: "Y1PksH7mJv",
    description: "Placeholder of the search over query statuses",
  },
  searchPriority: {
    defaultMessage: "Change priority…",
    id: "oAT3Gx8XQ8",
    description: "Placeholder of the search over query priorities",
  },
  searchType: {
    defaultMessage: "Change type…",
    id: "GW0Rj0Ea6m",
    description: "Placeholder of the search over query types",
  },
  searchLocale: {
    defaultMessage: "Change language…",
    id: "+Ir4TfbIjD",
    description: "Placeholder of the search over a query's target locales",
  },
  setPriority: {
    defaultMessage: "Set priority",
    id: "va6mPqcEgz",
    description: "Shown in grey where a query's priority would be. Opens the list of priorities",
  },
  addLocale: {
    defaultMessage: "Add language",
    id: "9e7c/hWcrp",
    description: "Shown in grey where a query's target locale would be. Opens the list of locales",
  },
  noLocale: {
    defaultMessage: "No language",
    id: "j9wU2BCeqT",
    description: "Row in the list of locales that clears a query's target locale",
  },
  fromTemplate: {
    defaultMessage: "{template} template",
    id: "BdVPP7eAha",
    description:
      "Query side panel: the template a query was made from, for example Context request template",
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
  needsYou: {
    defaultMessage: "Needs you",
    id: "ZW6kud1hHI",
    description: "Label beside an open query's status when the person who reads it is its assignee",
  },
});
