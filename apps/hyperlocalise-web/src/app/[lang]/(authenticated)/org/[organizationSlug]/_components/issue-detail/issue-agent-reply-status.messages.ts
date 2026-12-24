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

export const issueAgentReplyMessages = defineMessages({
  findingContext: {
    defaultMessage: "Finding context",
    id: "qw7Sb7tZlf",
    description:
      "Shown while the AI agent searches the project's code for where a string is used, in a query's comments and side panel",
  },
  noRepository: {
    defaultMessage: "This project has no connected repository to search.",
    id: "0CCxzdJrd2",
    description: "Why the AI agent did not reply in a query: no code repository is connected",
  },
  repositoryUnreachable: {
    defaultMessage:
      "The connected repository couldn't be opened. Check its access, then try again.",
    id: "F1h4R+nkkY",
    description: "Why the AI agent did not reply in a query: access to the repository failed",
  },
  creditsExhausted: {
    defaultMessage: "Your workspace is out of AI credits. Add credits, then try again.",
    id: "7YyFvsNsmL",
    description: "Why the AI agent did not reply in a query: no AI credits left",
  },
  aiNotInPlan: {
    defaultMessage: "Your workspace's plan doesn't include AI.",
    id: "YKNxwGKmS9",
    description: "Why the AI agent did not reply in a query: the plan has no AI features",
  },
  aiSwitchedOff: {
    defaultMessage: "AI is switched off for this project.",
    id: "HEICMj6PFD",
    description: "Why the AI agent did not reply in a query: an admin has switched AI off",
  },
  timedOut: {
    defaultMessage: "Finding context took too long and stopped.",
    id: "7NoD+MVSD5",
    description: "Why the AI agent did not reply in a query: it ran out of time",
  },
  failed: {
    defaultMessage: "The context couldn't be found this time.",
    id: "cwyLuGcmQx",
    description: "Why the AI agent did not reply in a query: an error without a known cause",
  },
  repositorySettings: {
    defaultMessage: "Repository settings",
    id: "yPQvU6w4TG",
    description: "Link from a failed AI agent reply to the project's repository settings",
  },
  tryAgain: {
    defaultMessage: "Try again",
    id: "+ZDImmihNg",
    description: "Button that asks the AI agent for its reply in a query again",
  },
  retryError: {
    defaultMessage: "Couldn't ask the agent again",
    id: "EnmKQax+5T",
    description: "Toast when the request to run a failed AI agent reply again fails",
  },
});
