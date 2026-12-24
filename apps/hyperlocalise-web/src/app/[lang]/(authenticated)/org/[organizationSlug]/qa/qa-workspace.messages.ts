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

export const qaWorkspaceMessages = defineMessages({
  title: {
    defaultMessage: "Translation QA",
    id: "6PydP1CR24",
    description: "Workspace QA page title",
  },
  failedProjects: {
    defaultMessage:
      "{count, plural, one {# project needs attention} other {# projects need attention}}",
    id: "u1raYxKQQZ",
    description: "Workspace QA count of projects with failed latest scans",
  },
  failedProjectsHelp: {
    defaultMessage:
      "Their latest scans failed. Findings below are from earlier completed scans, when available.",
    id: "dVR1znH0/p",
    description: "Workspace QA stale finding explanation",
  },
  reviewProjects: {
    defaultMessage: "Review projects",
    id: "TCrPfIJsvP",
    description: "Workspace QA action to view failed projects",
  },
  selectedProjectFailed: {
    defaultMessage:
      "This project's latest scan failed. Findings below are from its last completed scan.",
    id: "u63978WZG7",
    description: "Workspace QA selected project failure freshness",
  },
  empty: {
    defaultMessage: "No projects to check yet",
    id: "W2dpIpeXVe",
    description: "Workspace QA empty state title",
  },
  emptyDescription: {
    defaultMessage: "Create a project in Hyperlocalise, and its QA results show up here.",
    id: "wfmMpMLV03",
    description: "Workspace QA empty state description",
  },
  openProject: {
    defaultMessage: "Open QA",
    id: "LLpCWroQtR",
    description: "Workspace QA link to a project",
  },
  viewFindings: {
    defaultMessage: "View findings",
    id: "bHXY88TkOe",
    description: "Workspace QA action to filter findings to one project",
  },
  daily: {
    defaultMessage: "Daily",
    id: "8AjMtlrawH",
    description: "Workspace QA daily cadence label",
  },
  manual: {
    defaultMessage: "Manual",
    id: "hN4fiihgrQ",
    description: "Workspace QA manual cadence label",
  },
  projectsMetric: {
    defaultMessage: "Projects scanned",
    id: "1ypof61znu",
    description: "Workspace QA metric label for projects whose latest scan completed",
  },
  projectsScannedValue: {
    defaultMessage: "{scanned} of {total}",
    id: "0eBwazbNJY",
    description: "Workspace QA count of scanned projects out of all native projects",
  },
  acrossProjects: {
    defaultMessage: "Across {count, plural, one {# scanned project} other {# scanned projects}}",
    id: "CGTBa8RUXl",
    description: "Workspace QA metric detail naming how many projects the totals cover",
  },
  latestScansDetail: {
    defaultMessage: "From each project’s latest completed scan",
    id: "9y+XnFTl5s",
    description: "Workspace QA metric detail explaining where translation counts come from",
  },
  allProjectsScanned: {
    defaultMessage: "Every project has a completed scan",
    id: "r8Vl8uDYdv",
    description: "Workspace QA metric detail when all projects are scanned",
  },
  stateFailed: {
    defaultMessage: "{count} failed",
    id: "hKPqpZwImM",
    description: "Workspace QA count of projects whose latest scan failed",
  },
  stateRunning: {
    defaultMessage: "{count} in progress",
    id: "7pIitLnb8n",
    description: "Workspace QA count of projects with a scan in progress",
  },
  stateNotScanned: {
    defaultMessage: "{count} not scanned",
    id: "B0ISyUzO3h",
    description: "Workspace QA count of projects that were never scanned",
  },
  byProjectTitle: {
    defaultMessage: "Errors and warnings by project",
    id: "TOiXUpVFsO",
    description: "Workspace QA chart title for errors and warnings per project",
  },
  chartHint: {
    defaultMessage: "Select a bar to filter the findings below.",
    id: "rgfO40Efmv",
    description: "Workspace QA hint that chart bars filter the findings list",
  },
  chartEmpty: {
    defaultMessage: "No findings in the latest completed scans.",
    id: "Fnuknw5/27",
    description: "Workspace QA chart empty state",
  },
  lastScanColumn: {
    defaultMessage: "Last completed scan",
    id: "c0wNlOeXsI",
    description: "Workspace QA projects list column for the last completed scan time",
  },
  errorsColumn: {
    defaultMessage: "Errors",
    id: "xiUq3JN/5o",
    description: "Workspace QA projects list column for error count",
  },
  warningsColumn: {
    defaultMessage: "Warnings",
    id: "P9Kxy3XGc5",
    description: "Workspace QA projects list column for warning count",
  },
  actionsColumn: {
    defaultMessage: "Actions",
    id: "7UZkgZj5lA",
    description: "Workspace QA projects list column for row actions",
  },
  never: {
    defaultMessage: "Never",
    id: "JAv5imMLIJ",
    description: "Workspace QA projects list value when a project has no completed scan",
  },
  statusScanned: {
    defaultMessage: "Up to date",
    id: "gj0d/a8fYA",
    description: "Workspace QA project status when its latest scan completed",
  },
  statusRunning: {
    defaultMessage: "Scanning",
    id: "K4CwoA7ICc",
    description: "Workspace QA project status while a scan is queued or running",
  },
  statusNotScanned: {
    defaultMessage: "Not scanned",
    id: "VN8yjG8Ix9",
    description: "Workspace QA project status when it has never been scanned",
  },
  openProjectToScan: {
    defaultMessage: "Run first scan",
    id: "hd2FQfv1tG",
    description: "Workspace QA link to a project that has never been scanned",
  },
  noCompletedScan: {
    defaultMessage: "No scan has completed yet, so there are no findings to show.",
    id: "aUdLeUGdSE",
    description: "Workspace QA findings tab when no project has ever completed a scan",
  },
  exportFindings: {
    defaultMessage: "Export findings",
    id: "16dvFNr9/D",
    description: "Workspace QA overview: downloads workspace QA findings as CSV or XLSX",
  },
  exportingFindings: {
    defaultMessage: "Exporting findings",
    id: "D1RUCOJqj/",
    description: "Workspace QA overview: the findings export file is being prepared",
  },
  findingsExportFailed: {
    defaultMessage: "Couldn't export the findings. Try again.",
    id: "2gXms8/KyM",
    description: "Toast when the workspace QA findings export could not be prepared",
  },
  scanFailed: {
    defaultMessage: "Failed",
    id: "HVJc35pF4L",
    description: "Workspace QA: projects whose latest scan failed, in the scanned projects graph",
  },
  findingsMetric: {
    defaultMessage: "Findings",
    id: "NnJA7wDkl8",
    description: "Workspace QA overview card title for errors and warnings together",
  },
  findingsByProject: {
    defaultMessage: "Findings by project",
    id: "dGtFKgxghK",
    description: "Workspace QA overview card title for findings per project",
  },
  projectSettings: {
    defaultMessage: "Settings",
    id: "6oSsdpcnnj",
    description: "Workspace QA projects table: opens the project's QA settings",
  },
  pageDescription: {
    defaultMessage: "Errors and warnings from the latest completed scan of every project.", id: 'X0T/6J6KZV',
    description: "Workspace QA page description under its title",
  },
});
