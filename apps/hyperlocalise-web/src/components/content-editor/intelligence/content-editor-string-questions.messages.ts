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

export const contentEditorStringQuestionsMessages = defineMessages({
  title: {
    defaultMessage: "Your questions",
    id: "QBXNiOAzC6",
    description:
      "Heading in Key details above the questions a translator asked the project's team about the open string",
  },
  hint: {
    defaultMessage: "Not sure what this string means? The project's team can answer here.",
    id: "v1Q48pbyf+",
    description: "Shown under the Your questions heading when the translator has asked nothing yet",
  },
  ask: {
    defaultMessage: "Ask a question",
    id: "ybVj3hX2Dx",
    description:
      "Button in Key details that opens a field for asking the project's team about the open string",
  },
  questionLabel: {
    defaultMessage: "Your question",
    id: "94vlUFQdb8",
    description: "Label of the field where a translator asks about the open string",
  },
  questionPlaceholder: {
    defaultMessage: "For example: Is this a button or a heading?",
    id: "J7TGnfTRTO",
    description: "Placeholder of the field where a translator asks about the open string",
  },
  sendHint: {
    defaultMessage: "Ctrl or ⌘ + Enter to send, Esc to cancel.",
    id: "dWeG7Z67MY",
    description: "Keyboard hint under the field where a translator asks about the open string",
  },
  send: {
    defaultMessage: "Send question",
    id: "4EVz/rTpvM",
    description: "Button that sends the translator's question to the project's team",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "q9tR5nIqAr",
    description: "Button that closes the question field without sending",
  },
  sendFailed: {
    defaultMessage: "Your question was not sent. Try again.",
    id: "L2pM4fjI4W",
    description: "Error under the question field when sending failed",
  },
  loading: {
    defaultMessage: "Loading your questions",
    id: "aag5XF1R+k",
    description: "Read aloud while the translator's earlier questions about the string load",
  },
  loadFailed: {
    defaultMessage: "Your questions could not be loaded.",
    id: "IkLiKgIjSt",
    description: "Error in Key details when the translator's earlier questions did not load",
  },
  tryAgain: {
    defaultMessage: "Try again",
    id: "xTefT2WVzF",
    description: "Button that loads the translator's questions again after an error",
  },
  statusWaiting: {
    defaultMessage: "Waiting for an answer",
    id: "4C5uXpovZn",
    description: "Status of a translator's question that nobody has answered yet",
  },
  statusAnswered: {
    defaultMessage: "Answered",
    id: "CaRGH8Ou4x",
    description: "Status of a translator's question that has at least one answer",
  },
  statusResolved: {
    defaultMessage: "Resolved",
    id: "I5mFscBItL",
    description: "Status of a translator's question that the project's team has settled",
  },
  statusClosed: {
    defaultMessage: "Closed without a change",
    id: "wiqeEmeAEY",
    description: "Status of a translator's question that the project's team will not act on",
  },
  askedAt: {
    defaultMessage: "· asked {time}",
    id: "opic81erl0",
    description:
      "After the status of a translator's question. time is how long ago it was asked, such as: 5 minutes ago",
  },
  unknownAuthor: {
    defaultMessage: "Someone in the team",
    id: "AxBknjZ4p8",
    description: "Stands for the name of a person who answered a question and has no name set",
  },
});
