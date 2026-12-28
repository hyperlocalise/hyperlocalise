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

export const jobComesAfterFieldMessages = defineMessages({
  label: {
    defaultMessage: "Comes after",
    id: "1A1uTSnbIX",
    description:
      "Label of the row on a job's page naming the earlier job that must be finished before this one can start",
  },
  earlierTask: {
    defaultMessage: "Earlier job",
    id: "Vc7fB7a3SL",
    description:
      "Link text on a job's page for the job it comes after, shown when that job's title cannot be read",
  },
  waiting: {
    defaultMessage: "This job opens when that one is marked done.",
    id: "Afhjp3eNZx",
    description: "Note on a waiting job's page, under the link to the earlier job it comes after",
  },
  none: {
    defaultMessage: "None",
    id: "6RB2AM7V4B",
    description:
      "Value of the Comes after row on a job's page when the job does not wait for another job",
  },
  change: {
    defaultMessage: "Change",
    id: "b9kGPi5PPk",
    description:
      "Button next to the Comes after row on a job's page that opens a list of jobs to pick the earlier job from",
  },
  set: {
    defaultMessage: "Set",
    id: "WsnUWQYLk0",
    description:
      "Button in the Comes after row on a job's page, when the job waits for no other job, that opens a list of jobs to pick one from",
  },
  pickerAria: {
    defaultMessage: "Choose the job this one comes after",
    id: "W8KXoXll27",
    description:
      "Accessible name of the button on a job's page that opens the list of jobs this job can come after",
  },
  searchPlaceholder: {
    defaultMessage: "Search jobs…",
    id: "8CK2l62vkP",
    description: "Placeholder of the search field in the list of jobs a job can come after",
  },
  loading: {
    defaultMessage: "Loading jobs…",
    id: "jdDqMB/u9n",
    description: "Shown in the list of jobs a job can come after while it loads",
  },
  empty: {
    defaultMessage: "No open jobs in this project",
    id: "+e/p4EO6+X",
    description:
      "Shown in the list of jobs a job can come after when the project has no other open job it can wait for",
  },
  noneOption: {
    defaultMessage: "Does not come after another job",
    id: "Bl7AvdHAZM",
    description:
      "Option at the top of the list of jobs a job can come after, which clears it so the job opens now",
  },
  tasksGroup: {
    defaultMessage: "Open jobs in this project",
    id: "igyJQ+bs1y",
    description: "Heading of the list of jobs a job can come after",
  },
  saveFailed: {
    defaultMessage: "Couldn't change what this job comes after",
    id: "s/I2aPHOm6",
    description: "Toast when changing the job a job comes after failed for an unexpected reason",
  },
  cycleError: {
    defaultMessage: "That job already comes after this one. Choose another job.",
    id: "Ss3T/4pejw",
    description:
      "Toast when a manager picks, as the earlier job, a job that itself waits for this job",
  },
  notOpenError: {
    defaultMessage: "That job is failed or cancelled, so this job would never open.",
    id: "1VwvJhiIkn",
    description: "Toast when a manager picks a failed or cancelled job as the earlier job",
  },
  unsupportedError: {
    defaultMessage: "Only a proofread or edit job can wait for another job.",
    id: "etuWSsPYiU",
    description: "Toast when a job cannot be made to wait for another job",
  },
});
