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

export const inboxPanelErrorBoundaryMessages = defineMessages({
  listTitle: {
    defaultMessage: "Couldn't load the conversation list",
    id: "xvAuueMQ1W",
    description: "Error boundary title when the inbox list panel crashes",
  },
  messagesTitle: {
    defaultMessage: "Couldn't load messages",
    id: "vilugi6ufU",
    description: "Error boundary title when the inbox messages panel crashes",
  },
  composerTitle: {
    defaultMessage: "Couldn't load the reply composer",
    id: "WckbZE73co",
    description: "Error boundary title when the inbox reply composer crashes",
  },
  description: {
    defaultMessage:
      "Something went wrong in this panel. You can retry or keep working in the other panels.",
    id: "TIsb5WlP88",
    description: "Error boundary description when an inbox panel crashes",
  },
  retry: {
    defaultMessage: "Try again",
    id: "cbNqGo9VKV",
    description: "Button label to retry rendering a crashed inbox panel",
  },
});
