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

export const qaProjectsTableMessages = defineMessages({
  noResult: {
    defaultMessage: "No result",
    id: "1cwdlSJ4Yw",
    description:
      "Read by screen readers for the dash in the errors and warnings columns of a project without a finished scan",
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
  scheduleColumn: {
    defaultMessage: "Schedule",
    id: "Z4Q4adbkl9",
    description: "Workspace QA projects list column for how often a project is scanned",
  },
  actionsForProject: {
    defaultMessage: "Actions for {name}",
    id: "yl4zKl/Bvs",
    description: "Accessible name of the menu on a project's row in the workspace QA projects list",
  },
  never: {
    defaultMessage: "Never",
    id: "JAv5imMLIJ",
    description: "Workspace QA projects list value when a project has no completed scan",
  },
  openProject: {
    defaultMessage: "Open QA",
    id: "LLpCWroQtR",
    description: "Workspace QA link to a project",
  },
  openProjectToScan: {
    defaultMessage: "Run first scan",
    id: "hd2FQfv1tG",
    description: "Workspace QA link to a project that has never been scanned",
  },
  viewFindings: {
    defaultMessage: "View findings",
    id: "bHXY88TkOe",
    description: "Workspace QA action to filter findings to one project",
  },
  projectSettings: {
    defaultMessage: "Settings",
    id: "6oSsdpcnnj",
    description: "Workspace QA projects table: opens the project's QA settings",
  },
});
