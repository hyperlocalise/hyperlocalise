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

export const jobRowMenuMessages = defineMessages({
  actionsFor: {
    defaultMessage: "Actions for {name}",
    id: "BujDaw9RkB",
    description: "Name of the menu of a job, and of the button that opens it",
  },
  actionsForMany: {
    defaultMessage:
      "{count, plural, one {Actions for # selected job} other {Actions for # selected jobs}}",
    id: "bYlhwPamwU",
    description:
      "Name of the menu of a job while it and others are selected. The menu changes all of them.",
  },
  selectedJobs: {
    defaultMessage: "{count, plural, one {# selected job} other {# selected jobs}}",
    id: "n0YxCm8fyl",
    description:
      "First line in the menu of a job while several jobs are selected: how many jobs the menu changes",
  },
  openJob: {
    defaultMessage: "Open job",
    id: "Da+eZ9MSt5",
    description: "Item in the menu of a job that opens its page",
  },
  openEditor: {
    defaultMessage: "Open editor",
    id: "AhG5f3InaU",
    description: "Item in the menu of a job that opens its strings in the content editor",
  },
  assignee: {
    defaultMessage: "Assignee",
    id: "ci+w3EzNdA",
    description:
      "Item in the menu of a job that opens the list of people to give it to. The current one stands beside it.",
  },
  nobody: {
    defaultMessage: "Nobody",
    id: "oUp+fjZ2F0",
    description: "In the menu of a job: nobody is assigned to it",
  },
  agent: {
    defaultMessage: "Agent",
    id: "PPDmPp3nb3",
    description: "In the menu of a job: the AI agent does the work",
  },
  mixed: {
    defaultMessage: "Mixed",
    id: "2iVlU6d2dq",
    description: "In the menu of several jobs: they have different people or due dates",
  },
  dueDate: {
    defaultMessage: "Due date",
    id: "amU878fGlE",
    description:
      "Item in the menu of a job that opens a list of dates. The current one stands beside it.",
  },
  noDueDate: {
    defaultMessage: "No due date",
    id: "9wtK3CI2cp",
    description: "In the menu of a job: takes its due date away",
  },
  none: {
    defaultMessage: "None",
    id: "jvqQNfqYxX",
    description: 'In the menu of a job, beside "Due date": it has none',
  },
  tomorrow: {
    defaultMessage: "Tomorrow",
    id: "3UWw2DwdMR",
    description: "In the menu of a job: it is due by the end of tomorrow",
  },
  inAWeek: {
    defaultMessage: "In a week",
    id: "zqidnxO2fs",
    description: "In the menu of a job: it is due by the end of the day in seven days",
  },
  pickDate: {
    defaultMessage: "Choose a date…",
    id: "Qt7ehssFwL",
    description: "In the menu of a job: opens a calendar to choose when it is due",
  },
  markUrgent: {
    defaultMessage: "Mark as urgent",
    id: "Vmg2V9CjhX",
    description: "Item in the menu of a job",
  },
  markNotUrgent: {
    defaultMessage: "Remove urgent mark",
    id: "N7ZP/B9wKk",
    description: "Item in the menu of a job that is marked as urgent",
  },
  dismissFailures: {
    defaultMessage: "{count, plural, one {Dismiss failure} other {Dismiss # failures}}",
    id: "jbMM+fOq/T",
    description: "Item in the menu of a failed job, so that it stops asking for attention",
  },
  cancelJobs: {
    defaultMessage: "{count, plural, one {Cancel job…} other {Cancel # jobs…}}",
    id: "CKFrziU6l2",
    description: "Item in the menu of a job that stops its work, after a question",
  },
  deleteJobs: {
    defaultMessage: "{count, plural, one {Delete job…} other {Delete # jobs…}}",
    id: "T0OnsHiCMO",
    description: "Item in the menu of a job that deletes it, after a question",
  },
  peopleLoading: {
    defaultMessage: "Loading people…",
    id: "+elLh3QHvj",
    description: "In the menu of a job while the list of people loads",
  },
  peopleFailed: {
    defaultMessage: "Couldn't load people",
    id: "h7x0fq/+Xu",
    description: "In the menu of a job when the list of people to give it to didn't load",
  },
  peopleEmpty: {
    defaultMessage: "No people found",
    id: "sOOifRDa3A",
    description: "In the menu of a job when there is nobody to give it to",
  },
});
