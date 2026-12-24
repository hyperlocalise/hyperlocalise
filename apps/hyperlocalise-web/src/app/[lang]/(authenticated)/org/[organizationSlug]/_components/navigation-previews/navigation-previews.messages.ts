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

export const navigationPreviewsMessages = defineMessages({
  loading: {
    defaultMessage: "Loading",
    id: "n1EV09iIbK",
    description: "Screen reader text while the preview of a page loads",
  },
  loadFailed: {
    defaultMessage: "This preview didn’t load. Open the page to try again.",
    id: "j1tH21M04w",
    description: "Preview of a page, shown when its data failed to load",
  },
  someJobsFailed: {
    defaultMessage: "Some jobs didn’t load.",
    id: "+J+BGrLwaJ",
    description: "Preview of My Jobs, under the jobs that did load",
  },
  cappedCount: {
    defaultMessage: "{count, number}+",
    id: "4LI8k90zM3",
    description: "A count in a page preview when there are more than were loaded",
  },
  unread: {
    defaultMessage: "Unread",
    id: "XzTU+kT/EI",
    description: "Heading over unread notifications in the Inbox preview",
  },
  inboxClear: {
    defaultMessage: "Nothing unread.",
    id: "Vyd4P67JUQ",
    description: "Inbox preview with no unread notifications",
  },
  needsAttention: {
    defaultMessage: "Needs attention",
    id: "eCjHGe+E+l",
    description: "Heading over jobs waiting for this person in the My Jobs preview",
  },
  inProgress: {
    defaultMessage: "In progress",
    id: "GBffWAsCkq",
    description: "Heading over jobs under way in the My Jobs preview",
  },
  jobsClear: {
    defaultMessage: "No open jobs assigned to you.",
    id: "vOnMBQlWY5",
    description: "My Jobs preview with no open jobs",
  },
  assignedToYou: {
    defaultMessage: "Assigned to you",
    id: "r7fwBH5jna",
    description: "Heading over open queries assigned to this person in the Queries preview",
  },
  queriesClear: {
    defaultMessage: "No open queries assigned to you.",
    id: "T3NYDXXx85",
    description: "Queries preview with nothing assigned",
  },
  projectsToFix: {
    defaultMessage: "Projects to fix",
    id: "ziCDrYzmQu",
    description: "Heading over projects with QA errors or a failed scan in the QA preview",
  },
  qaErrors: {
    defaultMessage: "{count, plural, one {# error} other {# errors}}",
    id: "OYLaTU2gTA",
    description: "Number of QA errors in a project",
  },
  qaWarnings: {
    defaultMessage: "{count, plural, one {# warning} other {# warnings}}",
    id: "Cn7YUv2/Fb",
    description: "Number of QA warnings in a project",
  },
  qaScanned: {
    defaultMessage: "Scanned {time}",
    id: "H25hrZggLY",
    description: "When a project was last scanned, such as Scanned 2 hours ago",
  },
  qaScanFailed: {
    defaultMessage: "Last scan failed",
    id: "J90g0nngUx",
    description: "Project whose latest QA scan failed",
  },
  qaClear: {
    defaultMessage: "No errors in the latest scans.",
    id: "Yah2ihm+36",
    description: "QA preview when no project has errors",
  },
  qaNotScanned: {
    defaultMessage: "No project has been scanned yet.",
    id: "rYHiWBtsYU",
    description: "QA preview before the first scan",
  },
});
