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

export const askAgentMessages = defineMessages({
  label: {
    defaultMessage: "Ask the agent to change the words",
    id: "fm3Rsy6TN/",
    description: "Accessible name of the field under the words of an image or a video",
  },
  placeholder: {
    defaultMessage: "Ask the agent, such as “Make text {number} shorter”",
    id: "yjyxMzif0w",
    description: "Hint in that field. {number} is the number of the picked text",
  },
  send: {
    defaultMessage: "Ask the agent",
    id: "rt5Qs8Mzy2",
    description: "Accessible name of the button that sends a question to the agent",
  },
  working: {
    defaultMessage: "The agent is working on the words…",
    id: "hu0KS/nvQZ",
    description: "Under the words of a picture, while the agent answers",
  },
  openChat: {
    defaultMessage: "Open chat",
    id: "f48q3aKTnR",
    description: "Button that opens the whole conversation with the agent",
  },
  changed: {
    defaultMessage:
      "{count, plural, one {The agent changed # text} other {The agent changed # texts}}",
    id: "z2eJB3IU6R",
    description: "Above the buttons Keep all and Undo all",
  },
  keepAll: {
    defaultMessage: "Keep all",
    id: "jEQOjOPAbk",
    description: "Button that keeps every text the agent changed",
  },
  undoAll: {
    defaultMessage: "Undo all",
    id: "+z+hlGKbj8",
    description: "Button that brings back every text the agent changed",
  },
  byAgent: {
    defaultMessage: "Changed by the agent",
    id: "w9oH9kKFVw",
    description: "Before the old and new words of one text of a picture",
  },
  offered: {
    defaultMessage: "You changed this text too. The agent suggests:",
    id: "Jg6Jk8N0iC",
    description: "Before words of the agent that are not in the text yet",
  },
  keep: {
    defaultMessage: "Keep",
    id: "cVdVukAPdK",
    description: "Button that keeps the agent's words for one text",
  },
  undo: {
    defaultMessage: "Undo",
    id: "fsPsaMe9y7",
    description: "Button that brings back the words from before the agent changed them",
  },
  use: {
    defaultMessage: "Use",
    id: "JzAFjAbgzJ",
    description: "Button that puts the agent's words in place of the person's own",
  },
  dismiss: {
    defaultMessage: "Dismiss",
    id: "lfZVeY2yWQ",
    description: "Button that leaves the agent's words and keeps the person's own",
  },
  forText: {
    defaultMessage: "{action}, text {number}",
    id: "IP1M5q8d+K",
    description:
      "Accessible name of the buttons Keep, Undo, Use and Dismiss beside one text of a picture",
  },
});
