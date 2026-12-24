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
  modeDirect: {
    defaultMessage: "One person",
    id: "owU6knfFcV",
    description: "Option: the task goes to one person, chosen with the Assignee field",
  },
  modeDirectHint: {
    defaultMessage: "Choose them in the Assignee field of the task.",
    id: "FfCkCm6nbS",
    description: "Explains the One person option for who does a task",
  },
  modeClaim: {
    defaultMessage: "First to claim it",
    id: "vvXp8b0GKm",
    description: "Option: anyone in the chosen people and teams can claim the task",
  },
  modeClaimHint: {
    defaultMessage: "Everyone below sees the task, and the first to claim it does it.",
    id: "7g3+uoojUW",
    description: "Explains the First to claim it option for who does a task",
  },
  modeAuto: {
    defaultMessage: "Assign automatically",
    id: "tUahkfMChW",
    description: "Option: Hyperlocalise gives the task to one of the chosen people when it opens",
  },
  modeAutoHint: {
    defaultMessage: "Hyperlocalise picks one of the people below when the task opens.",
    id: "x0p6353oiL",
    description: "Explains the Assign automatically option for who does a task",
  },
  strategyLabel: {
    defaultMessage: "How to pick",
    id: "cFJ8cyupL5",
    description: "Label of the select for how Hyperlocalise picks the person it assigns",
  },
  strategyLeastBusy: {
    defaultMessage: "Least busy",
    id: "ZOgh3tFN+j",
    description: "Auto-assign option: the person with the fewest open jobs",
  },
  strategyLeastBusyHint: {
    defaultMessage: "The person with the fewest open jobs.",
    id: "fq3qo8p5az",
    description: "Explains the Least busy option for picking a person",
  },
  strategyRoundRobin: {
    defaultMessage: "Take turns",
    id: "4f23FkgaXT",
    description: "Auto-assign option: each person in turn",
  },
  strategyRoundRobinHint: {
    defaultMessage: "Each person in turn.",
    id: "4NW7eZoiTU",
    description: "Explains the Take turns option for picking a person",
  },
  strategyFirst: {
    defaultMessage: "First in the list",
    id: "D3KnlHLD7X",
    description: "Auto-assign option: the first person in the list who can take it",
  },
  strategyFirstHint: {
    defaultMessage: "The first person below who can take it.",
    id: "yEgqOwi8P9",
    description: "Explains the First in the list option for picking a person",
  },
  assigneesLabel: {
    defaultMessage: "People and teams",
    id: "Imveq8F0gR",
    description: "Label of the list of people and teams a task is for",
  },
  nobodyChosen: {
    defaultMessage: "Add a person or team first.",
    id: "Vs++rgWJe+",
    description: "In the footer of the task audience dialog, while nobody is chosen",
  },
  choicesFailed: {
    defaultMessage: "Couldn't load the people and teams",
    id: "px3iShtcSe",
    description: "In the list of people and teams to add to a task, when it did not load",
  },
  claimWithinLabel: {
    defaultMessage: "Remind after hours",
    id: "iCijMfuCSi",
    description:
      "Label of the number of hours after which people are reminded of a task that nobody has",
  },
  claimWithinNever: {
    defaultMessage: "Never",
    id: "pKVtrXEpEI",
    description: "In the empty field for the number of hours: nobody is reminded",
  },
  claimWithinHelp: {
    defaultMessage:
      "If nobody has the task by then, we tell the person who made it and the localization managers.",
    id: "zdmd3ZBTED",
    description:
      "Help under the number of hours after which people are reminded of a task that nobody has",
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
