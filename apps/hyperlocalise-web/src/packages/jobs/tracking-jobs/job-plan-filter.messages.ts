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

export const jobPlanFilterMessages = defineMessages({
  language: {
    defaultMessage: "Language",
    id: "O/skTdp8nj",
    description: "Jobs list filter: the languages a job translates into",
  },
  assignedTo: {
    defaultMessage: "Assigned to",
    id: "kFojz23qOr",
    description: "Jobs list filter: who has the job",
  },
  me: {
    defaultMessage: "Me",
    id: "aPBH50qzxu",
    description: "Value of the Assigned to filter on the jobs list: jobs the reader has",
  },
  noOne: {
    defaultMessage: "No one",
    id: "eT6/BeZKbf",
    description: "Value of the Assigned to filter on the jobs list: jobs nobody has yet",
  },
  agent: {
    defaultMessage: "AI agent",
    id: "zVaC3tmEix",
    description: "Value of the Assigned to filter on the jobs list: jobs that AI does by itself",
  },
  unknownPerson: {
    defaultMessage: "Unknown person",
    id: "9UETggsxrn",
    description: "In the Assigned to filter of the jobs list, someone who has left the workspace",
  },
  peopleFailed: {
    defaultMessage: "Couldn't load people",
    id: "/k7KZ1H0kX",
    description: "In the Assigned to filter of the jobs list, above a button that tries again",
  },
  dueDate: {
    defaultMessage: "Due date",
    id: "8ICS+qyi2b",
    description: "Jobs list filter: when a job is due",
  },
  overdue: {
    defaultMessage: "Overdue",
    id: "zogkm6P2Bn",
    description:
      "Value of the Due date filter on the jobs list: unfinished jobs whose due date has passed",
  },
  today: {
    defaultMessage: "Today",
    id: "uZBqNFKgCq",
    description: "Value of the Due date filter on the jobs list: jobs that are due today",
  },
  next_7_days: {
    defaultMessage: "Next 7 days",
    id: "O+Dr2DwNNu",
    description:
      "Value of the Due date filter on the jobs list: jobs due today or in the six days after it",
  },
  none: {
    defaultMessage: "No due date",
    id: "26mLLorL2/",
    description: "Value of the Due date filter on the jobs list: jobs without a due date",
  },
  progress: {
    defaultMessage: "Progress",
    id: "EWObDT9vIN",
    description: "Jobs list filter: how much of a job is translated and approved",
  },
  not_started: {
    defaultMessage: "Not started",
    id: "SdlkyCobBt",
    description: "Value of the Progress filter on the jobs list: no string is translated yet",
  },
  translating: {
    defaultMessage: "Partly translated",
    id: "ngSt4h4jcd",
    description: "Value of the Progress filter on the jobs list: some strings are translated",
  },
  to_review: {
    defaultMessage: "Translated, not all approved",
    id: "8ZTujZGzSr",
    description:
      "Value of the Progress filter on the jobs list: every string is translated, and some are not approved",
  },
  done: {
    defaultMessage: "All approved",
    id: "ranrXTTpOy",
    description: "Value of the Progress filter on the jobs list: every string is approved",
  },
});
