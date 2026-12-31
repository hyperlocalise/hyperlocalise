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

export const connectedAgentsMessages = defineMessages({
  title: {
    defaultMessage: "Connected agents",
    id: "vK+FFgJC8H",
    description: "Heading of the list of a person's own agents on account settings",
  },
  description: {
    defaultMessage:
      "Agents that work as you in this workspace through MCP. Disconnect any you don't recognize or no longer use.",
    id: "ASQbZ9dVZ9",
    description: "Text under the Connected agents heading on account settings",
  },
  loading: {
    defaultMessage: "Loading connected agents…",
    id: "PSzEa+REas",
    description: "Read by screen readers while the list of connected agents loads",
  },
  loadFailed: {
    defaultMessage: "Couldn't load your connected agents",
    id: "8CadT/PO4D",
    description: "Error in place of the list of connected agents on account settings",
  },
  empty: {
    defaultMessage: "You have no connected agents in this workspace.",
    id: "tNfcdlU2WU",
    description: "Shown on account settings when the person has connected no agent",
  },
  unknownAgent: {
    defaultMessage: "Unknown agent",
    id: "r65j5kOMgK",
    description: "Name of a connected agent that did not say what it is called",
  },
  connected: {
    defaultMessage: "Connected {when}",
    id: "PsOzlNNRM4",
    description:
      "When a person connected an agent. {when} is a time inside a sentence, such as 5 minutes ago",
  },
  lastUsed: {
    defaultMessage: "Last used {when}",
    id: "C7a1CFoqQC",
    description:
      "When a connected agent was last used. {when} is a time inside a sentence, such as 5 minutes ago",
  },
  disconnect: {
    defaultMessage: "Disconnect",
    id: "MFmcNa2jwe",
    description: "Button beside a connected agent on account settings",
  },
  disconnectNamed: {
    defaultMessage: "Disconnect {name}",
    id: "9PUOBMPwC6",
    description:
      "Name for screen readers of the button beside a connected agent, and the button that confirms it. {name} is the agent",
  },
  confirmTitle: {
    defaultMessage: "Disconnect {name}?",
    id: "B3zCZiP1n9",
    description: "Title of the question before an agent is disconnected. {name} is the agent",
  },
  confirmDescription: {
    defaultMessage:
      "It stops working at once. To use it here again, connect it and sign in. Your other agents keep working.",
    id: "h8go7HbdcN",
    description: "Text of the question before an agent is disconnected",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "/Arj3oNpTh",
    description: "Button that keeps the agent connected",
  },
  disconnected: {
    defaultMessage: "Disconnected",
    id: "14ZYVRVEZM",
    description: "Beside the name of an agent for a moment after it was disconnected",
  },
  disconnectFailed: {
    defaultMessage: "Couldn't disconnect {name}",
    id: "kvA+NskILI",
    description: "Error when an agent could not be disconnected. {name} is the agent",
  },
});
