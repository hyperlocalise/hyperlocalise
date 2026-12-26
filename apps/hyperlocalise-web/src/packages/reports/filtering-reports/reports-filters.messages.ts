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

export const reportsFiltersMessages = defineMessages({
  person: {
    id: "1XpdRlw1WD",
    defaultMessage: "Person",
    description: "Name of the Reports filter that limits Contributors to one workspace member",
  },
  onePerson: {
    id: "7deskdD33V",
    defaultMessage: "One member",
    description: "Value of the Person filter chip on Reports, set from the Members page",
  },
  dates: {
    id: "pSyKKizgwi",
    defaultMessage: "Dates",
    description: "Label of the dates filter on the Reports page",
  },
  presetLastDays: {
    id: "VtTFKFJiDk",
    defaultMessage: "{days, plural, one {Last # day} other {Last # days}}",
    description: "Ready-made date range: the last N days, today included",
  },
  presetMonth: {
    id: "ZecH2g51/i",
    defaultMessage: "This month",
    description: "Ready-made date range: from the first of this month to today",
  },
  presetLastMonth: {
    id: "cTkw9PCgsF",
    defaultMessage: "Last month",
    description: "Ready-made date range: the whole of the month before this one",
  },
  presetQuarter: {
    id: "nANfsqdHl+",
    defaultMessage: "This quarter",
    description: "Ready-made date range: from the first day of this quarter to today",
  },
  presetAll: {
    id: "h5cYwVNzp2",
    defaultMessage: "Since Reports started",
    description: "Ready-made date range: from the day Reports started for the workspace to today",
  },
  presetRange: {
    id: "GANzcDgz1K",
    defaultMessage: "{preset} · {range}",
    description: "The dates filter's button: a ready-made range's name, then its dates",
  },
  readyRanges: {
    id: "HZagzO1nt1",
    defaultMessage: "Ready-made ranges",
    description: "Accessible name of the list of ready-made date ranges",
  },
  pickFirstDay: {
    id: "nWZHvhQ4eF",
    defaultMessage: "Choose the first day, then the last.",
    description: "Hint under the date range calendar before a day is chosen",
  },
  pickLastDay: {
    id: "YfhvSK4Uaq",
    defaultMessage: "Now choose the last day.",
    description: "Hint under the date range calendar once the first day is chosen",
  },
  from: {
    id: "Lmv9PfPFW0",
    defaultMessage: "From",
    description: "Label of the start date field",
  },
  to: {
    id: "sMZ1bcqcwH",
    defaultMessage: "To",
    description: "Label of the end date field",
  },
  project: {
    id: "WCaurzJ1Y5",
    defaultMessage: "Project",
    description: "Label of the project filter",
  },
  task: {
    id: "k5QjkRGl89",
    defaultMessage: "Task",
    description: "Label of the single task filter",
  },
  tasks: {
    id: "zvs+2APiJD",
    defaultMessage: "Tasks",
    description: "Label of the filter that picks several tasks for an estimate",
  },
  searchTasks: {
    id: "IZNNOIJHQD",
    defaultMessage: "Search tasks",
    description: "Placeholder of the task search box",
  },
  tasksLoading: {
    id: "Ovk4GDZ87p",
    defaultMessage: "Loading tasks…",
    description: "Shown in the task search's list until the search has answered",
  },
  tasksLoadFailed: {
    id: "5J7y8GhV2u",
    defaultMessage: "Couldn't load tasks.",
    description: "Error under the task search box when searching or looking up chosen tasks fails",
  },
  chosenTaskLoadFailed: {
    id: "7Y6EFekqXl",
    defaultMessage: "Couldn't load the chosen task.",
    description: "Error under the Reports filters when the task filter's task cannot be looked up",
  },
  taskNameLoading: {
    id: "XWuxDmw7pi",
    defaultMessage: "Loading…",
    description: "Stands for a chosen task's name while it is looked up",
  },
  taskNameUnknown: {
    id: "0xdXJCm2KN",
    defaultMessage: "Unknown task",
    description: "Stands for a chosen task's name when it was not found or could not be loaded",
  },
  noTasks: {
    id: "UWEiDJaeSZ",
    defaultMessage: "No tasks with Reports data match.",
    description: "Shown when the task search finds nothing",
  },
  removeTask: {
    id: "ES1w+nf4mo",
    defaultMessage: "Remove {task}",
    description: "Accessible name of the button that removes a chosen task",
  },
  taskStatusQueued: {
    id: "vbFd3KgPqU",
    defaultMessage: "Queued",
    description: "A task's state in the task picker",
  },
  taskStatusRunning: {
    id: "iO1SSVXmtH",
    defaultMessage: "Running",
    description: "A task's state in the task picker",
  },
  taskStatusWaitingForReview: {
    id: "IFClcgFpBl",
    defaultMessage: "Waiting for review",
    description: "A task's state in the task picker",
  },
  taskStatusSucceeded: {
    id: "4m7wCtv70C",
    defaultMessage: "Done",
    description: "A task's state in the task picker",
  },
  taskStatusCancelled: {
    id: "3hPd/lObFe",
    defaultMessage: "Cancelled",
    description: "A task's state in the task picker",
  },
  taskStatusFailed: {
    id: "IpkrdzOV2Q",
    defaultMessage: "Failed",
    description: "A task's state in the task picker",
  },
  clearTask: {
    id: "d9GlPy5r0y",
    defaultMessage: "Show all tasks",
    description: "Accessible name of the button that clears the chosen task",
  },
  language: {
    id: "yoyVExO9DC",
    defaultMessage: "Language",
    description: "Label of the language filter",
  },
  step: {
    id: "1NKpna4SEO",
    defaultMessage: "Step",
    description: "Label of the step filter",
  },
  rateCard: {
    id: "sYe95jJkmx",
    defaultMessage: "Rate card",
    description: "Label of the rate card filter",
  },
  defaultRateCard: {
    id: "n8KC00nXr8",
    defaultMessage: "Default rate card: {card}",
    description:
      "Beside the Cost estimate's filters: the rate card that prices work whose task and project budget have none of their own",
  },
  noRateCards: {
    id: "R9qTMoL5Xz",
    defaultMessage: "No rate cards yet",
    description: "Beside the Cost estimate's filters when the workspace has no rate card",
  },
  manageRates: {
    id: "R5AurDxCCm",
    defaultMessage: "Manage rates",
    description: "Button that opens the rate cards panel for admins",
  },
  viewRates: {
    id: "WMV4olqj+c",
    defaultMessage: "View rates",
    description: "Button that opens the rate cards panel read-only",
  },
});
