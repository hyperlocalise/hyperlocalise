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

export const slackChannelMessages = defineMessages({
  label: {
    defaultMessage: "Slack",
    id: "oI1UkSM/RL",
    description: "Name of the setting for notifications as Slack direct messages",
  },
  description: {
    defaultMessage: "Direct messages from Hyperlocalise, only to you.",
    id: "D7zWNTjABD",
    description:
      "Describes notifications as Slack direct messages, before and after they are connected",
  },
  connectedTo: {
    defaultMessage: "Direct messages from Hyperlocalise in {team}, only to you.",
    id: "/aGeFbGWDX",
    description:
      "Describes notifications as Slack direct messages. team is the name of the Slack workspace",
  },
  askAdmin: {
    defaultMessage: "This workspace has no Slack yet. An admin can connect it under Integrations.",
    id: "TSsiQWILaF",
    description: "Why someone cannot get notifications in Slack",
  },
  setUp: {
    defaultMessage: "This workspace has no Slack yet. Connect it under Integrations first.",
    id: "i8rfQv8KPX",
    description: "Why an admin cannot get notifications in Slack yet",
  },
  openIntegrations: {
    defaultMessage: "Open Integrations",
    id: "Bk2tkGLzXH",
    description: "Button that leads to the page where the workspace connects Slack",
  },
  connect: {
    defaultMessage: "Connect Slack",
    id: "zURdIyMCH0",
    description: "Button that starts notifications as Slack direct messages",
  },
  disconnect: {
    defaultMessage: "Disconnect",
    id: "3dxUsI1KcY",
    description: "Button that stops notifications as Slack direct messages",
  },
  connectError: {
    defaultMessage: "Couldn't connect Slack",
    id: "drj9wfeJSQ",
    description: "Title of the failure when connecting Slack for notifications",
  },
  disconnectError: {
    defaultMessage: "Couldn't disconnect Slack",
    id: "c/RJ+hIiCO",
    description: "Title of the failure when disconnecting Slack for notifications",
  },
  accountNotFound: {
    defaultMessage:
      "Nobody in your workspace's Slack uses {email}. Your Slack account needs the same email address as Hyperlocalise.",
    id: "ei+7aNn1Eg",
    description: "Why Slack could not be connected. email is the person's own address",
  },
  noAnswer: {
    defaultMessage: "Slack didn't take our message. Try again in a minute.",
    id: "mNcYA/m9lV",
    description: "Why Slack could not be connected",
  },
  loadError: {
    defaultMessage: "Couldn't load your Slack settings",
    id: "waswJ3Z8p7",
    description: "Shown in the notification settings when the state of Slack did not load",
  },
});
