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

export const jobsGroupedListMessages = defineMessages({
  collapseGroupAria: {
    defaultMessage: "Collapse {date}",
    id: "x0r3Ay7I6n",
    description: "Accessible label to collapse a job date group",
  },
  expandGroupAria: {
    defaultMessage: "Expand {date}",
    id: "LUtLZVTrSE",
    description: "Accessible label to expand a job date group",
  },
  loadingAria: {
    defaultMessage: "Loading jobs",
    id: "Hsz2q13V4l",
    description: "Accessible label while the grouped jobs list is loading",
  },
  selectGroupAria: {
    defaultMessage: "Select all jobs, {date}",
    id: "TeXNRwsBbY",
    description: "Accessible label for the checkbox that selects every job in a date group",
  },
  selectJobAria: {
    defaultMessage: "Select {name}",
    id: "Pam6AR0JIw",
    description: "Accessible label for the checkbox that selects one job in the jobs list",
  },
  today: { defaultMessage: "Today", id: "br4rTAOxx8", description: "Jobs list label for Today" },
  yesterday: {
    defaultMessage: "Yesterday",
    id: "Zf9/UmdrE9",
    description: "Jobs list label for Yesterday",
  },
  previousWeek: {
    defaultMessage: "Previous 7 days",
    id: "3E3aa24nrB",
    description: "Jobs list label for Previous 7 days",
  },
  older: { defaultMessage: "Older", id: "i7jUi/9j+f", description: "Jobs list label for Older" },
  lastUpdated: {
    defaultMessage: "Last updated",
    id: "ecdsgUhYoz",
    description: "Jobs list label for Last updated",
  },
  allJobs: {
    defaultMessage: "All jobs",
    id: "ieSONIOcEN",
    description: "Jobs list label for All jobs",
  },
  native: { defaultMessage: "Native", id: "2lCtRuTIMe", description: "Jobs list label for Native" },
  tms: { defaultMessage: "TMS", id: "VooKSBH4cp", description: "Jobs list label for TMS" },
  source: {
    defaultMessage: "Job source",
    id: "iW6B+CGUGY",
    description: "Jobs list label for Job source",
  },
  otherGroup: {
    defaultMessage: "Other",
    id: "6pQorrKihX",
    description: "Status label for jobs with an unrecognized status",
  },
});
