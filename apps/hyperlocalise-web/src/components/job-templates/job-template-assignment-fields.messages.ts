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

export const jobTemplateAssignmentFieldsMessages = defineMessages({
  modeLabel: {
    defaultMessage: "Who does it",
    id: "zbhZYkdwy8",
    description: "Label of the select for how a job template step's task is given out",
  },
  modeDirect: {
    defaultMessage: "One person",
    id: "SscIbnNgbb",
    description: "Job template step assignment option: one chosen person gets the task",
  },
  modeClaim: {
    defaultMessage: "First to claim it",
    id: "4VTLV8pbMt",
    description: "Job template step assignment option: the first of some people and teams to claim",
  },
  modeAuto: {
    defaultMessage: "Pick someone automatically",
    id: "3VIJVLho4A",
    description:
      "Job template step assignment option: Hyperlocalise picks one of some people and teams",
  },
  modeUnassigned: {
    defaultMessage: "Nobody yet",
    id: "HsUOkbsnIr",
    description: "Job template step assignment option: the task is left for a manager to give out",
  },
  modeAtApply: {
    defaultMessage: "Choose when applying",
    id: "uiq4gMJujT",
    description:
      "Job template step assignment option: whoever applies the template says who does the step",
  },
  personLabel: {
    defaultMessage: "Person",
    id: "3z7CiDxqQf",
    description: "Label of the person select for a job template step given to one person",
  },
  choosePerson: {
    defaultMessage: "Choose a person",
    id: "xCJImppDqV",
    description: "Placeholder of a person select in a job template step",
  },
  chooseTeam: {
    defaultMessage: "Choose a team",
    id: "1/jqQrX9FN",
    description: "Placeholder of a team select in a job template step",
  },
  audienceLabel: {
    defaultMessage: "People and teams",
    id: "4XQ8KlmcOe",
    description: "Label of the list of people and teams a job template step's task is for",
  },
  person: {
    defaultMessage: "Person",
    id: "z2FrFM7M04",
    description: "Option of a job template audience row: the row names a person",
  },
  team: {
    defaultMessage: "Team",
    id: "YH2DcdzsRU",
    description: "Option of a job template audience row: the row names a team",
  },
  kindLabel: {
    defaultMessage: "Row {index}: person or team",
    id: "ZWuPwaFb+2",
    description: "Accessible label of the person-or-team select of a job template audience row",
  },
  removeRow: {
    defaultMessage: "Remove row {index}",
    id: "JAmPniUeqw",
    description: "Accessible label of the button that removes a job template audience row",
  },
  addRow: {
    defaultMessage: "Add person or team",
    id: "Du9E040mW5",
    description: "Button that adds a row to a job template step's people and teams",
  },
  strategyLabel: {
    defaultMessage: "How to pick",
    id: "M8Q+9odUb0",
    description: "Label of the select for how Hyperlocalise picks someone for a job template step",
  },
  strategyLeastBusy: {
    defaultMessage: "Least busy",
    id: "++yfjJGUIV",
    description: "Auto-assign strategy: whoever has the fewest open tasks",
  },
  strategyRoundRobin: {
    defaultMessage: "Take turns",
    id: "Ivslk9xYqJ",
    description: "Auto-assign strategy: round robin",
  },
  strategyFirst: {
    defaultMessage: "First in the list",
    id: "FZutiMlSjU",
    description: "Auto-assign strategy: the first eligible person in the list",
  },
  personRequired: {
    defaultMessage: "Choose a person.",
    id: "JUui3le+fK",
    description: "Error shown when a job template step given to one person has nobody chosen",
  },
  audienceRequired: {
    defaultMessage: "Add at least one person or team.",
    id: "PUc0yCkqDT",
    description: "Error shown when a job template step's claim or auto list is empty",
  },
});
