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

export const taskAudienceDialogMessages = defineMessages({
  title: {
    defaultMessage: "Who does this job",
    id: "i2CkJlUTeL",
    description: "Title of the dialog where a manager changes who a job is for",
  },
  description: {
    defaultMessage: "Whoever has the job now keeps it.",
    id: "T80+ipId6Y",
    description: "Line under the title of the dialog where a manager changes who a job is for",
  },
  modeLabel: {
    defaultMessage: "Who does it",
    id: "ZEA/smPaTo",
    description: "Label of the select for how a job is given out",
  },
  modeDirectHint: {
    defaultMessage: "Choose them in the Assignee field of the job.",
    id: "InfJOkEx66",
    description: "Explains the One person option for who does a job",
  },
  nobodyChosen: {
    defaultMessage: "Add at least one person or team.",
    id: "JFg+zvlaXa",
    description: "Error when the job audience dialog is saved while nobody is chosen",
  },
  claimWithinWrong: {
    defaultMessage: "Enter a whole number from 1 to {max}",
    id: "PGLnPawiC1",
    description: "Error under the number of hours, when it is not a number the job can take",
  },
  save: {
    defaultMessage: "Save",
    id: "WOFphmEAvJ",
    description: "Button that saves who a job is for",
  },
  saveFailed: {
    defaultMessage: "Couldn't change who does this job",
    id: "fAh8q21zdQ",
    description: "Error when changing who a job is for fails",
  },
});
