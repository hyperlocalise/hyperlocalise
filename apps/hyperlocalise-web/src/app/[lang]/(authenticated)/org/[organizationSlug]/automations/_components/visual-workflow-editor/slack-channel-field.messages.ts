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

export const slackChannelFieldMessages = defineMessages({
  channelLabel: {
    defaultMessage: "Channel",
    id: "FVpwTK3q+z",
    description: "Label of the Slack channel picker of a Send Slack message workflow step",
  },
  chooseChannel: {
    defaultMessage: "Choose a channel",
    id: "F+/nb4SxRd",
    description: "Placeholder of the Slack channel picker of a workflow step while none is chosen",
  },
  searchChannels: {
    defaultMessage: "Find a channel",
    id: "PsUVUtJJYd",
    description: "Search box of the Slack channel picker of a workflow step",
  },
  noChannels: {
    defaultMessage: "No channel with that name.",
    id: "ow+oLuVNiL",
    description: "Shown in the Slack channel picker when the search finds no channel",
  },
  privateChannel: {
    defaultMessage: "Private channel",
    id: "kJTywEmIqE",
    description: "Accessible label of the lock beside a private Slack channel in the picker",
  },
  typeInstead: {
    defaultMessage: "Type a channel ID or use a value from an earlier step",
    id: "PWrbMba98B",
    description:
      "Button under the Slack channel picker that swaps it for a text box, for a channel that is not listed or one an earlier workflow step gives",
  },
  pickInstead: {
    defaultMessage: "Choose from your Slack channels",
    id: "6aBL3Iw5vv",
    description:
      "Button under the typed Slack channel box that swaps it for the list of the workspace's channels",
  },
  listHelp: {
    defaultMessage:
      "A private channel is listed once the Hyperlocalise app has been added to it in Slack.",
    id: "7c60mrKYL1",
    description: "Help at the foot of the Slack channel picker's list",
  },
});
