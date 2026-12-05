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
    defaultMessage:
      "Give the task to one person, to whoever claims it first, or let Hyperlocalise pick someone when it opens. Whoever has it now keeps it.",
    id: "aZJDJaX3Zs",
    description: "Description of the dialog where a manager changes who a task is for",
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
    defaultMessage: "Choose the person with the Assignee field.",
    id: "fI6Wom3aSc",
    description: "Hint under the One person option in the task audience dialog",
  },
  modeClaim: {
    defaultMessage: "First to claim it",
    id: "vvXp8b0GKm",
    description: "Option: anyone in the chosen people and teams can claim the task",
  },
  modeAuto: {
    defaultMessage: "Assign automatically",
    id: "tUahkfMChW",
    description: "Option: Hyperlocalise gives the task to one of the chosen people when it opens",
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
  strategyRoundRobin: {
    defaultMessage: "Take turns",
    id: "4f23FkgaXT",
    description: "Auto-assign option: each person in turn",
  },
  strategyFirst: {
    defaultMessage: "First in the list",
    id: "D3KnlHLD7X",
    description: "Auto-assign option: the first person in the list who can take it",
  },
  assigneesLabel: {
    defaultMessage: "People and teams",
    id: "Imveq8F0gR",
    description: "Label of the list of people and teams a task is for",
  },
  kindLabel: {
    defaultMessage: "Type of row {index}",
    id: "Gyeilpy3lt",
    description: "Accessible label of the person-or-team select in a row of the task audience",
  },
  person: {
    defaultMessage: "Person",
    id: "g7J1Zelk5e",
    description: "Task audience row type: one person",
  },
  team: {
    defaultMessage: "Team",
    id: "YuQnhSywJH",
    description: "Task audience row type: a team",
  },
  choosePerson: {
    defaultMessage: "Choose a person",
    id: "Djomzt48ax",
    description: "Placeholder of the person select in a task audience row",
  },
  chooseTeam: {
    defaultMessage: "Choose a team",
    id: "BydAD9qkZj",
    description: "Placeholder of the team select in a task audience row",
  },
  removeRow: {
    defaultMessage: "Remove row {index}",
    id: "GimbvwJAM2",
    description: "Accessible label of the button that removes a row of the task audience",
  },
  rolesLabel: {
    defaultMessage: "Only these roles",
    id: "XxIrJVeKG5",
    description: "Legend of the role checkboxes in a task audience row",
  },
  rolesHint: {
    defaultMessage:
      "Tick roles to narrow a row to people with those roles. Leave all unticked for any role.",
    id: "ykfeyOPLsI",
    description: "Hint under the task audience rows about the role checkboxes",
  },
  roleAdmin: {
    defaultMessage: "Admin",
    id: "Z9HFVp+nlr",
    description: "Workspace role name in the task audience dialog",
  },
  roleLocalizationManager: {
    defaultMessage: "Localization manager",
    id: "twTvvxBEK+",
    description: "Workspace role name in the task audience dialog",
  },
  roleDeveloper: {
    defaultMessage: "Developer",
    id: "0OkNUyhdTU",
    description: "Workspace role name in the task audience dialog",
  },
  roleReviewer: {
    defaultMessage: "Reviewer",
    id: "i0hKs5jT2+",
    description: "Workspace role name in the task audience dialog",
  },
  roleTranslator: {
    defaultMessage: "Translator",
    id: "INlwISRHsV",
    description: "Workspace role name in the task audience dialog",
  },
  addRow: {
    defaultMessage: "Add person or team",
    id: "TWqymQSya8",
    description: "Button that adds a row to the task audience",
  },
  claimWithinLabel: {
    defaultMessage: "Tell me if nobody has it after (hours)",
    id: "60txxorxvB",
    description:
      "Number of hours after which the task's creator and localization managers are told nobody has the task",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "OZ7sdoWgND",
    description: "Button that closes the task audience dialog without saving",
  },
  save: {
    defaultMessage: "Save",
    id: "wt1W7lOL90",
    description: "Button that saves who a task is for",
  },
  saved: {
    defaultMessage: "Saved who does this task",
    id: "jhU2hC9G6o",
    description: "Toast after a manager changes who a task is for",
  },
  saveFailed: {
    defaultMessage: "Could not change who does this task",
    id: "43q2zG1yY0",
    description: "Error when changing who a task is for fails",
  },
});
