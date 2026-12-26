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
    id: "+pc7U567Sv",
    defaultMessage: "Job",
    description: "Label of the single job filter",
  },
  tasks: {
    id: "QLqp1i/hhW",
    defaultMessage: "Jobs",
    description: "Label of the filter that picks several jobs for an estimate",
  },
  searchTasks: {
    id: "7MLBvmwiNr",
    defaultMessage: "Search jobs",
    description: "Placeholder of the job search box",
  },
  tasksLoading: {
    id: "3eOQWyyLrk",
    defaultMessage: "Loading jobs…",
    description: "Shown in the job search's list until the search has answered",
  },
  tasksLoadFailed: {
    id: "yKKoUvg646",
    defaultMessage: "Couldn't load jobs.",
    description: "Error under the job search box when searching or looking up chosen jobs fails",
  },
  chosenTaskLoadFailed: {
    id: "oxEAjYDHQI",
    defaultMessage: "Couldn't load the chosen job.",
    description: "Error under the Reports filters when the job filter's job cannot be looked up",
  },
  taskNameLoading: {
    id: "Fy8mNkSOik",
    defaultMessage: "Loading…",
    description: "Stands for a chosen job's name while it is looked up",
  },
  taskNameUnknown: {
    id: "gHKc05wHC1",
    defaultMessage: "Unknown job",
    description: "Stands for a chosen job's name when it was not found or could not be loaded",
  },
  noTasks: {
    id: "DOMSrdgMGg",
    defaultMessage: "No jobs with Reports data match.",
    description: "Shown when the job search finds nothing",
  },
  removeTask: {
    id: "TRSzS5Qwra",
    defaultMessage: "Remove {task}",
    description: "Accessible name of the button that removes a chosen job",
  },
  taskStatusQueued: {
    id: "JBNzUGVAm9",
    defaultMessage: "Queued",
    description: "A job's state in the job picker",
  },
  taskStatusRunning: {
    id: "/zT8NTvuOX",
    defaultMessage: "Running",
    description: "A job's state in the job picker",
  },
  taskStatusWaitingForReview: {
    id: "TGIUf8CbQn",
    defaultMessage: "Waiting for review",
    description: "A job's state in the job picker",
  },
  taskStatusSucceeded: {
    id: "XUQD9cHNaL",
    defaultMessage: "Done",
    description: "A job's state in the job picker",
  },
  taskStatusCancelled: {
    id: "A4oQobkEgA",
    defaultMessage: "Cancelled",
    description: "A job's state in the job picker",
  },
  taskStatusFailed: {
    id: "/zjKrvlb6e",
    defaultMessage: "Failed",
    description: "A job's state in the job picker",
  },
  clearTask: {
    id: "JEqg4Fu5AK",
    defaultMessage: "Show all jobs",
    description: "Accessible name of the button that clears the chosen job",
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
    id: "Plv5CkD4c3",
    defaultMessage: "Default rate card: {card}",
    description:
      "Beside the Cost estimate's filters: the rate card that prices work whose job and project budget have none of their own",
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
