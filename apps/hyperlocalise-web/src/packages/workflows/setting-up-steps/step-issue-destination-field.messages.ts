"use client";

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

export const stepIssueDestinationFieldMessages = defineMessages({
  linearLabel: {
    defaultMessage: "Team",
    id: "EMLtFkJD+f",
    description: "Label of the Linear team picker of a Create Linear or Jira issue workflow step",
  },
  linearTypedLabel: {
    defaultMessage: "Linear team key",
    id: "jDY3B5nfca",
    description:
      "Label of the text box for a Linear team of a Create Linear or Jira issue workflow step",
  },
  linearChoose: {
    defaultMessage: "Choose a team",
    id: "OMgFWOE6iK",
    description:
      "Placeholder of the Linear team picker of a Create Linear or Jira issue workflow step",
  },
  linearSearch: {
    defaultMessage: "Find a team",
    id: "ZYNNsD5Cov",
    description:
      "Search box of the Linear team picker of a Create Linear or Jira issue workflow step",
  },
  linearNoMatch: {
    defaultMessage: "No team with that name.",
    id: "gh/iF45yhE",
    description: "Shown in the Linear team picker when the search finds nothing",
  },
  linearTypeInstead: {
    defaultMessage: "Type a team key or use a value from an earlier step",
    id: "Vqi3TG86b1",
    description:
      "Button under the Linear team picker that swaps it for a text box, for a team that is not listed or one an earlier workflow step gives",
  },
  linearPickInstead: {
    defaultMessage: "Choose from your Linear teams",
    id: "bqj+Ulq7eM",
    description: "Button under the text box for a Linear team that swaps it for the list",
  },
  linearLoading: {
    defaultMessage: "Loading your Linear teams…",
    id: "4w7fYuqYLV",
    description: "Shown under a workflow step's text box while the person's Linear teams load",
  },
  linearNone: {
    defaultMessage: "Your Linear account has no teams you can create issues in.",
    id: "yrCR66AN5M",
    description: "Shown under a workflow step's text box when the person has no Linear teams",
  },
  linearLoadError: {
    defaultMessage: "Couldn't load your Linear teams. You can type a team key.",
    id: "jnJf8bSTyW",
    description: "Shown under a workflow step's text box when loading the Linear teams failed",
  },
  linearNotConnected: {
    defaultMessage:
      "Connect your Linear account to choose a team. The step creates issues with it.",
    id: "D1AnsKfsNc",
    description: "Shown under a workflow step's text box when the person has not connected Linear",
  },
  linearConnect: {
    defaultMessage: "Connect Linear",
    id: "C23IQo7OCa",
    description: "Button that opens the Linear sign-in from a workflow step's settings",
  },
  jiraLabel: {
    defaultMessage: "Project",
    id: "nyWH7+/RZJ",
    description: "Label of the Jira project picker of a Create Linear or Jira issue workflow step",
  },
  jiraTypedLabel: {
    defaultMessage: "Jira project key",
    id: "Rhik+CfSPT",
    description:
      "Label of the text box for a Jira project of a Create Linear or Jira issue workflow step",
  },
  jiraChoose: {
    defaultMessage: "Choose a project",
    id: "YNIahFKb20",
    description:
      "Placeholder of the Jira project picker of a Create Linear or Jira issue workflow step",
  },
  jiraSearch: {
    defaultMessage: "Find a project",
    id: "HRn1ou6ePP",
    description:
      "Search box of the Jira project picker of a Create Linear or Jira issue workflow step",
  },
  jiraNoMatch: {
    defaultMessage: "No project with that name.",
    id: "J1Ty2CP4Ve",
    description: "Shown in the Jira project picker when the search finds nothing",
  },
  jiraTypeInstead: {
    defaultMessage: "Type a project key or use a value from an earlier step",
    id: "PmZOB0jyh/",
    description:
      "Button under the Jira project picker that swaps it for a text box, for a project that is not listed or one an earlier workflow step gives",
  },
  jiraPickInstead: {
    defaultMessage: "Choose from your Jira projects",
    id: "6rb5TNGZSK",
    description: "Button under the text box for a Jira project that swaps it for the list",
  },
  jiraLoading: {
    defaultMessage: "Loading your Jira projects…",
    id: "hCh7FZZYuL",
    description: "Shown under a workflow step's text box while the person's Jira projects load",
  },
  jiraNone: {
    defaultMessage: "Your Jira account has no projects you can create issues in.",
    id: "P69FZnBZKs",
    description: "Shown under a workflow step's text box when the person has no Jira projects",
  },
  jiraLoadError: {
    defaultMessage: "Couldn't load your Jira projects. You can type a project key.",
    id: "1UzVyg4aBq",
    description: "Shown under a workflow step's text box when loading the Jira projects failed",
  },
  jiraNotConnected: {
    defaultMessage:
      "Connect your Jira account to choose a project. The step creates issues with it.",
    id: "moY8sn11zI",
    description: "Shown under a workflow step's text box when the person has not connected Jira",
  },
  jiraConnect: {
    defaultMessage: "Connect Jira",
    id: "6QLSwsXkcp",
    description: "Button that opens the Jira sign-in from a workflow step's settings",
  },
});
