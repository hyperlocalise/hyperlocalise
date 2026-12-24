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
    defaultMessage: "Your queries",
    id: "6UlxUtJE+O",
    description:
      "Heading in Key details above the queries a translator sent to the project's team about the open string",
  },
  hint: {
    defaultMessage:
      "Not sure what this string means? Create a query, and the project's team can answer here.",
    id: "cy0WjjSRtz",
    description: "Shown under the Your queries heading when the translator has created none yet",
  },
  ask: {
    defaultMessage: "New query",
    id: "FLYIMI1pKD",
    description:
      "Button in Key details that opens a field for asking the project's team about the open string",
  },
  questionLabel: {
    defaultMessage: "Your query",
    id: "Mu+toPAMs0",
    description: "Label of the field where a translator asks about the open string",
  },
  questionPlaceholder: {
    defaultMessage: "For example: Is this a button or a heading?",
    id: "J7TGnfTRTO",
    description: "Placeholder of the field where a translator asks about the open string",
  },
  sendHint: {
    defaultMessage: "Ctrl or ⌘ + Enter to create, Esc to cancel.",
    id: "jfJjT/0TJS",
    description: "Keyboard hint under the field where a translator asks about the open string",
  },
  send: {
    defaultMessage: "Create query",
    id: "WNKyKjRmXF",
    description: "Button that sends the translator's query to the project's team",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "lbzmmIbcOa",
    description: "Button that closes the query field without creating the query",
  },
  sendFailed: {
    defaultMessage: "Your query was not created. Try again.",
    id: "yaJInMlABP",
    description: "Error under the query field when creating it failed",
  },
  loading: {
    defaultMessage: "Loading your queries",
    id: "XUpVbOrJ/U",
    description: "Read aloud while the translator's earlier queries about the string load",
  },
  loadFailed: {
    defaultMessage: "Your queries could not be loaded.",
    id: "tH2nDajU4y",
    description: "Error in Key details when the translator's earlier queries did not load",
  },
  tryAgain: {
    defaultMessage: "Try again",
    id: "tFxg6TYwAG",
    description: "Button that loads the translator's queries again after an error",
  },
  statusWaiting: {
    defaultMessage: "Waiting for an answer",
    id: "5wv1Gisa35",
    description: "Status of a translator's query that nobody has answered yet",
  },
  statusAnswered: {
    defaultMessage: "Answered",
    id: "+J3dCZUfkN",
    description: "Status of a translator's query that has at least one answer",
  },
  statusResolved: {
    defaultMessage: "Resolved",
    id: "wm492YHQ2a",
    description: "Status of a translator's query that the project's team has settled",
  },
  statusClosed: {
    defaultMessage: "Closed without a change",
    id: "APEmZKJ6Re",
    description: "Status of a translator's query that the project's team will not act on",
  },
  createdAt: {
    defaultMessage: "Created {time}",
    id: "RYpEBm0fBB",
    description:
      "Under a translator's query. time is how long ago it was created, such as: 5 minutes ago",
  },
  answer: {
    defaultMessage: "Answer",
    id: "0oTg7bMQC+",
    description: "Label above an answer to a translator's query",
  },
  answeredBy: {
    defaultMessage: "{name} · {time}",
    id: "agMVbakPuu",
    description:
      "Under an answer to a translator's query. name is who answered and time is how long ago",
  },
  unknownAuthor: {
    defaultMessage: "Someone in the team",
    id: "6gftwoWp0s",
    description: "Stands for the name of a person who answered a query and has no name set",
  },
});
