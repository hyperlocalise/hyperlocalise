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
    id: "wAPIgw5tyw",
    description: "Button on a job given to the reader: say they will do it",
  },
  decline: {
    defaultMessage: "Decline",
    id: "90VKANst8Z",
    description: "Button on a job given or offered to the reader: say they will not do it",
  },
  giveBack: {
    defaultMessage: "Give back",
    id: "UfsFBvb0h2",
    description: "Button on a job the reader accepted earlier: say they cannot do it after all",
  },
  accepted: {
    defaultMessage: "Job accepted",
    id: "X4e567RV0L",
    description: "Shown for two seconds under the page's buttons after the reader accepts a job",
  },
  declined: {
    defaultMessage: "Job declined",
    id: "KETLh0JLSK",
    description: "Shown for a moment after the reader declines a job",
  },
  acceptFailed: {
    defaultMessage: "Couldn't accept this job",
    id: "kPdB3DoVwQ",
    description: "Error when accepting a job fails",
  },
  declineFailed: {
    defaultMessage: "Couldn't decline this job",
    id: "XvmcUqFjKe",
    description: "Error when declining a job fails",
  },
  noLongerYours: {
    defaultMessage: "This job is finished or is no longer yours to answer",
    id: "2ii1eBCJPv",
    description:
      "Error when the reader accepts or declines a job that was finished, cancelled or given to someone else meanwhile",
  },
  declineTitle: {
    defaultMessage: "Decline this job?",
    id: "b3kwHQGjpH",
    description: "Title of the dialog that asks why the reader declines a job",
  },
  giveBackTitle: {
    defaultMessage: "Give this job back?",
    id: "aw0oR8lz4P",
    description: "Title of the dialog that asks why the reader gives a job back",
  },
  declineDescription: {
    defaultMessage:
      "It goes to someone else, or to the people who hand out the work. What you have saved is kept.",
    id: "/TQ+Oiwawo",
    description: "Text of the dialog for declining or giving back a job: what happens next",
  },
  reasonLabel: {
    defaultMessage: "Reason (optional)",
    id: "P9fMb+dbc7",
    description: "Label of the text field for why the reader declines a job",
  },
  reasonPlaceholder: {
    defaultMessage: "Why? You can leave this empty.",
    id: "9+JreQC4hx",
    description: "In the empty field for why the reader declines a job",
  },
  reasonHelp: {
    defaultMessage: "The people who manage the project can read it.",
    id: "gjWmWPKxtt",
    description: "Help under the reason field: who sees what the reader writes",
  },
  answerLabel: {
    defaultMessage: "Answer",
    id: "KD9ClBz0Q3",
    description: "Label in a job's details for whether its owner accepted it",
  },
  answerAccepted: {
    defaultMessage: "Accepted {date}",
    id: "icucu4rV3U",
    description: "In a job's details: its owner accepted it, and when",
  },
  answerPending: {
    defaultMessage: "No answer yet",
    id: "yCnm1UT2N7",
    description: "In a job's details: its owner has neither accepted nor declined it",
  },
  declinedByLabel: {
    defaultMessage: "Declined by",
    id: "DttmUSvVs9",
    description: "Label in a job's details for the people who declined it",
  },
  declinedByWithReason: {
    defaultMessage: "{name}: {reason}",
    id: "k4qI1ZOnwb",
    description: "In a job's details: someone who declined it, and why in their own words",
  },
});
