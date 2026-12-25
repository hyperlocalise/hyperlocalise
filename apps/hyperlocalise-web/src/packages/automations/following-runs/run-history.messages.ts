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

export const runHistoryMessages = defineMessages({
  noRunsYet: {
    defaultMessage: "No runs yet.",
    id: "kSA5sHlbN9",
    description: "Empty state when an automation has no run history",
  },
  historyTable: {
    defaultMessage: "Run history",
    id: "nd2QIx/VSj",
    description: "Name of the table of an automation's runs, read out by screen readers",
  },
  historyDetails: {
    defaultMessage: "Run details",
    id: "WFlX1fiY4k",
    description:
      "Button in a run history row that opens more about that run, and its column's name",
  },
  historyDetailsOfRun: {
    defaultMessage: "Run details: {summary}",
    id: "B/jc1kYDgM",
    description:
      "Name of the button that opens more about a run, read out by screen readers. {summary} is the run's summary text.",
  },
  historyStatus: {
    defaultMessage: "Status",
    id: "tK7acLhoUb",
    description: "Run history column header for status",
  },
  historyTrigger: {
    defaultMessage: "Trigger",
    id: "B49vrN6vd7",
    description: "Run history column header for trigger source",
  },
  historySummary: {
    defaultMessage: "Summary",
    id: "gfTpniOS4y",
    description: "Run history column header for output summary",
  },
  historyCompleted: {
    defaultMessage: "Completed",
    id: "SKhTQyZkDY",
    description: "Run history column header for completion time",
  },
  triggerSourceManual: {
    defaultMessage: "Manual",
    id: "xkthiVH+yt",
    description: "Run history trigger source for manual runs",
  },
  triggerSourceScheduled: {
    defaultMessage: "Scheduled",
    id: "R7vhxRuwOx",
    description: "Run history trigger source for scheduled runs",
  },
  triggerSourceGithub: {
    defaultMessage: "GitHub",
    id: "USEpvu/QYB",
    description: "Run history trigger source for GitHub runs",
  },
  triggerSourceContentful: {
    defaultMessage: "Contentful",
    id: "RDYoEaU2oe",
    description: "Run history trigger source for Contentful runs",
  },
  triggerSourceGoogleDrive: {
    defaultMessage: "Google Drive",
    id: "tM1DkMXIgD",
    description: "Run history trigger source for runs started by a change in Google Drive",
  },
  triggerSourceSourceUpload: {
    defaultMessage: "Source upload",
    id: "HS6xLp94fT",
    description: "Run history trigger source for source upload runs",
  },
  triggerSourceWebChat: {
    defaultMessage: "Web chat",
    id: "xF7D3G1OBo",
    description: "Run history trigger source for web chat",
  },
  runSummaryYes: {
    defaultMessage: "Yes",
    id: "VyqM/DHC5Z",
    description: "A true value in a run's result details",
  },
  runSummaryNo: {
    defaultMessage: "No",
    id: "nBxDlo+wU3",
    description: "A false value in a run's result details",
  },
  runSummaryShowJson: {
    defaultMessage: "View raw JSON",
    id: "VvQgh8Trix",
    description: "Button to show a run's result as raw JSON",
  },
  runSummaryHideJson: {
    defaultMessage: "View formatted",
    id: "ZE42IfPAsQ",
    description: "Button to go back from raw JSON to the formatted run result",
  },
  runSummaryCopyJson: {
    defaultMessage: "Copy JSON",
    id: "FqcQ3Q8Id9",
    description: "Accessible label for the button that copies a run's raw JSON result",
  },
  runSummaryJson: {
    defaultMessage: "Run details as JSON",
    id: "T2CHXHmeo+",
    description: "Accessible name of the scrollable block that shows an automation run as JSON",
  },
  runSummaryNoHeadline: {
    defaultMessage: "View details",
    id: "AcKddeQtF1",
    description: "Run history summary cell when a run has result details but no sentence to show",
  },
  runSummaryReportAria: {
    defaultMessage: "Run report",
    id: "SJq7DxO3xL",
    description: "Accessible label for the rendered markdown report an automation run wrote",
  },
});
