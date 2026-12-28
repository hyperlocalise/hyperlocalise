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
    defaultMessage: "Channel ID",
    id: "FxNFbqpNBI",
    description: "Label for the Slack channel ID input",
  },
  channelIdPlaceholder: {
    defaultMessage: "C0123456789",
    id: "/69jKTmJ4I",
    description: "Placeholder for the Slack channel ID input",
  },
  channelIdHelp: {
    defaultMessage:
      "Paste the channel ID from Slack. Open the channel, click the channel name, then copy the ID at the bottom of the About tab. The app must be invited to private channels.",
    id: "7w0EIy2MLW",
    description: "Help text for entering a Slack channel ID",
  },
  verifyingChannel: {
    defaultMessage: "Verifying channel...",
    id: "0AwFQKS1li",
    description: "Status while a Slack channel ID is being verified",
  },
  invalidChannelId: {
    defaultMessage: "Enter a valid Slack channel ID, such as C0123456789.",
    id: "Jsu6BbXJ5w",
    description: "Error when the Slack channel ID format is invalid",
  },
  channelNotFound: {
    defaultMessage:
      "Channel not found or the app is not a member. For private channels, invite the Hyperlocalise app first.",
    id: "WAbDlyKYQP",
    description: "Error when conversations.info does not resolve the channel ID",
  },
  slackChannelVerifyFailed: {
    defaultMessage: "Couldn't verify this channel. Try again.",
    id: "tK+W4vt8wF",
    description: "Error when Slack channel verification fails unexpectedly",
  },
  privateChannelSuffix: {
    defaultMessage: "#{name} (private)",
    id: "PYB6jMwARG",
    description: "Slack channel option label for a private channel",
  },
  publicChannelLabel: {
    defaultMessage: "#{name}",
    id: "ZH8KR1tpOB",
    description: "Slack channel option label for a public channel",
  },
});
