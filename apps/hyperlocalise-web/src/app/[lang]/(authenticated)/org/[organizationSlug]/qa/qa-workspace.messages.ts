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
  pageDescription: {
    defaultMessage: "Errors and warnings from the latest completed scan of every project.",
    id: "X0T/6J6KZV",
    description: "Workspace QA page description under its title",
  },
});
