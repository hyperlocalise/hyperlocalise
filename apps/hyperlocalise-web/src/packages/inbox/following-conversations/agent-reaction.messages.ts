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

export const agentReactionMessages = defineMessages({
  seen: {
    id: "e2ZnhYrlhK",
    defaultMessage: "Hyperlocalise is on it",
    description: "What the eyes emoji means that the AI agent puts on a message it started on",
  },
  tookOn: {
    id: "U6cbp3xN9R",
    defaultMessage: "Hyperlocalise took on {languages}",
    description:
      "What the flags mean that the AI agent puts on a message. languages is a list of language names",
  },
  heart: {
    id: "I/9w8Z8mH2",
    defaultMessage: "Hyperlocalise reacted with a heart",
    description: "Read aloud and shown on hover for the heart the AI agent puts on a thank-you",
  },
  party: {
    id: "XzxBeykyR+",
    defaultMessage: "Hyperlocalise reacted with a party popper",
    description: "Read aloud and shown on hover for the emoji the AI agent puts on good news",
  },
});
