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
"use client";

import { defineMessages } from "react-intl";

export const taskAnswerMessages = defineMessages({
  accept: {
    defaultMessage: "Accept",
    id: "apq41RJ+OH",
    description: "Button on a task given to the reader: say they will do it",
  },
  decline: {
    defaultMessage: "Decline",
    id: "9oz9HXioPy",
    description: "Button on a task given or offered to the reader: say they will not do it",
  },
  giveBack: {
    defaultMessage: "Give back",
    id: "5i6dIeeujV",
    description: "Button on a task the reader accepted earlier: say they cannot do it after all",
  },
  accepted: {
    defaultMessage: "Task accepted",
    id: "gXjYv4qCoo",
    description: "Shown for two seconds under the page's buttons after the reader accepts a task",
  },
  declined: {
    defaultMessage: "Task declined",
    id: "0omk4thQsV",
    description: "Shown for a moment after the reader declines a task",
  },
  acceptFailed: {
    defaultMessage: "Couldn't accept this task",
    id: "5Us6mtX1x0",
    description: "Error when accepting a task fails",
  },
  declineFailed: {
    defaultMessage: "Couldn't decline this task",
    id: "VfxBEF89dj",
    description: "Error when declining a task fails",
  },
  noLongerYours: {
    defaultMessage: "This task is finished or is no longer yours to answer",
    id: "FDV1+GA/iG",
    description:
      "Error when the reader accepts or declines a task that was finished, cancelled or given to someone else meanwhile",
  },
  declineTitle: {
    defaultMessage: "Decline this task?",
    id: "eaoxabXr/5",
    description: "Title of the dialog that asks why the reader declines a task",
  },
  giveBackTitle: {
    defaultMessage: "Give this task back?",
    id: "uDi0jFp2Da",
    description: "Title of the dialog that asks why the reader gives a task back",
  },
  declineDescription: {
    defaultMessage:
      "It goes to someone else, or to the people who hand out the work. What you have saved is kept.",
    id: "ESJPq74hnX",
    description: "Text of the dialog for declining or giving back a task: what happens next",
  },
  reasonLabel: {
    defaultMessage: "Reason (optional)",
    id: "tC6Mk5mOgr",
    description: "Label of the text field for why the reader declines a task",
  },
  reasonHelp: {
    defaultMessage: "The people who manage the project can read it.",
    id: "gjWmWPKxtt",
    description: "Help under the reason field: who sees what the reader writes",
  },
  declining: {
    defaultMessage: "Declining",
    id: "khupnr/DRk",
    description: "Label on the button while a task is being declined",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "0VLe6qcQ9o",
    description: "Button that closes the dialog without declining the task",
  },
  answerLabel: {
    defaultMessage: "Answer",
    id: "nIaPObmx/V",
    description: "Label in a task's details for whether its owner accepted it",
  },
  answerAccepted: {
    defaultMessage: "Accepted {date}",
    id: "Ugwwh5u7on",
    description: "In a task's details: its owner accepted it, and when",
  },
  answerPending: {
    defaultMessage: "No answer yet",
    id: "mG+WzyGu6S",
    description: "In a task's details: its owner has neither accepted nor declined it",
  },
  declinedByLabel: {
    defaultMessage: "Declined by",
    id: "1F+1nYd9T7",
    description: "Label in a task's details for the people who declined it",
  },
  declinedByWithReason: {
    defaultMessage: "{name}: {reason}",
    id: "LROrt83OSj",
    description: "In a task's details: someone who declined it, and why in their own words",
  },
});
