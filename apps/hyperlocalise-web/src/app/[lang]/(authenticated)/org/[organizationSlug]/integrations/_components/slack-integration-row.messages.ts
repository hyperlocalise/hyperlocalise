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

export const slackIntegrationRowMessages = defineMessages({
  name: {
    defaultMessage: "Slack",
    id: "A6g1n+wasr",
    description: "Slack integration name on the integrations page",
  },
  loadErrorDescription: {
    defaultMessage: "Couldn't load Slack settings.",
    id: "uwTqDhNbJK",
    description: "Slack integration row description when settings fail to load",
  },
  disconnectedDescription: {
    defaultMessage: "Coordinate localization reviews from Slack mentions and DMs.",
    id: "5tlPxcqfUt",
    description: "Slack integration description before OAuth connection",
  },
  settingsUnavailable: {
    defaultMessage: "Settings unavailable",
    id: "k0oDzsZOu6",
    description: "Slack agent panel title when settings failed to load",
  },
  workspaceId: {
    defaultMessage: "Workspace ID: {teamId}",
    id: "goHDd0IC3Q",
    description: "Slack workspace identifier shown in the agent settings panel",
  },
  enableSlackAgentAriaLabel: {
    defaultMessage: "Enable Slack agent",
    id: "rYXZcW+sgJ",
    description: "Aria label for the Slack agent enable switch",
  },
  openingSlack: {
    defaultMessage: "Opening Slack…",
    id: "uGl99aLDiP",
    description: "Primary action label while redirecting to Slack OAuth",
  },
  updating: {
    defaultMessage: "Updating…",
    id: "OY8OoRp1g9",
    description: "Disable button label while Slack agent state is saving",
  },
  disable: {
    defaultMessage: "Disable",
    id: "RBvXfLqDOK",
    description: "Button label to disable the Slack agent",
  },
  installUrlFailedToast: {
    defaultMessage: "Couldn't create the Slack install link",
    id: "IbjsEUkMYX",
    description: "Toast when Slack OAuth install URL generation fails",
  },
  connectedToast: {
    defaultMessage: "Slack connected",
    id: "k8bxVI/FQf",
    description: "Toast after returning from successful Slack OAuth",
  },
  enabledToast: {
    defaultMessage: "Slack agent enabled",
    id: "/zPj/3x/+q",
    description: "Toast after enabling the Slack agent",
  },
  disabledToast: {
    defaultMessage: "Slack agent disabled",
    id: "gso6nAA1gq",
    description: "Toast after disabling the Slack agent",
  },
  updateFailed: {
    defaultMessage: "Couldn't change the Slack agent",
    id: "lUW7BUAEOv",
    description: "Title of the message shown when turning the Slack agent on or off failed",
  },
});
