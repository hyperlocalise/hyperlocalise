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
    defaultMessage: "Who does this task",
    id: "HV+ftufj0D",
    description: "Title of the dialog where a manager changes who a task is for",
  },
  description: {
    defaultMessage: "Whoever has the task now keeps it.",
    id: "4Vo2bpkpIm",
    description: "Line under the title of the dialog where a manager changes who a task is for",
  },
  modeLabel: {
    defaultMessage: "Who does it",
    id: "N8iQlVmO8z",
    description: "Label of the select for how a task is given out",
  },
  modeDirectHint: {
    defaultMessage: "Choose them in the Assignee field of the task.",
    id: "FfCkCm6nbS",
    description: "Explains the One person option for who does a task",
  },
  nobodyChosen: {
    defaultMessage: "Add a person or team first.",
    id: "Vs++rgWJe+",
    description: "In the footer of the task audience dialog, while nobody is chosen",
  },
  claimWithinWrong: {
    defaultMessage: "Enter a whole number from 1 to {max}",
    id: "CX3q8pRVON",
    description: "Error under the number of hours, when it is not a number the task can take",
  },
  save: {
    defaultMessage: "Save",
    id: "wt1W7lOL90",
    description: "Button that saves who a task is for",
  },
  saveFailed: {
    defaultMessage: "Couldn't change who does this task",
    id: "FRTo89s47a",
    description: "Error when changing who a task is for fails",
  },
});
