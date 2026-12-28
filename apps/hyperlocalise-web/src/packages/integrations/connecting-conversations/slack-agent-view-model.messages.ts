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

export const slackAgentViewModelMessages = defineMessages({
  connectedBadge: {
    defaultMessage: "Connected",
    id: "ZmMPE/eod1",
    description: "Slack integration badge when a workspace is linked",
  },
  availableBadge: {
    defaultMessage: "Available",
    id: "PvWb6LSHFM",
    description: "Slack integration badge when no workspace is linked yet",
  },
  enabledStatus: {
    defaultMessage: "Turned on",
    id: "Svkw7rjVfO",
    description: "Slack agent status title when connected and enabled",
  },
  disabledStatus: {
    defaultMessage: "Turned off",
    id: "wtYJyQnMMj",
    description: "Slack agent status title when connected but disabled",
  },
  notConnectedStatus: {
    defaultMessage: "Not connected",
    id: "W3mkNKamaw",
    description: "Slack agent status title when no workspace is linked",
  },
  statusDescriptionConnected: {
    defaultMessage: "Installed on {workspace}",
    id: "N564Eak7tL",
    description: "Slack integration description when a workspace is linked",
  },
  slackWorkspaceFallback: {
    defaultMessage: "Slack workspace",
    id: "JcGQchl/ia",
    description: "Fallback workspace name in Slack status when team name is missing",
  },
  statusDescriptionNotConnected: {
    defaultMessage:
      "Connect a Slack workspace to let Hyperlocalise respond when tagged in channels or messaged in DMs.",
    id: "1/qid1Sj8f",
    description: "Slack integration description before OAuth connection",
  },
  reconnectSlack: {
    defaultMessage: "Reconnect Slack",
    id: "SAjiqcjzOx",
    description: "Primary action label when Slack is already connected",
  },
  connectSlack: {
    defaultMessage: "Connect Slack",
    id: "F/3zp/X191",
    description: "Primary action label to start Slack OAuth",
  },
});
