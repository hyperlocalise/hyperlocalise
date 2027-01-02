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

export const issueTextConflictMessages = defineMessages({
  titleChanged: {
    defaultMessage: "Someone else changed the title while you were writing",
    id: "8YlFymg1vS",
    description:
      "Title of the note under a query's title when another person saved a new one meanwhile",
  },
  descriptionChanged: {
    defaultMessage: "Someone else changed the description while you were writing",
    id: "shPbUv4KgZ",
    description:
      "Title of the note under a query's description when another person saved a new one meanwhile",
  },
  detail: {
    defaultMessage:
      "Nothing is lost. Your text is still in the field and is not saved yet. Choose which text stays.",
    id: "tbFk+xvk0X",
    description: "In the note under a query's title or description that two people changed at once",
  },
  someoneElse: {
    defaultMessage: "Someone else",
    id: "LEg9UXcPCh",
    description: "Label beside the text of a query that another person saved",
  },
  saved: {
    defaultMessage: "Saved",
    id: "yF1QsuL5Fi",
    description: "Under Someone else, beside the text of a query that they saved",
  },
  you: {
    defaultMessage: "You",
    id: "3KEgH33EOh",
    description: "Label beside the person's own text of a query, under the one someone else saved",
  },
  notSaved: {
    defaultMessage: "Not saved",
    id: "22ewjcUM9C",
    description: "Under You, beside the person's own text of a query that is not saved",
  },
  cleared: {
    defaultMessage: "The text was removed.",
    id: "AQOrETtwXd",
    description: "Stands in for a query's title or description when it was emptied",
  },
  keepMine: {
    defaultMessage: "Keep mine",
    id: "vP1v+HtYpn",
    description:
      "Button that saves the person's own text of a query over the one someone else saved",
  },
  takeTheirs: {
    defaultMessage: "Take theirs",
    id: "zhV9hH7C7m",
    description:
      "Button that drops the person's own text of a query for the one someone else saved",
  },
  tookTheirs: {
    defaultMessage: "Your text was replaced with theirs",
    id: "LS3jd9h6Oy",
    description:
      "Shown under a query's title or description after the person took the text someone else saved",
  },
  undo: {
    defaultMessage: "Undo",
    id: "+1dooAy2GC",
    description:
      "Button that puts the person's own text of a query back after they took someone else's",
  },
});
