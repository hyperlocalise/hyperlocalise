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
  modeUnassigned: {
    defaultMessage: "Nobody yet",
    id: "HsUOkbsnIr",
    description: "Job template step assignment option: the task is left for a manager to give out",
  },
  modeUnassignedHint: {
    defaultMessage: "A manager gives the task to someone later.",
    id: "IUUW2geyN1",
    description: "Explains the Nobody yet option for who does a job template step",
  },
  modeAtApply: {
    defaultMessage: "Choose when applying",
    id: "uiq4gMJujT",
    description:
      "Job template step assignment option: whoever applies the template says who does the step",
  },
  modeAtApplyHint: {
    defaultMessage: "You choose someone each time you make a job.",
    id: "IXpWQvCIzp",
    description: "Explains the Choose when applying option for who does a job template step",
  },
  personLabel: {
    defaultMessage: "Person",
    id: "Pazx7V6VKc",
    description: "Label of the person who does a job template step given to one person",
  },
  choosePerson: {
    defaultMessage: "Choose a person",
    id: "ITZ1h8IALc",
    description: "In place of the person who does a job template step, while nobody is chosen",
  },
  searchPeople: {
    defaultMessage: "Search by name or email",
    id: "+628Q+KK3Q",
    description: "Search field above the people who can do a job template step",
  },
  personLeft: {
    defaultMessage: "Someone who left the workspace",
    id: "Kyw+GN8ymP",
    description: "In place of a name: the person of a job template step is no longer a member",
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
