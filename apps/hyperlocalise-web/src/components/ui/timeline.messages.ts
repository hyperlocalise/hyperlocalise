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

export const timelineMessages = defineMessages({
  today: {
    defaultMessage: "Today",
    id: "7Q9UXCQfc/",
    description: "Heading over what happened today in a history",
  },
  yesterday: {
    defaultMessage: "Yesterday",
    id: "Qsc6SYflNz",
    description: "Heading over what happened yesterday in a history",
  },
  agentName: {
    defaultMessage: "Hyperlocalise agent",
    id: "XDqMeFllDn",
    description: "Who made a change in a history, when it was the Hyperlocalise agent",
  },
  apiKeyName: {
    defaultMessage: "{name} (API key)",
    id: "sZTDX7WIyx",
    description:
      "Who made a change in a history, when it was made with an API key. {name} is the key's owner, or the key's name",
  },
  loading: {
    defaultMessage: "Loading history…",
    id: "FWXni7slqt",
    description: "Read by screen readers while a history loads",
  },
});
